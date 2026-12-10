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
  /** R$/L de gasolina comum (média ANP). Referência 2026: R$ 6,30. */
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

export const DEFAULT_PRICING: PricingParams = {
  fuelPricePerLiter: 6.3,
  kmPerLiter: 12,
  wearPerKm: 0.25,
  extraCostPerKm: 0,
  maxCostPerKm: 0.9,
  platformFeeRate: 0.15,
  weeksPerMonth: 52 / 12,
};

export const roundCents = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

/** Custo/km estimado do veículo, sem teto. Padrões: 6,30/12 + 0,25 = R$ 0,775/km. */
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
