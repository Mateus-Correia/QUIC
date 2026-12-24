// Cota mensal de rateio do passageiro + taxa da plataforma Click.
// Fórmula revisada pela análise regulatória (docs/seguranca/regulatorio.md, seção 5.1,
// e docs/01-equipe-e-plano.md, "Preço"):
//
//   custo/km  = min(gasolina ÷ consumo + desgaste + extras, TETO R$ 0,90/km)
//   cota      = custo/km × km compartilhados × dias com viagem ÷ (passageiros + 1)
//   taxa      = cota × 15%   — cobrada À PARTE, do passageiro; não sai da cota do motorista
//   total     = cota + taxa  — o que o passageiro paga no mês
//
// O "+1" é o motorista pagando a parte dele: com p passageiros ele recupera no máximo
// p/(p+1) do custo do trecho compartilhado — nunca lucra. Sem preço dinâmico: só
// custo, km e dias entram na conta. A cota é liberada ao motorista por viagem
// confirmada pelo PIN (`sharePerRide`).
//
// Vocabulário (regulatório): "cota de rateio", "divisão de custos", "taxa da plataforma".
// Nunca "tarifa", "corrida", "ganhos".

import type { PriceBreakdown, Weekday } from './types.ts';

export type PricingParams = {
  /** R$/L de gasolina comum (média ANP). Florianópolis, 06–12/12/2026: R$ 6,50. */
  fuelPricePerLiter: number;
  /** km/L médio da categoria do carro em uso urbano. */
  kmPerLiter: number;
  /** R$/km de desgaste: pneus, óleo, manutenção. */
  wearPerKm: number;
  /** R$/km de pedágio/estacionamento rateáveis, quando houver. */
  extraCostPerKm: number;
  /** Teto público do custo/km usado no rateio. Revisado trimestralmente pelo índice ANP, nunca por demanda. */
  maxCostPerKm: number;
  /** Taxa da plataforma, sobre a cota, paga pelo passageiro. */
  platformFeeRate: number;
  /** Semanas por mês (52/12). */
  weeksPerMonth: number;
};

// Revisão de dez/2026 (fontes em docs/arquitetura.md, seção "Preço e tempo"):
// gasolina ANP Florianópolis R$ 6,50; carros 1.0 comuns fazem 13,3–13,6 km/L na
// cidade (Inmetro PBEV 2026) — usamos 13; manutenção ~R$ 0,17/km (Canaltech, 2026).
export const DEFAULT_PRICING: PricingParams = {
  fuelPricePerLiter: 6.5,
  kmPerLiter: 13,
  wearPerKm: 0.17,
  extraCostPerKm: 0,
  maxCostPerKm: 0.9,
  platformFeeRate: 0.15,
  weeksPerMonth: 52 / 12,
};

export const roundCents = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

/** Custo/km estimado do veículo, sem teto. Padrões: 6,50/13 + 0,17 = R$ 0,67/km. */
export function estimatedCostPerKm(params: Partial<PricingParams> = {}): number {
  const p = { ...DEFAULT_PRICING, ...params };
  return p.fuelPricePerLiter / p.kmPerLiter + p.wearPerKm + p.extraCostPerKm;
}

/** Custo/km usado no rateio: o estimado, limitado ao teto público. */
export function costPerKm(params: Partial<PricingParams> = {}, vehicleCostPerKm?: number): number {
  const p = { ...DEFAULT_PRICING, ...params };
  return Math.min(vehicleCostPerKm ?? estimatedCostPerKm(p), p.maxCostPerKm);
}

/** Dias com viagem no mês (só ida) para N dias por semana. 5 dias → 22. */
export function ridesPerMonth(days: number | readonly Weekday[], params: Partial<PricingParams> = {}): number {
  const p = { ...DEFAULT_PRICING, ...params };
  const n = typeof days === 'number' ? days : new Set(days).size;
  return Math.round(n * p.weeksPerMonth);
}

export type PriceInput = {
  /** Km que o passageiro fica no carro (embarque → desembarque). */
  sharedKm: number;
  /** Dias com viagem no mês, ou dias da semana em comum. */
  rides: number | { days: number | readonly Weekday[] };
  /** Passageiros no carro, contando este (≥ 1). O motorista é o "+1". */
  passengers: number;
  /** Custo/km próprio do veículo (ainda sujeito ao teto). */
  vehicleCostPerKm?: number;
};

export function monthlyPrice(input: PriceInput, params: Partial<PricingParams> = {}): PriceBreakdown {
  const p = { ...DEFAULT_PRICING, ...params };
  if (!Number.isInteger(input.passengers) || input.passengers < 1) {
    throw new RangeError('passengers deve ser um inteiro ≥ 1');
  }
  if (input.sharedKm < 0) throw new RangeError('sharedKm deve ser ≥ 0');

  const estimated = input.vehicleCostPerKm ?? estimatedCostPerKm(p);
  const cpk = Math.min(estimated, p.maxCostPerKm);
  const rides = typeof input.rides === 'number' ? input.rides : ridesPerMonth(input.rides.days, p);
  const occupants = input.passengers + 1;

  const costShare = roundCents((cpk * input.sharedKm * rides) / occupants);
  const platformFee = roundCents(costShare * p.platformFeeRate);

  return {
    costPerKm: Math.round(cpk * 10000) / 10000,
    estimatedCostPerKm: Math.round(estimated * 10000) / 10000,
    costPerKmCapped: estimated > p.maxCostPerKm + 1e-12,
    sharedKm: Math.round(input.sharedKm * 10) / 10,
    ridesPerMonth: rides,
    passengers: input.passengers,
    occupants,
    costShare,
    sharePerRide: rides > 0 ? roundCents(costShare / rides) : 0,
    platformFee,
    total: roundCents(costShare + platformFee),
  };
}

/** Memória de cálculo para o recibo/checkout (exigência do regulatório, seção 5.4). */
export function priceMemo(b: PriceBreakdown, params: Partial<PricingParams> = {}): string {
  const rate = Math.round(({ ...DEFAULT_PRICING, ...params }).platformFeeRate * 100);
  const brl = (v: number): string => `R$ ${v.toFixed(2).replace('.', ',')}`;
  const cpk = `R$ ${b.costPerKm.toFixed(4).replace('.', ',')}/km`;
  return (
    `Rateio: ${cpk} × ${String(b.sharedKm).replace('.', ',')} km × ${b.ridesPerMonth} dias ÷ ` +
    `${b.occupants} ocupantes (${b.passengers} passageiro${b.passengers > 1 ? 's' : ''} + motorista) = ${brl(b.costShare)}. ` +
    `Taxa da plataforma Click (${rate}%, à parte): ${brl(b.platformFee)}. Total: ${brl(b.total)}.`
  );
}

// ---------------------------------------------------------------------------
// Pacotes: o passageiro escolhe por quanto tempo reserva a vaga.
//
// A cota de rateio por viagem é a MESMA em todos os pacotes (custo/km × km ÷ ocupantes):
// o motorista recebe igual por viagem, não importa o pacote, e continua sem lucro.
// O que muda é só a taxa da plataforma, menor para quem se compromete por mais tempo
// (vaga avulsa dá mais trabalho de encaixe e mais risco de cadeira vazia).
// ---------------------------------------------------------------------------

export type PackageKind = 'day' | 'week' | 'two_weeks' | 'four_weeks' | 'month';

export type PackageSpec = {
  kind: PackageKind;
  /** Rótulo para a tela. */
  label: string;
  /** Semanas cobertas; `null` = uma viagem só. O mês usa 52/12 semanas. */
  weeks: number | null;
  /** Taxa da plataforma sobre a cota, paga pelo passageiro. */
  feeRate: number;
};

export const PACKAGES: readonly PackageSpec[] = [
  { kind: 'day', label: 'Só um dia', weeks: null, feeRate: 0.2 },
  { kind: 'week', label: '1 semana', weeks: 1, feeRate: 0.18 },
  { kind: 'two_weeks', label: '2 semanas', weeks: 2, feeRate: 0.16 },
  { kind: 'four_weeks', label: '4 semanas', weeks: 4, feeRate: 0.15 },
  { kind: 'month', label: '1 mês', weeks: 52 / 12, feeRate: 0.15 },
];

export const PACKAGE_KINDS = PACKAGES.map((p) => p.kind);

export function packageSpec(kind: PackageKind): PackageSpec {
  const spec = PACKAGES.find((p) => p.kind === kind);
  if (!spec) throw new RangeError(`pacote desconhecido: ${kind}`);
  return spec;
}

/** Viagens (só ida) do pacote para N dias por semana. Mês com 5 dias → 22, igual a `ridesPerMonth`. */
export function ridesInPackage(kind: PackageKind, daysPerWeek: number): number {
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) {
    throw new RangeError('daysPerWeek deve ser um inteiro de 1 a 7');
  }
  const spec = packageSpec(kind);
  return spec.weeks === null ? 1 : Math.round(daysPerWeek * spec.weeks);
}

export type PackagePrice = PriceBreakdown & { kind: PackageKind; label: string; feeRate: number };

/** Preço de um pacote: mesma fórmula do mês, com as viagens e a taxa do pacote. */
export function packagePrice(
  kind: PackageKind,
  input: Omit<PriceInput, 'rides'> & { daysPerWeek: number },
  params: Partial<PricingParams> = {},
): PackagePrice {
  const spec = packageSpec(kind);
  const rides = ridesInPackage(kind, input.daysPerWeek);
  const b = monthlyPrice(
    { sharedKm: input.sharedKm, passengers: input.passengers, vehicleCostPerKm: input.vehicleCostPerKm, rides },
    { ...params, platformFeeRate: spec.feeRate },
  );
  return { ...b, kind, label: spec.label, feeRate: spec.feeRate };
}

/** Todos os pacotes, do mais curto ao mais longo. */
export function packagePrices(
  input: Omit<PriceInput, 'rides'> & { daysPerWeek: number },
  params: Partial<PricingParams> = {},
): PackagePrice[] {
  return PACKAGES.map((p) => packagePrice(p.kind, input, params));
}

/**
 * Pacotes a partir do preço mensal já calculado pelo motor: a cota por viagem sai da
 * cota do mês (sem arredondar os km de novo), então o pacote "1 mês" bate centavo a
 * centavo com o preço mensal.
 */
export function packagesFromMonthly(month: PriceBreakdown, daysPerWeek: number): PackagePrice[] {
  const perRide = month.ridesPerMonth > 0 ? month.costShare / month.ridesPerMonth : 0;
  return PACKAGES.map((spec) => {
    const rides = spec.kind === 'month' ? month.ridesPerMonth : ridesInPackage(spec.kind, daysPerWeek);
    const costShare = spec.kind === 'month' ? month.costShare : roundCents(perRide * rides);
    const platformFee = roundCents(costShare * spec.feeRate);
    return {
      ...month,
      ridesPerMonth: rides,
      costShare,
      sharePerRide: rides > 0 ? roundCents(costShare / rides) : 0,
      platformFee,
      total: roundCents(costShare + platformFee),
      kind: spec.kind,
      label: spec.label,
      feeRate: spec.feeRate,
    };
  });
}
