/**
 * Pacotes de reserva: o passageiro escolhe por quanto tempo fica com a vaga.
 *
 * Mesma regra de backend/matching/pricing.ts (PACKAGES): a cota de rateio por viagem
 * é igual em todos os pacotes; só a taxa da plataforma muda (menor quanto mais longo).
 * Com servidor, os valores vêm prontos do match-search; aqui só para o modo
 * demonstração e para respostas antigas sem `packages`.
 */
import type { DayKey } from '@/data/types';

export type PackageKind = 'day' | 'week' | 'two_weeks' | 'four_weeks' | 'month';

export type PackageOption = {
  kind: PackageKind;
  /** Viagens de ida cobertas pelo pacote. */
  rides: number;
  shareCents: number;
  platformFeeCents: number;
  totalCents: number;
  perRideCents: number;
  feeRate: number;
};

export const PACKAGES: readonly { kind: PackageKind; label: string; weeks: number | null; feeRate: number }[] = [
  { kind: 'day', label: 'Só um dia', weeks: null, feeRate: 0.2 },
  { kind: 'week', label: '1 semana', weeks: 1, feeRate: 0.18 },
  { kind: 'two_weeks', label: '2 semanas', weeks: 2, feeRate: 0.16 },
  { kind: 'four_weeks', label: '4 semanas', weeks: 4, feeRate: 0.15 },
  { kind: 'month', label: '1 mês', weeks: 52 / 12, feeRate: 0.15 },
];

export const PACKAGE_KINDS = PACKAGES.map((p) => p.kind);

export function isPackageKind(v: unknown): v is PackageKind {
  return typeof v === 'string' && (PACKAGE_KINDS as string[]).includes(v);
}

export function packageLabel(kind: PackageKind) {
  return PACKAGES.find((p) => p.kind === kind)?.label ?? kind;
}

/** Viagens do pacote para N dias por semana (mês com 5 dias = 22). */
export function ridesIn(kind: PackageKind, daysPerWeek: number) {
  const spec = PACKAGES.find((p) => p.kind === kind)!;
  return spec.weeks === null ? 1 : Math.max(1, Math.round(daysPerWeek * spec.weeks));
}

/**
 * Pacotes a partir da cota mensal (centavos) e das viagens do mês, como em
 * `packagesFromMonthly` no servidor: o mês bate centavo a centavo com o preço mensal.
 */
export function packagesFromMonth(monthShareCents: number, ridesPerMonth: number, daysPerWeek: number): PackageOption[] {
  const perRide = ridesPerMonth > 0 ? monthShareCents / ridesPerMonth : 0;
  return PACKAGES.map((spec) => {
    const rides = spec.kind === 'month' ? ridesPerMonth : ridesIn(spec.kind, daysPerWeek);
    const shareCents = spec.kind === 'month' ? monthShareCents : Math.round(perRide * rides);
    const platformFeeCents = Math.round(shareCents * spec.feeRate);
    const totalCents = shareCents + platformFeeCents;
    return {
      kind: spec.kind,
      rides,
      shareCents,
      platformFeeCents,
      totalCents,
      perRideCents: Math.round(totalCents / rides),
      feeRate: spec.feeRate,
    };
  });
}

const JS_DAY: Record<DayKey, number> = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 };

/** Os dias de carona do pacote, a partir de amanhã, um por viagem coberta. */
export function packageRideDates(days: DayKey[], rides: number, from: Date = new Date()): Date[] {
  const wanted = new Set(days.map((d) => JS_DAY[d]));
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  const out: Date[] = [];
  // Teto de 400 dias só por segurança.
  for (let i = 0; i < 400 && wanted.size > 0 && out.length < rides; i++) {
    if (wanted.has(d.getDay())) out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/**
 * Período do pacote: começa no próximo dia de carona (a partir de amanhã) e
 * termina no dia da última viagem coberta.
 */
export function packagePeriod(days: DayKey[], rides: number, from: Date = new Date()): { start: Date; end: Date } {
  const dates = packageRideDates(days, rides, from);
  const fallback = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  return { start: dates[0] ?? fallback, end: dates[dates.length - 1] ?? fallback };
}

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "ter, 15/12" */
export function shortDate(d: Date) {
  return `${WEEKDAY[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "ter, 15/12" ou "ter, 15/12 a seg, 11/01" */
export function periodLabel(p: { start: Date; end: Date }) {
  const same = p.start.toDateString() === p.end.toDateString();
  return same ? shortDate(p.start) : `${shortDate(p.start)} a ${shortDate(p.end)}`;
}

/** "2026-12-15" → Date local (sem fuso). */
export function fromIsoDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Resumo da reserva: "2 semanas · ter, 15/12 a seg, 28/12". */
export function reservationLabel(sub: { package: PackageKind; periodStart: string; periodEnd: string }) {
  return `${packageLabel(sub.package)} · ${periodLabel({ start: fromIsoDate(sub.periodStart), end: fromIsoDate(sub.periodEnd) })}`;
}

/**
 * Situação da reserva hoje: antes do primeiro dia, no período, ou terminada.
 * Pacote que renova não termina (a renovação ainda é simulada).
 */
export function reservationStatus(
  sub: { periodStart: string; periodEnd: string; autoRenew: boolean },
  now: Date = new Date(),
): 'upcoming' | 'active' | 'ended' {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (today < fromIsoDate(sub.periodStart).getTime()) return 'upcoming';
  if (today > fromIsoDate(sub.periodEnd).getTime() && !sub.autoRenew) return 'ended';
  return 'active';
}
