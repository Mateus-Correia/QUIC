import type { PackageKind, PackageOption } from '@/lib/packages';

export type DayKey = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export const DAYS: { key: DayKey; label: string }[] = [
  { key: 'seg', label: 'S' },
  { key: 'ter', label: 'T' },
  { key: 'qua', label: 'Q' },
  { key: 'qui', label: 'Q' },
  { key: 'sex', label: 'S' },
  { key: 'sab', label: 'S' },
  { key: 'dom', label: 'D' },
];

export const DAY_NAMES: Record<DayKey, string> = {
  seg: 'segunda',
  ter: 'terça',
  qua: 'quarta',
  qui: 'quinta',
  sex: 'sexta',
  sab: 'sábado',
  dom: 'domingo',
};

/** "seg a sex", ou "seg · qua · sex" */
export function daysShort(days: DayKey[]) {
  const weekdays: DayKey[] = ['seg', 'ter', 'qua', 'qui', 'sex'];
  if (days.length === 5 && weekdays.every((d) => days.includes(d))) return 'seg a sex';
  if (days.length === 7) return 'todos os dias';
  return DAYS.filter((d) => days.includes(d.key))
    .map((d) => d.key)
    .join(' · ');
}

export type Role ='passenger' | 'driver' | 'both';

/** Códigos do banco e do motor de matching ('mon'..'sun'). */
export type DbDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const TO_DB: Record<DayKey, DbDay> = { seg: 'mon', ter: 'tue', qua: 'wed', qui: 'thu', sex: 'fri', sab: 'sat', dom: 'sun' };
export const toDbDays = (days: DayKey[]) => days.map((d) => TO_DB[d]);
export const fromDbDays = (days: string[]) =>
  DAYS.map((d) => d.key).filter((k) => days.includes(TO_DB[k]));

export type LatLng = { lat: number; lng: number };

export type Routine = {
  id?: string; // id no banco (Fase 1)
  origin: string;
  destination: string;
  originPoint?: LatLng;
  destinationPoint?: LatLng;
  days: DayKey[];
  arrival: string; // "08:00"
};

export type StopKind = 'start' | 'pickup' | 'dropoff' | 'end';

export type Stop = {
  time: string;
  label: string;
  kind: StopKind;
  me?: boolean;
};

export type Driver = {
  name: string;
  rating: number;
  trips: number;
  car: string;
  plate: string;
  verified: boolean;
};

export type Group = {
  id: string;
  driver: Driver;
  pickup: { label: string; time: string; walkMeters: number };
  dropoff: { label: string; time: string; walkMeters: number };
  detourMin: number;
  priceMonth: number;
  seatsTotal: number;
  seatsTaken: number;
  days: DayKey[];
  members: string[];
  stops: Stop[];
  kmShared: number;
  /** Onde você embarca e desembarca (os seus pontos; vêm da busca na Fase 1). */
  pickupPoint?: LatLng;
  dropoffPoint?: LatLng;
  /** Caminho do motorista sem ~500 m em cada ponta (LGPD M2), para desenhar no mapa. */
  routePreview?: LatLng[];
  /** Pacotes que dá para reservar (dia, 1/2/4 semanas, mês), do mais curto ao mais longo. */
  packages: PackageOption[];
};

export type Subscription = {
  groupId: string;
  startedAt: string; // ISO
  pin: string;
  package: PackageKind;
  /** Viagens de ida cobertas. */
  rides: number;
  totalCents: number;
  /** Primeiro e último dia de carona do pacote (ISO, data local). */
  periodStart: string;
  periodEnd: string;
  /** Pacote de um dia não renova. */
  autoRenew: boolean;
};
