// Lógica pura do ride-publish (sem Deno, sem rede): valida o que o motorista enviou,
// monta a rota base (linha reta densificada entre partida → paradas → destino) e os
// parâmetros da função SQL `publish_driver_ride` (0004_publish_ride.sql).
// Testável com Node: backend/matching/test/ride-publish.test.ts
import { haversineMeters } from '../../../matching/geo.ts';
import { providerKm } from '../../../matching/travel.ts';
import type { TravelTimeProvider } from '../../../matching/travel.ts';
import type { LatLng, Weekday } from '../../../matching/types.ts';
import { WEEKDAYS } from '../../../matching/types.ts';

/** Grande Florianópolis (Ilha, São José, Palhoça, Biguaçu) com folga. Fora disso, é engano. */
export const FLORIPA_BOUNDS = { minLat: -27.95, maxLat: -27.3, minLng: -48.8, maxLng: -48.3 } as const;

export const LIMITS = {
  maxWaypoints: 3,
  seats: { min: 1, max: 4 },
  detour: { min: 2, max: 15 },
  kmPerLiter: { min: 3, max: 50 },
  /** Partida e destino precisam estar a pelo menos isto um do outro, metros. */
  minTripMeters: 500,
  labelMax: 120,
  textMax: 40,
} as const;

/** Placa Mercosul (ABC1D23) ou antiga (ABC1234) — mesmo padrão do check em `vehicles`. */
export const PLATE_RE = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
const CLOCK_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export type PlaceInput = LatLng & { label: string };

export type VehicleInput = {
  make: string;
  model: string;
  color: string;
  plate: string;
  kmPerLiter: number | null;
};

export type RideInput = {
  origin: PlaceInput;
  destination: PlaceInput;
  /** Paradas intermediárias do motorista, na ordem do caminho (0 a 3). */
  stops: PlaceInput[];
  days: Weekday[];
  /** Chegada ao destino, "HH:MM". */
  arrival: string;
  seats: number;
  /** Limite de passageiros a buscar (1..seats). */
  maxStops: number;
  maxDetourMinutes: number;
  vehicle: VehicleInput;
};

export type FieldError = { field: string; message: string };
export type Validation = { ok: true; value: RideInput } | { ok: false; errors: FieldError[] };

export type Action = 'publish' | 'pause' | 'resume';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** "abc-1d23 " → "ABC1D23" */
export function normalizePlate(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  return t.length >= 1 && t.length <= max ? t : null;
}

function insideBounds(p: LatLng): boolean {
  const b = FLORIPA_BOUNDS;
  return p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng;
}

function place(v: unknown, field: string, errors: FieldError[], fallbackLabel?: string): PlaceInput | null {
  if (!isObj(v) || !isNum(v.lat) || !isNum(v.lng)) {
    errors.push({ field, message: 'Escolha o local.' });
    return null;
  }
  const p = { lat: v.lat, lng: v.lng };
  if (!insideBounds(p)) {
    errors.push({ field, message: 'Local fora da Grande Florianópolis.' });
    return null;
  }
  const label = text(v.label, LIMITS.labelMax) ?? fallbackLabel ?? null;
  if (!label) {
    errors.push({ field, message: 'Dê um nome ao local.' });
    return null;
  }
  return { lat: round6(p.lat), lng: round6(p.lng), label };
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Ação pedida no corpo: publicar (padrão), pausar ou retomar a carona atual. */
export function parseAction(body: unknown): Action | null {
  const a = isObj(body) ? body.action : undefined;
  if (a === undefined || a === 'publish') return 'publish';
  if (a === 'pause' || a === 'resume') return a;
  return null;
}

/** Valida o corpo do POST. Mensagens em português, prontas para a tela. */
export function validateRideInput(raw: unknown): Validation {
  const errors: FieldError[] = [];
  const body = isObj(raw) && isObj(raw.ride) ? raw.ride : raw;
  if (!isObj(body)) return { ok: false, errors: [{ field: 'ride', message: 'Dados da carona ausentes.' }] };

  const origin = place(body.origin, 'origin', errors);
  const destination = place(body.destination, 'destination', errors);

  const stops: PlaceInput[] = [];
  if (body.stops !== undefined && body.stops !== null) {
    if (!Array.isArray(body.stops)) errors.push({ field: 'stops', message: 'Paradas inválidas.' });
    else if (body.stops.length > LIMITS.maxWaypoints)
      errors.push({ field: 'stops', message: `No máximo ${LIMITS.maxWaypoints} paradas no caminho.` });
    else
      body.stops.forEach((s, i) => {
        const p = place(s, `stops.${i}`, errors, `Parada ${i + 1}`);
        if (p) stops.push(p);
      });
  }

  if (origin && destination && haversineMeters(origin, destination) < LIMITS.minTripMeters) {
    errors.push({ field: 'destination', message: 'Destino muito perto da partida.' });
  }

  let days: Weekday[] = [];
  if (!Array.isArray(body.days) || body.days.length === 0) {
    errors.push({ field: 'days', message: 'Escolha pelo menos um dia.' });
  } else if (!body.days.every((d) => typeof d === 'string' && (WEEKDAYS as readonly string[]).includes(d))) {
    errors.push({ field: 'days', message: 'Dia da semana inválido.' });
  } else {
    // Ordem da semana, sem repetição.
    days = WEEKDAYS.filter((d) => (body.days as string[]).includes(d));
  }

  const arrival = typeof body.arrival === 'string' ? body.arrival.trim() : '';
  if (!CLOCK_RE.test(arrival)) errors.push({ field: 'arrival', message: 'Horário de chegada inválido (HH:MM).' });

  const seats = body.seats;
  const seatsOk = Number.isInteger(seats) && (seats as number) >= LIMITS.seats.min && (seats as number) <= LIMITS.seats.max;
  if (!seatsOk) errors.push({ field: 'seats', message: `Vagas: de ${LIMITS.seats.min} a ${LIMITS.seats.max}.` });

  const maxStops = body.maxStops;
  if (!Number.isInteger(maxStops) || (maxStops as number) < 1 || (seatsOk && (maxStops as number) > (seats as number))) {
    errors.push({ field: 'maxStops', message: 'Limite de paradas: de 1 até o número de vagas.' });
  }

  const detour = body.maxDetourMinutes;
  if (!isNum(detour) || detour < LIMITS.detour.min || detour > LIMITS.detour.max) {
    errors.push({ field: 'maxDetourMinutes', message: `Desvio máximo: de ${LIMITS.detour.min} a ${LIMITS.detour.max} min.` });
  }

  let vehicle: VehicleInput | null = null;
  const v = body.vehicle;
  if (!isObj(v)) {
    errors.push({ field: 'vehicle', message: 'Informe o veículo.' });
  } else {
    const make = text(v.make, LIMITS.textMax);
    const model = text(v.model, LIMITS.textMax);
    const color = text(v.color, LIMITS.textMax);
    const plate = typeof v.plate === 'string' ? normalizePlate(v.plate) : '';
    if (!make) errors.push({ field: 'vehicle.make', message: 'Informe a marca.' });
    if (!model) errors.push({ field: 'vehicle.model', message: 'Informe o modelo.' });
    if (!color) errors.push({ field: 'vehicle.color', message: 'Informe a cor.' });
    if (!PLATE_RE.test(plate)) errors.push({ field: 'vehicle.plate', message: 'Placa inválida. Ex.: ABC1D23.' });
    let kmPerLiter: number | null = null;
    if (v.kmPerLiter !== undefined && v.kmPerLiter !== null && v.kmPerLiter !== '') {
      if (!isNum(v.kmPerLiter) || v.kmPerLiter < LIMITS.kmPerLiter.min || v.kmPerLiter > LIMITS.kmPerLiter.max) {
        errors.push({ field: 'vehicle.kmPerLiter', message: `Consumo: de ${LIMITS.kmPerLiter.min} a ${LIMITS.kmPerLiter.max} km/l.` });
      } else kmPerLiter = Math.round(v.kmPerLiter * 10) / 10;
    }
    if (make && model && color) vehicle = { make, model, color, plate, kmPerLiter };
  }

  if (errors.length || !origin || !destination || !vehicle) return { ok: false, errors };
  return {
    ok: true,
    value: {
      origin,
      destination,
      stops,
      days,
      arrival,
      seats: seats as number,
      maxStops: maxStops as number,
      maxDetourMinutes: Math.round((detour as number) * 10) / 10,
      vehicle,
    },
  };
}

/**
 * Rota base sem roteador: segmentos retos partida → paradas → destino, densificados
 * a cada `stepMeters` (o pré-filtro ST_DWithin e o "ponto na rota" do motor usam a
 * linha; pontos intermediários deixam a projeção mais estável). Distância e duração
 * pelo provider (haversine × sinuosidade). Na Fase 1 isso vem do OSRM.
 */
export function buildRoutePath(
  waypoints: LatLng[],
  provider: TravelTimeProvider,
  stepMeters = 400,
): { line: LatLng[]; distanceM: number; durationS: number } {
  if (waypoints.length < 2) throw new RangeError('Rota precisa de pelo menos 2 pontos');
  const line: LatLng[] = [];
  let km = 0;
  let minutes = 0;
  const push = (p: LatLng) => {
    const last = line[line.length - 1];
    if (!last || last.lat !== p.lat || last.lng !== p.lng) line.push(p);
  };
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    km += providerKm(provider, a, b);
    minutes += provider.minutes(a, b);
    const n = Math.max(1, Math.ceil(haversineMeters(a, b) / stepMeters));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      push({ lat: round6(a.lat + (b.lat - a.lat) * t), lng: round6(a.lng + (b.lng - a.lng) * t) });
    }
  }
  const end = waypoints[waypoints.length - 1];
  push({ lat: round6(end.lat), lng: round6(end.lng) });
  return { line, distanceM: Math.max(1, Math.round(km * 1000)), durationS: Math.max(1, Math.round(minutes * 60)) };
}

export const pointEwkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
export const lineEwkt = (line: LatLng[]) => `SRID=4326;LINESTRING(${line.map((p) => `${p.lng} ${p.lat}`).join(', ')})`;

/** Parâmetros nomeados da função SQL `publish_driver_ride`. */
export function publishParams(driverId: string, input: RideInput, provider: TravelTimeProvider) {
  const route = buildRoutePath([input.origin, ...input.stops, input.destination], provider);
  return {
    p_driver: driverId,
    p_origin: pointEwkt(input.origin),
    p_origin_label: input.origin.label,
    p_destination: pointEwkt(input.destination),
    p_destination_label: input.destination.label,
    p_waypoints: input.stops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.label })),
    p_path: lineEwkt(route.line),
    p_distance_m: route.distanceM,
    p_duration_s: route.durationS,
    p_days: input.days,
    p_arrival: input.arrival,
    p_seats: input.seats,
    p_max_stops: input.maxStops,
    p_max_detour: input.maxDetourMinutes,
    p_vehicle: {
      make: input.vehicle.make,
      model: input.vehicle.model,
      color: input.vehicle.color,
      plate: input.vehicle.plate,
      kmPerLiter: input.vehicle.kmPerLiter,
    },
  };
}

/** Erro do Postgres (raise exception da função SQL ou constraint) → resposta da API. */
export function mapDbError(err: { message?: string; code?: string } | null | undefined): {
  status: number;
  code: string;
  message: string;
} {
  const msg = err?.message ?? '';
  if (/plate_taken/.test(msg) || (err?.code === '23505' && /plate/.test(msg)))
    return { status: 409, code: 'plate_taken', message: 'Esta placa já está cadastrada em outra conta.' };
  if (/has_members/.test(msg))
    return {
      status: 409,
      code: 'has_members',
      message: 'Sua carona já tem passageiros. Para mudar o trajeto, fale com o suporte.',
    };
  if (/max_stops_gt_seats|too_many_stops/.test(msg) || err?.code === '23514')
    return { status: 400, code: 'invalid_input', message: 'Confira os dados da carona.' };
  if (/profile_not_found/.test(msg)) return { status: 404, code: 'not_found', message: 'Perfil não encontrado.' };
  return { status: 500, code: 'internal', message: 'Não deu para publicar agora. Tente de novo.' };
}
