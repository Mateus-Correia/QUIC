/**
 * Acesso ao Supabase usado pelas telas (Fase 1). Leituras e escritas simples vão
 * direto pelo PostgREST, protegidas pela RLS (docs/backend/api.md, "Convenções").
 */
import { fromDbDays, toDbDays, type Group, type LatLng, type Role, type Routine } from '@/data/types';
import { isPackageKind, packagesFromMonth, type PackageOption } from '@/lib/packages';

import { supabase } from './supabase';

function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

const point = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;

/** "08:00" → "07:45" (janela de chegada de 15 min até o horário escolhido). */
function minus15(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m - 15;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export type Profile = { displayName: string; role: Role };

export async function loadProfile(userId: string): Promise<Profile> {
  const { data, error } = await db().from('profiles').select('display_name, role').eq('id', userId).single();
  if (error) throw error;
  return { displayName: data.display_name, role: data.role as Role };
}

export async function saveRole(userId: string, role: Role) {
  const { error } = await db().from('profiles').update({ role }).eq('id', userId);
  if (error) throw error;
}

/** Papel da rotina no banco: quem escolheu "os dois" começa como passageiro. */
const routineRole = (role: Role | null) => (role === 'driver' ? 'driver' : 'passenger');

export async function loadRoutine(role: Role | null): Promise<Routine | null> {
  const { data, error } = await db()
    .from('my_routines')
    .select('*')
    .eq('role', routineRole(role))
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    origin: data.origin_label ?? '',
    destination: data.destination_label ?? '',
    originPoint: { lat: data.origin_lat, lng: data.origin_lng },
    destinationPoint: { lat: data.destination_lat, lng: data.destination_lng },
    days: fromDbDays(data.days),
    arrival: String(data.arrival_latest).slice(0, 5),
  };
}

/** Cria ou substitui a rotina ativa do usuário para o papel atual. Devolve o id. */
export async function saveRoutine(userId: string, role: Role | null, r: Routine): Promise<string> {
  if (!r.originPoint || !r.destinationPoint) throw new Error('Rotina sem coordenadas');
  const row = {
    user_id: userId,
    role: routineRole(role),
    origin: point(r.originPoint),
    destination: point(r.destinationPoint),
    origin_label: r.origin,
    destination_label: r.destination,
    days: toDbDays(r.days),
    arrival_earliest: minus15(r.arrival),
    arrival_latest: r.arrival,
    active: true,
  };
  const current = await db()
    .from('routines')
    .select('id')
    .eq('role', row.role)
    .eq('active', true)
    .maybeSingle();
  if (current.error) throw current.error;

  const q = current.data
    ? db().from('routines').update(row).eq('id', current.data.id).select('id').single()
    : db().from('routines').insert(row).select('id').single();
  const { data, error } = await q;
  if (error) throw error;
  return data.id as string;
}

// ---------------------------------------------------------------------------
// Busca de grupos (Edge Function match-search — docs/backend/api.md, seção 2)
// ---------------------------------------------------------------------------
type ApiPoint = { location: LatLng; mode: 'door' | 'route_point'; walkMeters: number; time: string };
type ApiMatch = {
  groupId: string;
  driver: { id: string; displayName: string; rating: number | null; ratingCount: number; verified: boolean };
  vehicle: { make: string; model: string; color: string };
  pickup: ApiPoint;
  dropoff: ApiPoint;
  detourMinutes: number;
  commonDays: string[];
  seatsTotal: number;
  seatsLeft: number;
  sharedKm: number;
  timeline: { time: string; kind: 'start' | 'pickup' | 'dropoff' | 'end'; me: boolean }[];
  price: { totalCents: number; shareCents: number; platformFeeCents: number; ridesPerMonth?: number; memo: string };
  /** Pacotes (dia, 1/2/4 semanas, mês). Pode faltar em respostas antigas. */
  packages?: PackageOption[];
  /** Caminho do motorista sem as pontas (pode faltar em respostas antigas). */
  routePreview?: LatLng[];
};
export type EmptyReason =
  | 'no_common_days'
  | 'car_full'
  | 'out_of_corridor'
  | 'detour_too_long'
  | 'time_window'
  | 'passenger_delay'
  | 'already_in_group'
  | 'no_drivers';

const pointLabel = (p: ApiPoint, which: 'embarque' | 'desembarque') =>
  p.mode === 'door' ? (which === 'embarque' ? 'Na sua porta' : 'No seu destino') : `Ponto na rota, ${p.walkMeters} m a pé`;

const STOP_LABEL = {
  start: () => 'Saída do motorista',
  end: () => 'Chegada do motorista',
  pickup: (me: boolean) => (me ? 'Seu embarque' : 'Embarque de outro passageiro'),
  dropoff: (me: boolean) => (me ? 'Seu desembarque' : 'Desembarque de outro passageiro'),
};

/** Resposta da API → modelo de tela. Sem dados dos outros passageiros (a API não manda). */
export function toGroup(m: ApiMatch): Group {
  return {
    id: m.groupId,
    driver: {
      name: m.driver.displayName,
      rating: m.driver.rating ?? 0,
      trips: m.driver.ratingCount,
      car: `${m.vehicle.model} ${m.vehicle.color.toLowerCase()}`,
      plate: '', // a placa só aparece depois da assinatura
      verified: m.driver.verified,
    },
    pickup: { label: pointLabel(m.pickup, 'embarque'), time: m.pickup.time, walkMeters: m.pickup.walkMeters },
    dropoff: { label: pointLabel(m.dropoff, 'desembarque'), time: m.dropoff.time, walkMeters: m.dropoff.walkMeters },
    detourMin: Math.round(m.detourMinutes),
    priceMonth: m.price.totalCents / 100,
    seatsTotal: m.seatsTotal,
    seatsTaken: m.seatsTotal - m.seatsLeft - 1, // passageiros que já estão, sem contar você
    days: fromDbDays(m.commonDays),
    members: [],
    stops: m.timeline.map((s) => ({ time: s.time, kind: s.kind, me: s.me, label: STOP_LABEL[s.kind](s.me) })),
    kmShared: m.sharedKm,
    pickupPoint: m.pickup.location,
    dropoffPoint: m.dropoff.location,
    routePreview: m.routePreview ?? [],
    packages:
      m.packages?.filter((p) => isPackageKind(p.kind)) ??
      packagesFromMonth(m.price.shareCents, m.price.ridesPerMonth ?? Math.round(m.commonDays.length * (52 / 12)), m.commonDays.length),
  };
}

export async function fetchMatches(): Promise<{ groups: Group[]; empty: EmptyReason | null }> {
  const { data, error } = await db().functions.invoke('match-search', { body: { limit: 10 } });
  if (error) throw error;
  return { groups: (data.matches as ApiMatch[]).map(toGroup), empty: data.empty?.reason ?? null };
}
