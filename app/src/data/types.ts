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

export type Routine = {
  origin: string;
  destination: string;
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
};

export type Subscription = {
  groupId: string;
  startedAt: string; // ISO
  pin: string;
};
