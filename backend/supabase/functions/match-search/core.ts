// Lógica pura do match-search (sem Deno, sem rede): converte os dados do banco para
// o motor, roda o matching e monta a resposta da API. Testável com Node:
//   node --experimental-strip-types --test backend/supabase/functions/match-search/
import { haversineMeters, nearestPointOnSegment } from '../../../matching/geo.ts';
import { explainMatches } from '../../../matching/match.ts';
import { estimatedCostPerKm, packagesFromMonthly, priceMemo } from '../../../matching/pricing.ts';
import { scheduleBackward } from '../../../matching/insertion.ts';
import { formatClock, parseClock } from '../../../matching/time.ts';
import { FLORIPA_TRAVEL, HaversineProvider } from '../../../matching/travel.ts';
import type { Driver, LatLng, Match, PassengerRequest, RejectionReason, Stop, Weekday } from '../../../matching/types.ts';

const DWELL_MINUTES = 1; // igual ao DEFAULT_MATCH_OPTIONS.dwellMinutes

export const ewkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
const cents = (v: number) => Math.round(v * 100);

export type GroupDetails = {
  groupId: string;
  seats: number;
  days: Weekday[];
  arrivalTime: string;
  driver: { id: string; displayName: string; avatarPath: string | null; rating: number | null; ratingCount: number; verified: boolean };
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

/** Nome público (LGPD M1): primeiro nome + inicial do último sobrenome ("Marina Souza Lima" → "Marina L."). */
export function publicName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Motorista';
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1].replace(/\.$/, '');
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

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
// passageiro vê o caminho que vai percorrer, mas nunca as pontas (casa e
// trabalho do motorista) nem as paradas do motorista fora do seu trecho.
// ---------------------------------------------------------------------------
/** Corte mínimo em cada ponta; o real é sorteado por grupo entre o mínimo e +PREVIEW_TRIM_JITTER. */
export const PREVIEW_TRIM_METERS = 800;
export const PREVIEW_TRIM_JITTER = 500;
export const PREVIEW_MAX_POINTS = 60;
/** Espaçamento mínimo da reamostragem: os pontos enviados não são os vértices da rota. */
const PREVIEW_SPACING_METERS = 150;

const lerp = (a: LatLng, b: LatLng, t: number): LatLng => ({
  lat: a.lat + (b.lat - a.lat) * t,
  lng: a.lng + (b.lng - a.lng) * t,
});

/** Hash FNV-1a → [0, 1). Estável por grupo: buscar de novo não ajuda a "tirar a média" do corte. */
function unitHash(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 2 ** 32;
}

/** Posição de `p` ao longo da polilinha, em metros desde o começo (projeção no segmento mais próximo). */
function distanceAlong(line: LatLng[], p: LatLng): number {
  let best = Infinity;
  let at = 0;
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const seg = haversineMeters(line[i], line[i + 1]);
    const r = nearestPointOnSegment(p, line[i], line[i + 1]);
    if (r.meters < best) {
      best = r.meters;
      at = walked + seg * r.t;
    }
    walked += seg;
  }
  return at;
}

/** Trecho da polilinha entre as distâncias `from` e `to` (metros desde o começo), pontas interpoladas. */
function sliceAlong(line: LatLng[], from: number, to: number): LatLng[] {
  const out: LatLng[] = [];
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const seg = haversineMeters(line[i], line[i + 1]);
    const a = walked;
    const b = walked + seg;
    if (b >= from && a <= to && seg > 0) {
      if (out.length === 0) out.push(lerp(line[i], line[i + 1], Math.max(0, (from - a) / seg)));
      if (b <= to) out.push(line[i + 1]);
      else {
        out.push(lerp(line[i], line[i + 1], (to - a) / seg));
        break;
      }
    }
    walked = b;
  }
  return out;
}

/**
 * Descarta o começo da linha enquanto ele estiver a menos de `meters` (em linha
 * reta) de `center`, cortando exatamente na borda do círculo. Cobre rotas que
 * fazem curva perto de casa.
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

/** Reamostra a polilinha em passos iguais (no máximo `maxPoints`), sem repetir os vértices originais. */
function resample(line: LatLng[], maxPoints: number): LatLng[] {
  const lengths = line.slice(1).map((p, i) => haversineMeters(line[i], p));
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  const n = Math.max(2, Math.min(maxPoints, Math.floor(total / PREVIEW_SPACING_METERS) + 1));
  const out: LatLng[] = [];
  let seg = 0;
  let segStart = 0;
  for (let k = 0; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (seg < lengths.length - 1 && segStart + lengths[seg] < d) segStart += lengths[seg++];
    const t = lengths[seg] === 0 ? 0 : Math.min(1, (d - segStart) / lengths[seg]);
    out.push(lerp(line[seg], line[seg + 1], t));
  }
  return out;
}

const round4 = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e4) / 1e4, lng: Math.round(p.lng * 1e4) / 1e4 });

/**
 * O que o app desenha do caminho do motorista:
 *  1. só o trecho entre o embarque e o desembarque deste passageiro (`from`/`to`),
 *     que ele vai percorrer de qualquer jeito: paradas do motorista fora dele não aparecem;
 *  2. nada a menos de 800–1300 m (sorteado por grupo, em linha reta) da casa e do
 *     trabalho do motorista: o corte é desconhecido, então prolongar a linha não leva às pontas;
 *  3. pontos reamostrados em passos iguais e arredondados a ~10 m (nenhum vértice original).
 * Sem `from`/`to` usa a rota inteira. Rota curta demais para esconder as pontas → lista vazia.
 */
export function routePreview(driver: Driver, from?: LatLng, to?: LatLng): LatLng[] {
  const R = PREVIEW_TRIM_METERS + PREVIEW_TRIM_JITTER * unitHash(driver.id);
  let pts = driver.routeLine && driver.routeLine.length >= 2 ? driver.routeLine : [driver.origin, driver.destination];
  if (from && to) {
    const a = distanceAlong(pts, from);
    const b = distanceAlong(pts, to);
    if (b <= a) return [];
    pts = sliceAlong(pts, a, b);
  }
  pts = leaveCircle(pts, driver.origin, R);
  pts = leaveCircle([...pts].reverse(), driver.origin, R).reverse();
  pts = leaveCircle(pts, driver.destination, R);
  pts = leaveCircle([...pts].reverse(), driver.destination, R).reverse();
  if (pts.length < 2) return [];
  // Depois dos cortes nenhum ponto pode sobrar dentro dos círculos (rota que volta para perto de casa).
  if (pts.some((p) => haversineMeters(p, driver.origin) < R || haversineMeters(p, driver.destination) < R)) {
    pts = pts.filter((p) => haversineMeters(p, driver.origin) >= R && haversineMeters(p, driver.destination) >= R);
    if (pts.length < 2) return [];
  }
  return resample(pts, PREVIEW_MAX_POINTS).map(round4);
}

/** Roda o motor nos grupos candidatos e monta `matches`/`empty` da resposta (api.md, seção 2). */
export function buildMatches(request: PassengerRequest, groups: GroupDetails[], limit: number) {
  const userId = request.passengerId;
  const byId = new Map(groups.map((g) => [g.groupId, g]));
  const drivers = groups.map(toDriver);
  const driverById = new Map(drivers.map((d) => [d.id, d]));

  const provider = new HaversineProvider(FLORIPA_TRAVEL);
  const { matches, rejected } = explainMatches(request, drivers, provider);

  const out = matches.slice(0, limit).map((m) => {
    const g = byId.get(m.driverId)!;
    const p = m.priceBreakdown;
    return {
      groupId: g.groupId,
      driver: {
        id: g.driver.id,
        displayName: publicName(g.driver.displayName),
        // Caminho no bucket "avatars"; o app monta a URL com o endereço do próprio Supabase.
        avatarPath: g.driver.avatarPath,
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
      routePreview: routePreview(driverById.get(m.driverId)!, m.pickup.location, m.dropoff.location),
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
      // Pacotes que o passageiro pode escolher: mesma cota por viagem, taxa menor quanto mais longo.
      packages: packagesFromMonthly(p, m.commonDays.length).map((k) => ({
        kind: k.kind,
        rides: k.ridesPerMonth,
        shareCents: cents(k.costShare),
        platformFeeCents: cents(k.platformFee),
        totalCents: cents(k.total),
        perRideCents: cents(k.total / k.ridesPerMonth),
        feeRate: k.feeRate,
      })),
    };
  });

  return {
    matches: out,
    empty: out.length ? null : { reason: mostFrequent(rejected.map((r) => r.reason)), waitlist: true },
  };
}
