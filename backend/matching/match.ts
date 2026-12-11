// findMatches: dado o pedido de um passageiro e os motoristas candidatos (já
// pré-filtrados pelo PostGIS ou não), devolve os grupos compatíveis ordenados.

import type {
  Driver,
  LatLng,
  Match,
  PassengerImpact,
  PassengerRequest,
  PointMode,
  RejectionReason,
  Stop,
  Weekday,
} from './types.ts';
import { distanceToPolylineMeters, nearestPointOnPolyline } from './geo.ts';
import { cheapestInsertion, optimizeOrder, routeMinutes, routePoints, scheduleBackward } from './insertion.ts';
import { monthlyPrice } from './pricing.ts';
import type { PricingParams } from './pricing.ts';
import { formatClock, parseClock } from './time.ts';
import { providerKm } from './travel.ts';
import type { TravelTimeProvider } from './travel.ts';

export type MatchOptions = {
  /** Desvio total máximo do motorista vs. rota direta (todas as paradas somadas), minutos. */
  maxDriverDetourMinutes: number;
  /** Tempo extra máximo imposto a cada passageiro que já está no grupo, minutos. */
  maxPassengerExtraMinutes: number;
  /** Caminhada máxima até o ponto de embarque (e do desembarque ao destino), metros. */
  maxWalkMeters: number;
  /** Corredor do pré-filtro: origem e destino do passageiro a ≤ X m da rota do motorista. */
  corridorMeters: number;
  minCommonDays: number;
  /** Minutos parado em cada embarque/desembarque. */
  dwellMinutes: number;
  /** Fator de sinuosidade da caminhada sobre a linha reta. */
  walkFactor: number;
  /**
   * Preferência pela porta: entre as opções viáveis, aceita até X minutos a mais de
   * desvio para poupar caminhada ao passageiro. 0 = sempre o menor desvio.
   */
  doorPreferenceMinutes: number;
  /**
   * Modelar a busca na porta como A → R → porta → R → B (R = ponto da rota mais próximo),
   * cobrando ida e volta pelas ruas locais quando a porta fica a mais de `curbsideMeters`
   * da rota. Sem isso, o haversine acha "quase de graça" um ponto 300 m ao lado do meio
   * de um trecho reto. Com OSRM (que já conhece a malha), desligue.
   */
  offRouteAccess: boolean;
  /** Até esta distância da rota o carro para no meio-fio, sem custo de acesso. */
  curbsideMeters: number;
  /** Velocidade nas ruas locais de acesso, km/h. */
  accessSpeedKmh: number;
  /** Sinuosidade das ruas locais de acesso. */
  accessSinuosity: number;
  /** Reotimizar a ordem das paradas por busca exaustiva quando o grupo couber. */
  reoptimize: boolean;
  /** Limite de passageiros para a busca exaustiva. */
  maxPassengersForExhaustive: number;
  pricing: Partial<PricingParams>;
  /** Máximo de resultados devolvidos. */
  limit: number;
};

export const DEFAULT_MATCH_OPTIONS: MatchOptions = {
  maxDriverDetourMinutes: 8,
  maxPassengerExtraMinutes: 5,
  maxWalkMeters: 400,
  corridorMeters: 2000,
  minCommonDays: 1,
  dwellMinutes: 1,
  walkFactor: 1.2,
  doorPreferenceMinutes: 2,
  offRouteAccess: true,
  curbsideMeters: 50,
  accessSpeedKmh: 20,
  accessSinuosity: 1.3,
  reoptimize: true,
  maxPassengersForExhaustive: 4,
  pricing: {},
  limit: 20,
};

const EPS = 1e-9;

export type Evaluation = { ok: true; match: Match } | { ok: false; driverId: string; reason: RejectionReason };

type PointOption = { location: LatLng; mode: PointMode; walkMeters: number; accessMinutes: number; anchor?: LatLng };

type Option = {
  pickup: PointOption;
  dropoff: PointOption;
  stops: Stop[];
  totalMinutes: number;
  detour: number;
};

/** Porta do passageiro + ponto da rota do motorista mais próximo (se a caminhada couber). */
function pointOptions(target: LatLng, line: LatLng[], opts: MatchOptions): PointOption[] {
  const near = nearestPointOnPolyline(target, line);
  const accessMinutes =
    opts.offRouteAccess && near.meters > opts.curbsideMeters
      ? ((2 * (near.meters / 1000) * opts.accessSinuosity) / opts.accessSpeedKmh) * 60
      : 0;
  const door: PointOption = { location: target, mode: 'door', walkMeters: 0, accessMinutes };
  if (accessMinutes > 0) door.anchor = near.point;
  const out: PointOption[] = [door];
  const walk = near.meters * opts.walkFactor;
  if (near.meters > 5 && walk <= opts.maxWalkMeters) {
    out.push({ location: near.point, mode: 'route_point', walkMeters: Math.round(walk), accessMinutes: 0 });
  }
  return out;
}

function passengerTimes(stops: readonly Stop[], stopTimes: number[]): Map<string, { pickup: number; dropoff: number }> {
  const m = new Map<string, { pickup: number; dropoff: number }>();
  stops.forEach((s, i) => {
    const cur = m.get(s.passengerId) ?? { pickup: NaN, dropoff: NaN };
    if (s.kind === 'pickup') cur.pickup = stopTimes[i];
    else cur.dropoff = stopTimes[i];
    m.set(s.passengerId, cur);
  });
  return m;
}

/**
 * Tempo extra de um passageiro existente = max(aumento do tempo dentro do carro,
 * quanto o horário de embarque mudou). Com chegada fixa do motorista, um desvio
 * depois do desembarque dele antecipa o embarque — isso também é custo para ele.
 */
function impacts(
  before: Map<string, { pickup: number; dropoff: number }>,
  after: Map<string, { pickup: number; dropoff: number }>,
): PassengerImpact[] {
  const out: PassengerImpact[] = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) continue;
    const rideIncrease = a.dropoff - a.pickup - (b.dropoff - b.pickup);
    const pickupShift = Math.abs(a.pickup - b.pickup);
    out.push({ passengerId: id, extraMinutes: Math.max(0, rideIncrease, pickupShift) });
  }
  return out;
}

function sumKm(points: LatLng[], provider: TravelTimeProvider): number {
  let km = 0;
  for (let i = 0; i < points.length - 1; i++) km += providerKm(provider, points[i], points[i + 1]);
  return km;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Avalia um motorista para um pedido. Devolve o match ou o motivo da rejeição. */
export function evaluateDriver(
  request: PassengerRequest,
  driver: Driver,
  provider: TravelTimeProvider,
  options: Partial<MatchOptions> = {},
): Evaluation {
  const opts: MatchOptions = { ...DEFAULT_MATCH_OPTIONS, ...options };
  const reject = (reason: RejectionReason): Evaluation => ({ ok: false, driverId: driver.id, reason });
  const route = { dwellMinutes: opts.dwellMinutes };

  // 1. Dias em comum.
  const commonDays: Weekday[] = request.days.filter((d) => driver.days.includes(d));
  if (new Set(commonDays).size < opts.minCommonDays) return reject('no_common_days');

  // 2. Lotação.
  const members = new Set(driver.stops.map((s) => s.passengerId));
  if (members.has(request.passengerId)) return reject('already_in_group');
  if (members.size >= driver.seats) return reject('car_full');
  // Limite de paradas do motorista: para o passageiro, é o mesmo que carro cheio
  // (mantém os motivos estáveis para o app).
  if (driver.maxStops !== undefined && members.size >= driver.maxStops) return reject('car_full');

  // 3. Corredor (o mesmo critério do ST_DWithin no banco; repetido aqui para uso offline).
  const line = driver.routeLine ?? routePoints(driver.origin, driver.stops, driver.destination);
  if (
    distanceToPolylineMeters(request.origin, line) > opts.corridorMeters ||
    distanceToPolylineMeters(request.destination, line) > opts.corridorMeters
  ) {
    return reject('out_of_corridor');
  }

  // 4. Situação atual do grupo.
  const arrival = parseClock(driver.arrivalTime);
  const directMinutes = provider.minutes(driver.origin, driver.destination);
  const currentMinutes = routeMinutes(driver.origin, driver.stops, driver.destination, provider, route);
  const currentSchedule = scheduleBackward(driver.origin, driver.stops, driver.destination, arrival, provider, route);
  const before = passengerTimes(driver.stops, currentSchedule.stopTimes);
  const window = request.arrivalWindow;
  parseClock(window.earliest);
  parseClock(window.latest);

  // Desvio máximo: o do motorista (publicado com a carona) tem prioridade sobre o padrão.
  const maxDetour = driver.maxDetourMinutes ?? opts.maxDriverDetourMinutes;

  const check = (stops: Stop[], total: number): RejectionReason | null => {
    if (total - directMinutes > maxDetour + EPS) return 'detour_too_long';
    const sched = scheduleBackward(driver.origin, stops, driver.destination, arrival, provider, route);
    for (let i = 0; i < stops.length; i++) {
      const w = stops[i].window;
      if (!w) continue;
      const t = sched.stopTimes[i];
      if (t < parseClock(w.earliest) - EPS || t > parseClock(w.latest) + EPS) return 'time_window';
    }
    for (const imp of impacts(before, passengerTimes(stops, sched.stopTimes))) {
      if (imp.extraMinutes > opts.maxPassengerExtraMinutes + EPS) return 'passenger_delay';
    }
    return null;
  };
  const accept = (stops: Stop[], total: number): boolean => check(stops, total) === null;

  // 5. Para cada combinação de ponto de embarque × desembarque, a melhor sequência viável.
  const feasible: Option[] = [];
  let cheapestInfeasible: { total: number; reason: RejectionReason } | null = null;
  const canExhaust = opts.reoptimize && members.size + 1 <= opts.maxPassengersForExhaustive;

  for (const pu of pointOptions(request.origin, line, opts)) {
    for (const dof of pointOptions(request.destination, line, opts)) {
      const pickup: Stop = { id: `${request.id}:pickup`, passengerId: request.passengerId, kind: 'pickup', location: pu.location };
      const dropoff: Stop = {
        id: `${request.id}:dropoff`,
        passengerId: request.passengerId,
        kind: 'dropoff',
        location: dof.location,
        window,
      };
      for (const [stop, opt] of [[pickup, pu], [dropoff, dof]] as const) {
        if (opt.anchor) {
          stop.anchor = opt.anchor;
          stop.accessMinutes = Math.round(opt.accessMinutes * 100) / 100;
        }
      }
      const any = cheapestInsertion(driver.origin, driver.destination, driver.stops, pickup, dropoff, provider, route);
      if (!any) continue;
      let best = cheapestInsertion(driver.origin, driver.destination, driver.stops, pickup, dropoff, provider, {
        ...route,
        accept,
      });
      let bestStops = best?.stops ?? null;
      let bestTotal = best?.totalMinutes ?? Infinity;
      if (canExhaust) {
        const opt = optimizeOrder(driver.origin, driver.destination, any.stops, provider, {
          ...route,
          accept,
          maxPassengers: opts.maxPassengersForExhaustive,
        });
        if (opt && opt.totalMinutes < bestTotal - EPS) {
          bestStops = opt.stops;
          bestTotal = opt.totalMinutes;
        }
      }
      if (bestStops) {
        feasible.push({ pickup: pu, dropoff: dof, stops: bestStops, totalMinutes: bestTotal, detour: bestTotal - directMinutes });
      } else {
        const reason = check(any.stops, any.totalMinutes) ?? 'detour_too_long';
        if (!cheapestInfeasible || any.totalMinutes < cheapestInfeasible.total) {
          cheapestInfeasible = { total: any.totalMinutes, reason };
        }
      }
    }
  }
  if (feasible.length === 0) return reject(cheapestInfeasible?.reason ?? 'detour_too_long');

  // 6. Escolha: menor desvio; mas aceita até `doorPreferenceMinutes` a mais para caminhar menos.
  feasible.sort((a, b) => a.detour - b.detour);
  const minDetour = feasible[0].detour;
  const walkOf = (o: Option): number => o.pickup.walkMeters + o.dropoff.walkMeters;
  const chosen = feasible
    .filter((o) => o.detour <= minDetour + opts.doorPreferenceMinutes + EPS)
    .sort((a, b) => walkOf(a) - walkOf(b) || a.detour - b.detour)[0];

  // 7. Horários, distância compartilhada e preço.
  const sched = scheduleBackward(driver.origin, chosen.stops, driver.destination, arrival, provider, route);
  const pIdx = chosen.stops.findIndex((s) => s.passengerId === request.passengerId && s.kind === 'pickup');
  const dIdx = chosen.stops.findIndex((s) => s.passengerId === request.passengerId && s.kind === 'dropoff');
  const sharedKm = sumKm(chosen.stops.slice(pIdx, dIdx + 1).map((s) => s.location), provider);
  const passengers = members.size + 1; // quem já está + o novo
  const occupants = passengers + 1; // + motorista
  const price = monthlyPrice(
    { sharedKm, rides: { days: commonDays }, passengers, vehicleCostPerKm: driver.costPerKm },
    opts.pricing,
  );
  const after = passengerTimes(chosen.stops, sched.stopTimes);

  return {
    ok: true,
    match: {
      requestId: request.id,
      driverId: driver.id,
      driverName: driver.name,
      driverRating: driver.rating,
      pickup: { location: chosen.pickup.location, mode: chosen.pickup.mode, walkMeters: chosen.pickup.walkMeters, time: formatClock(sched.stopTimes[pIdx]) },
      dropoff: { location: chosen.dropoff.location, mode: chosen.dropoff.mode, walkMeters: chosen.dropoff.walkMeters, time: formatClock(sched.stopTimes[dIdx]) },
      detourMinutes: round1(chosen.detour),
      addedMinutes: round1(chosen.totalMinutes - currentMinutes),
      walkMeters: walkOf(chosen),
      driverDeparture: formatClock(sched.departure),
      driverArrival: formatClock(sched.arrival),
      commonDays,
      occupants,
      // O motorista pode buscar menos gente do que cabe no carro (maxStops).
      seatsLeft: Math.max(0, Math.min(driver.seats, driver.maxStops ?? driver.seats) - members.size - 1),
      sharedKm: round1(sharedKm),
      monthlyPrice: price.total,
      priceBreakdown: price,
      stops: chosen.stops,
      passengerImpacts: impacts(before, after).map((i) => ({ ...i, extraMinutes: round1(i.extraMinutes) })),
    },
  };
}

/** Distância do horário de chegada ao horário preferido do passageiro, minutos. */
function timeGap(match: Match, request: PassengerRequest): number {
  const preferred = parseClock(request.preferredArrival ?? request.arrivalWindow.latest);
  return Math.abs(parseClock(match.dropoff.time) - preferred);
}

/**
 * Ordenação: desvio (faixas de 1 min) → caminhada (faixas de 50 m) → proximidade
 * do horário preferido (faixas de 5 min) → avaliação (maior primeiro) → id.
 * As faixas evitam que diferenças irrelevantes de segundos/metros atropelem o critério seguinte.
 */
export function compareMatches(a: Match, b: Match, request: PassengerRequest): number {
  return (
    Math.round(a.detourMinutes) - Math.round(b.detourMinutes) ||
    Math.round(a.walkMeters / 50) - Math.round(b.walkMeters / 50) ||
    Math.round(timeGap(a, request) / 5) - Math.round(timeGap(b, request) / 5) ||
    b.driverRating - a.driverRating ||
    a.driverId.localeCompare(b.driverId)
  );
}

/** Avalia todos os motoristas e devolve os matches compatíveis, já ordenados. */
export function findMatches(
  request: PassengerRequest,
  drivers: readonly Driver[],
  provider: TravelTimeProvider,
  options: Partial<MatchOptions> = {},
): Match[] {
  const limit = options.limit ?? DEFAULT_MATCH_OPTIONS.limit;
  const matches: Match[] = [];
  for (const d of drivers) {
    const ev = evaluateDriver(request, d, provider, options);
    if (ev.ok) matches.push(ev.match);
  }
  return matches.sort((a, b) => compareMatches(a, b, request)).slice(0, limit);
}

/** Igual a findMatches, mas também devolve por que cada motorista foi descartado (útil para debug e métricas). */
export function explainMatches(
  request: PassengerRequest,
  drivers: readonly Driver[],
  provider: TravelTimeProvider,
  options: Partial<MatchOptions> = {},
): { matches: Match[]; rejected: { driverId: string; reason: RejectionReason }[] } {
  const matches: Match[] = [];
  const rejected: { driverId: string; reason: RejectionReason }[] = [];
  for (const d of drivers) {
    const ev = evaluateDriver(request, d, provider, options);
    if (ev.ok) matches.push(ev.match);
    else rejected.push({ driverId: ev.driverId, reason: ev.reason });
  }
  matches.sort((a, b) => compareMatches(a, b, request));
  return { matches, rejected };
}
