/**
 * Lado do motorista: publicar/editar/pausar a carona (Edge Function ride-publish)
 * e ler a carona publicada (view my_driver_ride, protegida pela RLS).
 * Contrato do servidor: backend/supabase/functions/ride-publish/core.ts.
 */
import { fromDbDays, toDbDays, type DayKey, type LatLng } from '@/data/types';

import { supabase } from './supabase';

export type RidePlace = LatLng & { label: string };

export type RideVehicle = {
  make: string;
  model: string;
  color: string;
  plate: string;
  kmPerLiter: number | null;
};

export type RideStatus = 'open' | 'full' | 'paused';

/** O que o motorista preenche em /publish. */
export type RideDraft = {
  origin: RidePlace;
  destination: RidePlace;
  /** Paradas intermediárias do motorista (0 a 3), na ordem do caminho. */
  stops: RidePlace[];
  days: DayKey[];
  /** Chegada ao destino, "HH:MM". */
  arrival: string;
  seats: number;
  /** Limite de passageiros a buscar (1..seats). */
  maxStops: number;
  maxDetourMinutes: number;
  vehicle: RideVehicle;
};

/** Carona publicada, como a home do motorista mostra. */
export type MyRide = Omit<RideDraft, 'vehicle'> & {
  groupId: string;
  status: RideStatus;
  seatsFilled: number;
  /** Saída estimada para chegar no horário (sem passageiros), "HH:MM". */
  departure: string | null;
  /** Linha da rota base (partida → paradas → destino). */
  routeLine: LatLng[];
  distanceM: number;
  durationS: number;
  vehicle: RideVehicle & { id?: string };
};

export const RIDE_LIMITS = {
  maxStopsOnRoute: 3,
  seats: { min: 1, max: 4 },
  detourOptions: [3, 5, 8, 10],
  kmPerLiter: { min: 3, max: 50 },
} as const;

/** Placa Mercosul (ABC1D23) ou antiga (ABC1234), sem hífen. */
export const PLATE_RE = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
export const normalizePlate = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Erro do servidor com mensagem pronta para a tela (e campos, se for validação). */
export class RideError extends Error {
  code: string;
  fields: { field: string; message: string }[];
  constructor(message: string, code: string, fields: { field: string; message: string }[] = []) {
    super(message);
    this.name = 'RideError';
    this.code = code;
    this.fields = fields;
  }
}

function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

type RideRow = {
  group_id: string;
  status: RideStatus;
  seats: number;
  seats_filled: number;
  days: string[];
  arrival_time: string;
  planned_departure: string | null;
  max_detour_minutes: number;
  max_stops: number;
  origin_label: string | null;
  destination_label: string | null;
  origin_lat: number;
  origin_lng: number;
  destination_lat: number;
  destination_lng: number;
  route_line: [number, number][] | null;
  stops: { lat: number; lng: number; label: string | null }[] | null;
  distance_m: number;
  duration_s: number;
  vehicle: { id: string; make: string; model: string; color: string; plate: string; kmPerLiter: number | null };
};

/** Linha da view my_driver_ride → modelo de tela. */
export function toMyRide(r: RideRow): MyRide {
  const origin = { lat: r.origin_lat, lng: r.origin_lng, label: r.origin_label ?? 'Partida' };
  const destination = { lat: r.destination_lat, lng: r.destination_lng, label: r.destination_label ?? 'Destino' };
  const stops = (r.stops ?? []).map((s, i) => ({ lat: s.lat, lng: s.lng, label: s.label ?? `Parada ${i + 1}` }));
  return {
    groupId: r.group_id,
    status: r.status,
    seats: r.seats,
    seatsFilled: r.seats_filled,
    days: fromDbDays(r.days),
    arrival: String(r.arrival_time).slice(0, 5),
    departure: r.planned_departure ? String(r.planned_departure).slice(0, 5) : null,
    maxStops: r.max_stops,
    maxDetourMinutes: Number(r.max_detour_minutes),
    origin,
    destination,
    stops,
    routeLine: (r.route_line ?? []).map(([lng, lat]) => ({ lat, lng })),
    distanceM: r.distance_m,
    durationS: r.duration_s,
    vehicle: {
      id: r.vehicle.id,
      make: r.vehicle.make,
      model: r.vehicle.model,
      color: r.vehicle.color,
      plate: r.vehicle.plate,
      kmPerLiter: r.vehicle.kmPerLiter === null ? null : Number(r.vehicle.kmPerLiter),
    },
  };
}

/** Carona sem servidor (modo demonstração): rota reta entre os pontos. */
export function localRide(d: RideDraft, previous?: MyRide | null): MyRide {
  return {
    ...d,
    groupId: previous?.groupId ?? 'local-ride',
    status: 'open',
    seatsFilled: 0,
    departure: null,
    routeLine: [d.origin, ...d.stops, d.destination].map(({ lat, lng }) => ({ lat, lng })),
    distanceM: 0,
    durationS: 0,
  };
}

/** Lê o corpo de erro da Edge Function ({ error: { code, message, fields } }). */
async function functionError(error: unknown): Promise<Error> {
  const ctx = (error as { context?: unknown }).context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try {
      const body = (await (ctx as Response).json()) as {
        error?: { code?: string; message?: string; fields?: { field: string; message: string }[] };
      };
      if (body.error?.message) return new RideError(body.error.message, body.error.code ?? 'error', body.error.fields);
    } catch {
      // corpo não é JSON: cai no erro original
    }
  }
  return error instanceof Error ? error : new Error(String(error));
}

async function invoke(body: Record<string, unknown>): Promise<MyRide | null> {
  const { data, error } = await db().functions.invoke('ride-publish', { body });
  if (error) throw await functionError(error);
  const row = (data as { ride: RideRow | null }).ride;
  return row ? toMyRide(row) : null;
}

/** Publica (ou substitui) a carona do motorista. Devolve a carona como ficou no banco. */
export async function publishRide(d: RideDraft): Promise<MyRide> {
  const ride = await invoke({
    ride: {
      origin: d.origin,
      destination: d.destination,
      stops: d.stops,
      days: toDbDays(d.days),
      arrival: d.arrival,
      seats: d.seats,
      maxStops: d.maxStops,
      maxDetourMinutes: d.maxDetourMinutes,
      vehicle: { ...d.vehicle, plate: normalizePlate(d.vehicle.plate) },
    },
  });
  if (!ride) throw new Error('Carona não encontrada depois de publicar');
  return ride;
}

/** Pausa (some da busca de novos passageiros) ou retoma a carona atual. */
export async function setRidePaused(paused: boolean): Promise<MyRide | null> {
  return invoke({ action: paused ? 'pause' : 'resume' });
}

/** Carona vigente do motorista logado (null = ainda não publicou). */
export async function loadMyRide(): Promise<MyRide | null> {
  const { data, error } = await db().from('my_driver_ride').select('*').maybeSingle();
  if (error) throw error;
  return data ? toMyRide(data as RideRow) : null;
}

/** Veículo ativo do próprio usuário (para pré-preencher /publish). */
export async function loadMyVehicle(userId: string): Promise<RideVehicle | null> {
  const { data, error } = await db()
    .from('vehicles')
    .select('make, model, color, plate, km_per_liter')
    .eq('owner_id', userId) // a RLS também mostra carros de grupos em que sou passageiro
    .eq('active', true)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    make: data.make,
    model: data.model,
    color: data.color,
    plate: data.plate,
    kmPerLiter: data.km_per_liter === null ? null : Number(data.km_per_liter),
  };
}

/** Mensagem para a tela: a do servidor quando existe, senão a genérica do app. */
export function rideErrorMessage(e: unknown, fallback: (e: unknown) => string): string {
  return e instanceof RideError ? e.message : fallback(e);
}
