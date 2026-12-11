// Lógica pura do match-search (sem Deno, sem rede): converte os dados do banco para
// o motor, roda o matching e monta a resposta da API. Testável com Node:
//   node --experimental-strip-types --test backend/supabase/functions/match-search/
import { haversineMeters, nearestPointOnSegment } from '../../../matching/geo.ts';
import { explainMatches } from '../../../matching/match.ts';
import { estimatedCostPerKm, priceMemo } from '../../../matching/pricing.ts';
import { scheduleBackward } from '../../../matching/insertion.ts';
import { formatClock, parseClock } from '../../../matching/time.ts';
import { HaversineProvider } from '../../../matching/travel.ts';
import type { Driver, LatLng, Match, PassengerRequest, RejectionReason, Stop, Weekday } from '../../../matching/types.ts';

const DWELL_MINUTES = 1; // igual ao DEFAULT_MATCH_OPTIONS.dwellMinutes

export const ewkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
const cents = (v: number) => Math.round(v * 100);

export type GroupDetails = {
  groupId: string;
  seats: number;
  days: Weekday[];
  arrivalTime: string;
  driver: { id: string; displayName: string; avatarUrl: string | null; rating: number | null; ratingCount: number; verified: boolean };
  vehicle: { make: string; model: string; color: string; kmPerLiter: number | null };
  origin: LatLng;
  destination: LatLng;
  routeLine: [number, number][];
  members: {
    memberId: string;
    passengerId: string;
    pickupOrder: number;
    dropoffOrder: number;
    pickup: LatLng;
    dropoff: LatLng;
    window: { earliest: string; latest: string } | null;
  }[];
  /** Limites publicados pelo motorista (0004_publish_ride.sql). Opcionais: dados antigos/testes. */
  maxDetourMinutes?: number | null;
  maxStops?: number | null;
};

/** Grupo do banco → motorista do motor (paradas na ordem atual de embarque/desembarque). */
export function toDriver(g: GroupDetails): Driver {
  const stops: (Stop & { order: number })[] = [];
  for (const m of g.members) {
    stops.push({ id: `${m.memberId}:p`, passengerId: m.passengerId, kind: 'pickup', location: m.pickup, order: m.pickupOrder });
    stops.push({
      id: `${m.memberId}:d`,
      passengerId: m.passengerId,
      kind: 'dropoff',
      location: m.dropoff,
      order: m.dropoffOrder,
      window: m.window ?? undefined,
    });
  }
  stops.sort((a, b) => a.order - b.order);
  return {
    id: g.groupId, // o motor identifica "motorista" = grupo (um grupo por rota)
    name: g.driver.displayName,
    rating: Number(g.driver.rating ?? 0),
    origin: g.origin,
    destination: g.destination,
    arrivalTime: g.arrivalTime,
    days: g.days,
    seats: g.seats,
    stops: stops.map(({ order: _order, ...s }) => s),
    routeLine: g.routeLine.map(([lng, lat]) => ({ lat, lng })),
    costPerKm: g.vehicle.kmPerLiter ? estimatedCostPerKm({ kmPerLiter: Number(g.vehicle.kmPerLiter) }) : undefined,
    maxDetourMinutes: g.maxDetourMinutes == null ? undefined : Number(g.maxDetourMinutes),
    maxStops: g.maxStops == null ? undefined : Number(g.maxStops),
  };
}

/** Linha do tempo para o app: só horários e de quem é a parada (nunca onde ficam as dos outros). */
function timeline(match: Match, driver: Driver, me: string, provider: HaversineProvider) {
  const sched = scheduleBackward(driver.origin, match.stops, driver.destination, parseClock(driver.arrivalTime), provider, {
    dwellMinutes: DWELL_MINUTES,
  });
  return [
    { time: formatClock(sched.departure), kind: 'start', me: false },
    ...match.stops.map((s, i) => ({ time: formatClock(sched.stopTimes[i]), kind: s.kind, me: s.passengerId === me })),
    { time: formatClock(sched.arrival), kind: 'end', me: false },
  ];
}

function mostFrequent(reasons: RejectionReason[]): string {
  const count = new Map<string, number>();
  for (const r of reasons) count.set(r, (count.get(r) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'no_drivers';
}

// ---------------------------------------------------------------------------
// Prévia da rota do motorista (docs/seguranca/lgpd-privacidade.md, M2): o
// passageiro vê o caminho, mas nunca as pontas (casa e trabalho do motorista).
// ---------------------------------------------------------------------------
export const PREVIEW_TRIM_METERS = 500;
export const PREVIEW_MAX_POINTS = 60;

const lerp = (a: LatLng, b: LatLng, t: number): LatLng => ({
  lat: a.lat + (b.lat - a.lat) * t,
  lng: a.lng + (b.lng - a.lng) * t,
});

/** Tira `meters` do começo da polilinha, andando pelos segmentos (o ponto de corte é interpolado). */
function trimAlong(line: LatLng[], meters: number): LatLng[] {
  let left = meters;
  for (let i = 0; i < line.length - 1; i++) {
    const seg = haversineMeters(line[i], line[i + 1]);
    if (seg > left) return [lerp(line[i], line[i + 1], left / seg), ...line.slice(i + 1)];
    left -= seg;
  }
  return [];
}

/**
 * Garantia extra para rotas que fazem curva perto de casa: descarta o começo da
 * linha enquanto ele estiver a menos de `meters` (em linha reta) de `center`,
 * cortando exatamente na borda do círculo.
 */
function leaveCircle(line: LatLng[], center: LatLng, meters: number): LatLng[] {
  let i = 0;
  while (i < line.length && haversineMeters(line[i], center) < meters) i++;
  if (i === 0 || i === line.length) return line.slice(i);
  const a = line[i - 1];
  const b = line[i];
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (haversineMeters(lerp(a, b, mid), center) < meters) lo = mid;
    else hi = mid;
  }
  return [lerp(a, b, hi), ...line.slice(i)];
}

/** Douglas–Peucker com tolerância em metros (mantém sempre as pontas). */
function douglasPeucker(line: LatLng[], tolMeters: number): LatLng[] {
  if (line.length <= 2) return line;
  const keep = line.map((_, i) => i === 0 || i === line.length - 1);
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let worst = -1;
    let max = tolMeters;
    for (let i = s + 1; i < e; i++) {
      const d = nearestPointOnSegment(line[i], line[s], line[e]).meters;
      if (d > max) {
        max = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = true;
      stack.push([s, worst], [worst, e]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/** Simplifica até caber em `maxPoints`, dobrando a tolerância a cada tentativa. */
function simplifyLine(line: LatLng[], maxPoints: number): LatLng[] {
  let tol = 5;
  let out = douglasPeucker(line, tol);
  while (out.length > maxPoints) {
    tol *= 2;
    out = douglasPeucker(line, tol);
  }
  return out;
}

const round5 = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5 });

/**
 * Rota base do motorista sem ~500 m em cada ponta (pela distância percorrida e,
 * por garantia, também em linha reta da casa/trabalho), com no máximo 60 pontos.
 * Rota curta demais para esconder as pontas → lista vazia (o app não desenha).
 */
export function routePreview(driver: Driver): LatLng[] {
  const R = PREVIEW_TRIM_METERS;
  const line = driver.routeLine && driver.routeLine.length >= 2 ? driver.routeLine : [driver.origin, driver.destination];
  let pts = trimAlong(line, R);
  pts = trimAlong([...pts].reverse(), R).reverse();
  pts = leaveCircle(pts, driver.origin, R);
  pts = leaveCircle([...pts].reverse(), driver.destination, R).reverse();
  if (pts.length < 2) return [];
  return simplifyLine(pts, PREVIEW_MAX_POINTS).map(round5);
}


/** Roda o motor nos grupos candidatos e monta `matches`/`empty` da resposta (api.md, seção 2). */
export function buildMatches(request: PassengerRequest, groups: GroupDetails[], limit: number) {
  const userId = request.passengerId;
  const byId = new Map(groups.map((g) => [g.groupId, g]));
  const drivers = groups.map(toDriver);
  const driverById = new Map(drivers.map((d) => [d.id, d]));

  const provider = new HaversineProvider();
  const { matches, rejected } = explainMatches(request, drivers, provider);

  const out = matches.slice(0, limit).map((m) => {
    const g = byId.get(m.driverId)!;
    const p = m.priceBreakdown;
    return {
      groupId: g.groupId,
      driver: {
        id: g.driver.id,
        displayName: g.driver.displayName,
        avatarUrl: g.driver.avatarUrl,
        rating: g.driver.rating === null ? null : Number(g.driver.rating),
        ratingCount: g.driver.ratingCount,
        verified: g.driver.verified,
      },
      vehicle: { make: g.vehicle.make, model: g.vehicle.model, color: g.vehicle.color },
      pickup: m.pickup,
      dropoff: m.dropoff,
      detourMinutes: m.detourMinutes,
      addedMinutes: m.addedMinutes,
      walkMeters: m.walkMeters,
      commonDays: m.commonDays,
      occupants: m.occupants,
      seatsTotal: g.seats,
      seatsLeft: m.seatsLeft,
      sharedKm: m.sharedKm,
      driverDeparture: m.driverDeparture,
      driverArrival: m.driverArrival,
      timeline: timeline(m, driverById.get(m.driverId)!, userId, provider),
      // Caminho do motorista para o mapa, sem as pontas (LGPD M2).
      routePreview: routePreview(driverById.get(m.driverId)!),
      price: {
        shareCents: cents(p.costShare),
        sharePerRideCents: cents(p.sharePerRide),
        platformFeeCents: cents(p.platformFee),
        totalCents: cents(p.total),
        costPerKm: p.costPerKm,
        costPerKmCapped: p.costPerKmCapped,
        sharedKm: p.sharedKm,
        ridesPerMonth: p.ridesPerMonth,
        passengers: p.passengers,
        occupants: p.occupants,
        memo: priceMemo(p),
      },
    };
  });

  return {
    matches: out,
    empty: out.length ? null : { reason: mostFrequent(rejected.map((r) => r.reason)), waitlist: true },
  };
}
