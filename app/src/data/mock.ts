/**
 * Dados simulados (Florianópolis) para a Fase 0.
 * Na Fase 1 isto é substituído pela Edge Function `find-matches`
 * (ver docs/backend/api.md), que usa o motor em backend/matching.
 */
import { packagesFromMonth } from '@/lib/packages';

import type { DayKey, Group, Routine } from './types';

const WEEKDAYS: DayKey[] = ['seg', 'ter', 'qua', 'qui', 'sex'];

/**
 * Mesma fórmula de backend/matching/pricing.ts (rateio, docs/seguranca/regulatorio.md):
 * cota = custo/km × km × viagens ÷ (passageiros + 1), com você incluído entre os passageiros;
 * taxa Click por cima, paga pelo passageiro (15% no mês, mais nos pacotes curtos).
 * Custo/km: R$ 6,50/L ÷ 13 km/L + R$ 0,17 de desgaste = R$ 0,67 (revisão dez/2026).
 */
const COST_PER_KM = 0.67;
export const CLICK_FEE = 0.15;
function pricing(kmShared: number, days: DayKey[], seatsTaken: number) {
  const ridesPerMonth = Math.round(days.length * (52 / 12));
  const passengers = seatsTaken + 1;
  const shareCents = Math.round(((COST_PER_KM * kmShared * ridesPerMonth) / (passengers + 1)) * 100);
  const packages = packagesFromMonth(shareCents, ridesPerMonth, days.length);
  const month = packages.find((p) => p.kind === 'month')!;
  return { priceMonth: month.totalCents / 100, packages };
}

const RAW: Omit<Group, 'priceMonth' | 'packages'>[] = [
  {
    id: 'g-trindade-sapiens',
    driver: { name: 'Marina S.', rating: 4.9, trips: 212, car: 'Onix prata', plate: 'QJT-4E21', verified: true },
    pickup: { label: 'R. Lauro Linhares, 1200', time: '07:32', walkMeters: 180 },
    dropoff: { label: 'Sapiens Parque — portaria', time: '07:54', walkMeters: 90 },
    detourMin: 3,
    seatsTotal: 4,
    seatsTaken: 2,
    days: WEEKDAYS,
    members: ['Lucas', 'Bia'],
    kmShared: 14.2,
    stops: [
      { time: '07:25', label: 'Saída — Carvoeira', kind: 'start' },
      { time: '07:32', label: 'R. Lauro Linhares, 1200', kind: 'pickup', me: true },
      { time: '07:38', label: 'Itacorubi — Hosp. Universitário', kind: 'pickup' },
      { time: '07:54', label: 'Sapiens Parque — portaria', kind: 'dropoff', me: true },
      { time: '07:58', label: 'Chegada — Canasvieiras', kind: 'end' },
    ],
  },
  {
    id: 'g-kobrasol-centro',
    driver: { name: 'Rafael M.', rating: 4.8, trips: 140, car: 'HB20 branco', plate: 'RLK-2B07', verified: true },
    pickup: { label: 'Av. Lédio J. Martins, 300', time: '07:20', walkMeters: 350 },
    dropoff: { label: 'Centro — Praça XV', time: '07:48', walkMeters: 220 },
    detourMin: 5,
    seatsTotal: 4,
    seatsTaken: 3,
    days: WEEKDAYS,
    members: ['Ana', 'Pedro', 'Jô'],
    kmShared: 9.8,
    stops: [
      { time: '07:12', label: 'Saída — Campinas', kind: 'start' },
      { time: '07:20', label: 'Av. Lédio J. Martins, 300', kind: 'pickup', me: true },
      { time: '07:31', label: 'Estreito — R. Fúlvio Aducci', kind: 'pickup' },
      { time: '07:48', label: 'Centro — Praça XV', kind: 'dropoff', me: true },
      { time: '07:52', label: 'Chegada — Centro', kind: 'end' },
    ],
  },
  {
    id: 'g-campeche-ufsc',
    driver: { name: 'Juliana P.', rating: 5.0, trips: 87, car: 'Kwid laranja', plate: 'SCA-9F33', verified: true },
    pickup: { label: 'Av. Pequeno Príncipe, 2400', time: '07:05', walkMeters: 120 },
    dropoff: { label: 'UFSC — Reitoria', time: '07:41', walkMeters: 60 },
    detourMin: 6,
    seatsTotal: 3,
    seatsTaken: 1,
    days: ['seg', 'qua', 'sex'],
    members: ['Caio'],
    kmShared: 17.5,
    stops: [
      { time: '07:00', label: 'Saída — Campeche', kind: 'start' },
      { time: '07:05', label: 'Av. Pequeno Príncipe, 2400', kind: 'pickup', me: true },
      { time: '07:41', label: 'UFSC — Reitoria', kind: 'dropoff', me: true },
      { time: '07:45', label: 'Chegada — Trindade', kind: 'end' },
    ],
  },
  {
    id: 'g-estreito-trindade',
    driver: { name: 'Diego A.', rating: 4.7, trips: 63, car: 'Gol cinza', plate: 'QIA-1C58', verified: false },
    pickup: { label: 'R. Gal. Liberato Bittencourt, 900', time: '07:15', walkMeters: 390 },
    dropoff: { label: 'Trindade — R. Lauro Linhares', time: '07:44', walkMeters: 300 },
    detourMin: 8,
    seatsTotal: 4,
    seatsTaken: 4,
    days: WEEKDAYS,
    members: ['Rui', 'Lia', 'Tati', 'Gui'],
    kmShared: 8.6,
    stops: [
      { time: '07:08', label: 'Saída — Coqueiros', kind: 'start' },
      { time: '07:15', label: 'R. Gal. Liberato Bittencourt, 900', kind: 'pickup', me: true },
      { time: '07:44', label: 'Trindade — R. Lauro Linhares', kind: 'dropoff', me: true },
      { time: '07:47', label: 'Chegada — Pantanal', kind: 'end' },
    ],
  },
];

export const GROUPS: Group[] = RAW.map((g) => ({
  ...g,
  ...pricing(g.kmShared, g.days, Math.min(g.seatsTaken, g.seatsTotal - 1)),
}));

export const DEFAULT_ROUTINE: Routine = {
  origin: '',
  destination: '',
  days: WEEKDAYS,
  arrival: '08:00',
};

/** Busca local simulada: dias em comum, vaga livre, ordenado por desvio. */
export function findGroups(routine: Routine): Group[] {
  return GROUPS.filter((g) => g.days.some((d) => routine.days.includes(d)))
    .slice()
    .sort((a, b) => {
      const fullA = a.seatsTaken >= a.seatsTotal ? 1 : 0;
      const fullB = b.seatsTaken >= b.seatsTotal ? 1 : 0;
      return fullA - fullB || a.detourMin - b.detourMin || a.pickup.walkMeters - b.pickup.walkMeters;
    });
}

export function getGroup(id: string | undefined): Group | undefined {
  return GROUPS.find((g) => g.id === id);
}

/** Comparação de preço mensal para o mesmo trajeto (22 dias úteis, ida). */
export function compareMonthly(g: Group) {
  const uber = Math.round((6 + g.kmShared * 2.1) * 22);
  const bus = Math.round(6.2 * 22);
  return { click: g.priceMonth, uber, bus };
}
