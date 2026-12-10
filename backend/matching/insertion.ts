// Inserção de menor custo e reotimização exaustiva da ordem das paradas.
// Custo = minutos de rota do motorista (pernas + tempo parado em cada parada).

import type { LatLng, Stop } from './types.ts';
import type { TravelTimeProvider } from './travel.ts';

export type RouteOptions = {
  /** Minutos parado em cada embarque/desembarque (encostar, PIN, sair). */
  dwellMinutes?: number;
};

/** Origem → paradas → destino (usa `anchor` da parada quando houver). */
export function routePoints(origin: LatLng, stops: readonly Stop[], destination: LatLng): LatLng[] {
  return [origin, ...stops.map((s) => s.anchor ?? s.location), destination];
}

/** Minutos de cada perna (stops.length + 1 pernas). */
export function legMinutes(
  origin: LatLng,
  stops: readonly Stop[],
  destination: LatLng,
  provider: TravelTimeProvider,
): number[] {
  const pts = routePoints(origin, stops, destination);
  const legs: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) legs.push(provider.minutes(pts[i], pts[i + 1]));
  return legs;
}

/** Tempo parado somado: dwell por parada + acesso fora da via, quando houver. */
export function serviceMinutes(stops: readonly Stop[], options: RouteOptions = {}): number {
  const dwell = options.dwellMinutes ?? 0;
  let total = 0;
  for (const s of stops) total += dwell + (s.accessMinutes ?? 0);
  return total;
}

/** Duração total da rota, minutos. */
export function routeMinutes(
  origin: LatLng,
  stops: readonly Stop[],
  destination: LatLng,
  provider: TravelTimeProvider,
  options: RouteOptions = {},
): number {
  let total = serviceMinutes(stops, options);
  for (const leg of legMinutes(origin, stops, destination, provider)) total += leg;
  return total;
}

export type Schedule = {
  /** Saída do motorista, minutos desde 00:00. */
  departure: number;
  /** Chegada ao destino final, minutos desde 00:00. */
  arrival: number;
  /** Horário de chegada do carro a cada parada (antes do tempo parado). */
  stopTimes: number[];
};

/** Horários a partir de uma chegada fixa ao destino (o motorista sai mais cedo para absorver o desvio). */
export function scheduleBackward(
  origin: LatLng,
  stops: readonly Stop[],
  destination: LatLng,
  arrival: number,
  provider: TravelTimeProvider,
  options: RouteOptions = {},
): Schedule {
  const dwell = options.dwellMinutes ?? 0;
  const legs = legMinutes(origin, stops, destination, provider);
  const total = legs.reduce((a, b) => a + b, 0) + serviceMinutes(stops, options);
  const departure = arrival - total;
  const stopTimes: number[] = [];
  let t = departure;
  for (let i = 0; i < stops.length; i++) {
    t += legs[i];
    stopTimes.push(t);
    t += dwell + (stops[i].accessMinutes ?? 0);
  }
  return { departure, arrival, stopTimes };
}

/** Cada passageiro tem exatamente um embarque e um desembarque, e o embarque vem antes. */
export function isValidOrder(stops: readonly Stop[]): boolean {
  const state = new Map<string, 'in' | 'done'>();
  for (const s of stops) {
    const cur = state.get(s.passengerId);
    if (s.kind === 'pickup') {
      if (cur !== undefined) return false;
      state.set(s.passengerId, 'in');
    } else {
      if (cur !== 'in') return false;
      state.set(s.passengerId, 'done');
    }
  }
  for (const v of state.values()) if (v !== 'done') return false;
  return true;
}

export type Insertion = {
  stops: Stop[];
  /** Índice do embarque na nova sequência. */
  pickupIndex: number;
  /** Índice do desembarque na nova sequência (sempre > pickupIndex). */
  dropoffIndex: number;
  totalMinutes: number;
  /** Minutos acrescentados à rota atual. */
  addedMinutes: number;
};

/**
 * Todas as inserções possíveis do par (embarque, desembarque) na sequência atual,
 * com embarque antes do desembarque, ordenadas da mais barata para a mais cara.
 * O(n²) posições × O(n) para avaliar cada rota; n ≤ 8 na prática.
 */
export function insertionCandidates(
  origin: LatLng,
  destination: LatLng,
  stops: readonly Stop[],
  pickup: Stop,
  dropoff: Stop,
  provider: TravelTimeProvider,
  options: RouteOptions = {},
): Insertion[] {
  if (pickup.kind !== 'pickup' || dropoff.kind !== 'dropoff') {
    throw new TypeError('insertionCandidates espera (pickup, dropoff)');
  }
  const base = routeMinutes(origin, stops, destination, provider, options);
  const out: Insertion[] = [];
  const n = stops.length;
  for (let i = 0; i <= n; i++) {
    for (let j = i; j <= n; j++) {
      const seq = [...stops.slice(0, i), pickup, ...stops.slice(i, j), dropoff, ...stops.slice(j)];
      const total = routeMinutes(origin, seq, destination, provider, options);
      out.push({ stops: seq, pickupIndex: i, dropoffIndex: j + 1, totalMinutes: total, addedMinutes: total - base });
    }
  }
  out.sort((a, b) => a.totalMinutes - b.totalMinutes || a.pickupIndex - b.pickupIndex || a.dropoffIndex - b.dropoffIndex);
  return out;
}

export type AcceptFn = (stops: Stop[], totalMinutes: number) => boolean;

/** Inserção mais barata que satisfaça `accept` (ou a mais barata, sem filtro). */
export function cheapestInsertion(
  origin: LatLng,
  destination: LatLng,
  stops: readonly Stop[],
  pickup: Stop,
  dropoff: Stop,
  provider: TravelTimeProvider,
  options: RouteOptions & { accept?: AcceptFn } = {},
): Insertion | null {
  for (const c of insertionCandidates(origin, destination, stops, pickup, dropoff, provider, options)) {
    if (!options.accept || options.accept(c.stops, c.totalMinutes)) return c;
  }
  return null;
}

/** Gera todas as ordens válidas (embarque antes do desembarque de cada passageiro). */
export function* validOrders(stops: readonly Stop[]): Generator<Stop[]> {
  const pickups = new Map<string, Stop>();
  const dropoffs = new Map<string, Stop>();
  for (const s of stops) (s.kind === 'pickup' ? pickups : dropoffs).set(s.passengerId, s);
  const ids = [...pickups.keys()];
  if (ids.length !== dropoffs.size || ids.some((id) => !dropoffs.has(id))) {
    throw new RangeError('Cada passageiro precisa de um embarque e um desembarque');
  }
  const seq: Stop[] = [];
  const picked = new Set<string>();
  const dropped = new Set<string>();
  function* walk(): Generator<Stop[]> {
    if (seq.length === stops.length) {
      yield [...seq];
      return;
    }
    for (const id of ids) {
      if (!picked.has(id)) {
        picked.add(id);
        seq.push(pickups.get(id) as Stop);
        yield* walk();
        seq.pop();
        picked.delete(id);
      } else if (!dropped.has(id)) {
        dropped.add(id);
        seq.push(dropoffs.get(id) as Stop);
        yield* walk();
        seq.pop();
        dropped.delete(id);
      }
    }
  }
  yield* walk();
}

/**
 * Reotimização exaustiva: testa todas as ordens válidas e devolve a de menor
 * duração que passe em `accept`. Para 4 passageiros são 8!/2⁴ = 2.520 ordens.
 */
export function optimizeOrder(
  origin: LatLng,
  destination: LatLng,
  stops: readonly Stop[],
  provider: TravelTimeProvider,
  options: RouteOptions & { accept?: AcceptFn; maxPassengers?: number } = {},
): { stops: Stop[]; totalMinutes: number } | null {
  const maxPassengers = options.maxPassengers ?? 4;
  const passengers = new Set(stops.map((s) => s.passengerId)).size;
  if (passengers > maxPassengers) {
    throw new RangeError(`Reotimização exaustiva limitada a ${maxPassengers} passageiros (recebeu ${passengers})`);
  }
  let best: { stops: Stop[]; totalMinutes: number } | null = null;
  for (const order of validOrders(stops)) {
    const total = routeMinutes(origin, order, destination, provider, options);
    if (best !== null && total >= best.totalMinutes - 1e-9) continue;
    if (options.accept && !options.accept(order, total)) continue;
    best = { stops: order, totalMinutes: total };
  }
  return best;
}
