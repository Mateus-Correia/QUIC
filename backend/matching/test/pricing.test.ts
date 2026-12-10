import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costPerKm, estimatedCostPerKm, monthlyPrice, priceMemo, ridesPerMonth } from '../index.ts';

test('custo por km padrão: R$ 6,30/L ÷ 12 km/L + R$ 0,25 de desgaste = R$ 0,775', () => {
  assert.ok(Math.abs(estimatedCostPerKm() - (6.3 / 12 + 0.25)) < 1e-12);
  assert.ok(Math.abs(costPerKm() - 0.775) < 1e-12);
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
  assert.equal(p.costShare, 42.63); // 0,775 × 10 × 22 ÷ (3 + 1) = 42,625
  assert.equal(p.platformFee, 6.39); // 15% da cota, à parte
  assert.equal(p.total, 49.02);
  assert.equal(p.sharePerRide, 1.94); // liberado ao motorista por viagem com PIN
  assert.equal(p.costPerKmCapped, false);
});

test('taxa da plataforma é cobrada por cima da cota, não descontada do motorista', () => {
  const p = monthlyPrice({ sharedKm: 8, rides: 22, passengers: 2 });
  const share = (0.775 * 8 * 22) / 3;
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
  assert.match(memo, /÷ 4 ocupantes \(3 passageiros \+ motorista\) = R\$ 42,63/);
  assert.match(memo, /Taxa da plataforma Click \(15%, à parte\): R\$ 6,39/);
  assert.match(memo, /Total: R\$ 49,02/);
});

test('entradas inválidas', () => {
  assert.throws(() => monthlyPrice({ sharedKm: 10, rides: 22, passengers: 0 }), RangeError);
  assert.throws(() => monthlyPrice({ sharedKm: 10, rides: 22, passengers: 1.5 }), RangeError);
  assert.throws(() => monthlyPrice({ sharedKm: -1, rides: 22, passengers: 3 }), RangeError);
});
