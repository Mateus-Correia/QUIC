import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PACKAGES,
  costPerKm,
  estimatedCostPerKm,
  monthlyPrice,
  packagePrice,
  packagePrices,
  packagesFromMonthly,
  priceMemo,
  ridesInPackage,
  ridesPerMonth,
} from '../index.ts';

test('custo por km padrão: R$ 6,50/L ÷ 13 km/L + R$ 0,17 de desgaste = R$ 0,67', () => {
  assert.ok(Math.abs(estimatedCostPerKm() - (6.5 / 13 + 0.17)) < 1e-12);
  assert.ok(Math.abs(costPerKm() - 0.67) < 1e-12);
  assert.ok(Math.abs(estimatedCostPerKm({ fuelPricePerLiter: 7, kmPerLiter: 10, wearPerKm: 0.2, extraCostPerKm: 0.1 }) - 1.0) < 1e-12);
});

test('teto público: custo/km do rateio nunca passa de R$ 0,90', () => {
  assert.equal(costPerKm({ fuelPricePerLiter: 8, kmPerLiter: 8 }), 0.9); // estimado 1,25
  assert.equal(costPerKm({}, 1.4), 0.9); // carro gastão: custo próprio também respeita o teto
  assert.ok(Math.abs(costPerKm({}, 0.6) - 0.6) < 1e-12);
});

test('dias com viagem no mês a partir dos dias por semana', () => {
  assert.equal(ridesPerMonth(5), 22);
  assert.equal(ridesPerMonth(3), 13);
  assert.equal(ridesPerMonth(['mon', 'wed', 'fri']), 13);
  assert.equal(ridesPerMonth(['mon', 'mon']), 4); // dias repetidos contam uma vez
});

test('exemplo de referência: 10 km, 3 passageiros + motorista, seg–sex', () => {
  const p = monthlyPrice({ sharedKm: 10, rides: { days: 5 }, passengers: 3 });
  assert.equal(p.ridesPerMonth, 22);
  assert.equal(p.occupants, 4);
  assert.equal(p.costShare, 36.85); // 0,67 × 10 × 22 ÷ (3 + 1)
  assert.equal(p.platformFee, 5.53); // 15% da cota, à parte
  assert.equal(p.total, 42.38);
  assert.equal(p.sharePerRide, 1.68); // liberado ao motorista por viagem com PIN
  assert.equal(p.costPerKmCapped, false);
});

test('taxa da plataforma é cobrada por cima da cota, não descontada do motorista', () => {
  const p = monthlyPrice({ sharedKm: 8, rides: 22, passengers: 2 });
  const share = (0.67 * 8 * 22) / 3;
  assert.equal(p.costShare, Math.round(share * 100) / 100); // cota cheia vai para o motorista
  assert.equal(p.total, Math.round((p.costShare + p.platformFee) * 100) / 100);
  assert.ok(p.total > p.costShare);
  const noFee = monthlyPrice({ sharedKm: 8, rides: 22, passengers: 2 }, { platformFeeRate: 0 });
  assert.equal(noFee.costShare, p.costShare, 'a taxa não altera a cota');
});

test('preço com teto: carro com custo acima de R$ 0,90/km rateia a R$ 0,90/km', () => {
  const p = monthlyPrice({ sharedKm: 10, rides: 22, passengers: 1, vehicleCostPerKm: 1.2 });
  assert.equal(p.costPerKmCapped, true);
  assert.equal(p.costPerKm, 0.9);
  assert.equal(p.estimatedCostPerKm, 1.2);
  assert.equal(p.costShare, 99); // 0,90 × 10 × 22 ÷ 2 (sem teto seria 132)
  assert.equal(p.platformFee, 14.85);
  assert.equal(p.total, 113.85);
});

test('rateio, não lucro: com o "+1", o motorista recupera no máximo p/(p+1) do custo', () => {
  for (let passengers = 1; passengers <= 4; passengers++) {
    const p = monthlyPrice({ sharedKm: 12, rides: 22, passengers });
    const tripCost = costPerKm() * 12 * 22;
    const received = p.costShare * passengers;
    assert.ok(received < tripCost, `p=${passengers}: ${received} ≥ ${tripCost}`);
    assert.ok(Math.abs(received - (tripCost * passengers) / (passengers + 1)) < 0.05);
  }
});

test('mais passageiros → cota menor', () => {
  const totals = [1, 2, 3, 4].map((n) => monthlyPrice({ sharedKm: 10, rides: 22, passengers: n }).total);
  for (let i = 1; i < totals.length; i++) assert.ok(totals[i] < totals[i - 1]);
});

test('memória de cálculo para o recibo separa cota e taxa', () => {
  const memo = priceMemo(monthlyPrice({ sharedKm: 10, rides: 22, passengers: 3 }));
  assert.match(memo, /÷ 4 ocupantes \(3 passageiros \+ motorista\) = R\$ 36,85/);
  assert.match(memo, /Taxa da plataforma Click \(15%, à parte\): R\$ 5,53/);
  assert.match(memo, /Total: R\$ 42,38/);
});

test('entradas inválidas', () => {
  assert.throws(() => monthlyPrice({ sharedKm: 10, rides: 22, passengers: 0 }), RangeError);
  assert.throws(() => monthlyPrice({ sharedKm: 10, rides: 22, passengers: 1.5 }), RangeError);
  assert.throws(() => monthlyPrice({ sharedKm: -1, rides: 22, passengers: 3 }), RangeError);
});

// ---------------------------------------------------------------------------
// Pacotes
// ---------------------------------------------------------------------------

test('pacotes: viagens de cada um para seg–sex e para 3 dias', () => {
  assert.deepEqual(
    PACKAGES.map((p) => ridesInPackage(p.kind, 5)),
    [1, 5, 10, 20, 22],
  );
  assert.deepEqual(
    PACKAGES.map((p) => ridesInPackage(p.kind, 3)),
    [1, 3, 6, 12, 13],
  );
  assert.throws(() => ridesInPackage('week', 0), RangeError);
  assert.throws(() => ridesInPackage('nope' as never, 5), RangeError);
});

test('pacotes: a cota por viagem é a mesma em todos; só a taxa muda', () => {
  const all = packagePrices({ sharedKm: 20, passengers: 2, daysPerWeek: 5 });
  const perRide = (0.67 * 20) / 3;
  for (const p of all) {
    assert.ok(Math.abs(p.costShare - perRide * p.ridesPerMonth) <= 0.01, `${p.kind}: ${p.costShare}`);
    assert.equal(p.platformFee, Math.round(p.costShare * p.feeRate * 100) / 100);
    assert.equal(p.total, Math.round((p.costShare + p.platformFee) * 100) / 100);
  }
  // quanto mais longo, menor a taxa (nunca maior)
  for (let i = 1; i < all.length; i++) assert.ok(all[i].feeRate <= all[i - 1].feeRate);
  // a viagem avulsa sai mais cara por viagem que o mês
  const day = all.find((p) => p.kind === 'day')!;
  const month = all.find((p) => p.kind === 'month')!;
  assert.ok(day.total > month.total / month.ridesPerMonth);
});

test('pacote de 1 mês é o preço mensal; packagesFromMonthly bate centavo a centavo', () => {
  const month = monthlyPrice({ sharedKm: 13.37, rides: { days: 5 }, passengers: 2 });
  const fromMonth = packagesFromMonthly(month, 5);
  const m = fromMonth.find((p) => p.kind === 'month')!;
  assert.equal(m.total, month.total);
  assert.equal(m.costShare, month.costShare);
  const direct = packagePrice('month', { sharedKm: 13.37, passengers: 2, daysPerWeek: 5 });
  assert.equal(direct.total, month.total);
  const week = fromMonth.find((p) => p.kind === 'week')!;
  assert.equal(week.ridesPerMonth, 5);
  assert.ok(Math.abs(week.costShare - (month.costShare / 22) * 5) <= 0.01);
});
