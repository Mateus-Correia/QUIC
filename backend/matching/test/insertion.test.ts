import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HaversineProvider,
  PLACES,
  cheapestInsertion,
  insertionCandidates,
  isValidOrder,
  optimizeOrder,
  routeMinutes,
  scheduleBackward,
  validOrders,
} from '../index.ts';
import type { Stop } from '../index.ts';

const provider = new HaversineProvider();
const route = { dwellMinutes: 1 };

// Bruno: Kobrasol (São José) → UFSC, já leva Helena (Estreito → Trindade).
const helenaPickup: Stop = { id: 'h:p', passengerId: 'helena', kind: 'pickup', location: { lat: -27.5928, lng: -48.586 } };
const helenaDropoff: Stop = { id: 'h:d', passengerId: 'helena', kind: 'dropoff', location: { lat: -27.5885, lng: -48.522 } };
const brunoStops = [helenaPickup, helenaDropoff];

// Nova passageira: Capoeiras → UFSC.
const larissaPickup: Stop = { id: 'l:p', passengerId: 'larissa', kind: 'pickup', location: PLACES.capoeiras };
const larissaDropoff: Stop = { id: 'l:d', passengerId: 'larissa', kind: 'dropoff', location: { lat: -27.6, lng: -48.521 } };

test('inserção de menor custo coloca o par na posição geograficamente correta', () => {
  const best = cheapestInsertion(PLACES.kobrasol, PLACES.ufsc, brunoStops, larissaPickup, larissaDropoff, provider, route);
  assert.ok(best);
  // Capoeiras fica entre Kobrasol e o Estreito; o destino dela é quase o destino final.
  assert.deepEqual(
    best.stops.map((s) => s.id),
    ['l:p', 'h:p', 'h:d', 'l:d'],
  );
  assert.equal(best.pickupIndex, 0);
  assert.equal(best.dropoffIndex, 3);
  // Custo = diferença exata entre as rotas.
  const before = routeMinutes(PLACES.kobrasol, brunoStops, PLACES.ufsc, provider, route);
  const after = routeMinutes(PLACES.kobrasol, best.stops, PLACES.ufsc, provider, route);
  assert.ok(Math.abs(best.addedMinutes - (after - before)) < 1e-9);
  assert.ok(best.addedMinutes >= 2, 'inclui ao menos o tempo das duas paradas');
});

test('a inserção escolhida é o mínimo entre todas as inserções possíveis', () => {
  const all = insertionCandidates(PLACES.kobrasol, PLACES.ufsc, brunoStops, larissaPickup, larissaDropoff, provider, route);
  // n = 2 paradas → (n+1)(n+2)/2 = 6 posições possíveis.
  assert.equal(all.length, 6);
  const min = Math.min(...all.map((c) => c.totalMinutes));
  assert.equal(all[0].totalMinutes, min);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].totalMinutes <= all[i].totalMinutes);
});

test('embarque sempre antes do desembarque em todas as inserções', () => {
  const all = insertionCandidates(PLACES.kobrasol, PLACES.ufsc, brunoStops, larissaPickup, larissaDropoff, provider, route);
  for (const c of all) {
    assert.ok(c.pickupIndex < c.dropoffIndex);
    assert.equal(c.stops[c.pickupIndex].id, 'l:p');
    assert.equal(c.stops[c.dropoffIndex].id, 'l:d');
    assert.ok(isValidOrder(c.stops), c.stops.map((s) => s.id).join(','));
  }
});

test('isValidOrder recusa desembarque antes do embarque, duplicado ou faltando', () => {
  assert.equal(isValidOrder([helenaPickup, helenaDropoff]), true);
  assert.equal(isValidOrder([helenaDropoff, helenaPickup]), false);
  assert.equal(isValidOrder([helenaPickup]), false);
  assert.equal(isValidOrder([helenaPickup, helenaPickup, helenaDropoff]), false);
  assert.equal(isValidOrder([]), true);
});

test('validOrders gera só ordens válidas e na quantidade certa', () => {
  const two = [...validOrders([helenaPickup, helenaDropoff, larissaPickup, larissaDropoff])];
  assert.equal(two.length, 6); // 4!/2²
  assert.ok(two.every(isValidOrder));

  const four: Stop[] = [];
  for (const id of ['a', 'b', 'c', 'd']) {
    four.push({ id: `${id}:p`, passengerId: id, kind: 'pickup', location: PLACES.centro });
    four.push({ id: `${id}:d`, passengerId: id, kind: 'dropoff', location: PLACES.ufsc });
  }
  const orders = [...validOrders(four)];
  assert.equal(orders.length, 2520); // 8!/2⁴
  assert.ok(orders.every(isValidOrder));
});

test('reotimização exaustiva conserta uma ordem ruim e nunca piora', () => {
  // Ordem válida, porém ruim: Larissa embarca em Capoeiras depois de o carro já ter passado pela Trindade.
  const valid = [helenaPickup, helenaDropoff, larissaPickup, larissaDropoff];
  const before = routeMinutes(PLACES.kobrasol, valid, PLACES.ufsc, provider, route);
  const opt = optimizeOrder(PLACES.kobrasol, PLACES.ufsc, valid, provider, route);
  assert.ok(opt);
  assert.ok(isValidOrder(opt.stops));
  assert.ok(opt.totalMinutes < before);
  assert.deepEqual(
    opt.stops.map((s) => s.id),
    ['l:p', 'h:p', 'h:d', 'l:d'],
  );
});

test('reotimização respeita o filtro accept e o limite de 4 passageiros', () => {
  const stops = [larissaPickup, helenaPickup, helenaDropoff, larissaDropoff];
  // Exige Helena desembarcando por último: a melhor ordem permitida muda.
  const opt = optimizeOrder(PLACES.kobrasol, PLACES.ufsc, stops, provider, {
    ...route,
    accept: (s) => s[s.length - 1].passengerId === 'helena',
  });
  assert.ok(opt);
  assert.equal(opt.stops[opt.stops.length - 1].id, 'h:d');

  const five: Stop[] = [];
  for (const id of ['a', 'b', 'c', 'd', 'e']) {
    five.push({ id: `${id}:p`, passengerId: id, kind: 'pickup', location: PLACES.centro });
    five.push({ id: `${id}:d`, passengerId: id, kind: 'dropoff', location: PLACES.ufsc });
  }
  assert.throws(() => optimizeOrder(PLACES.centro, PLACES.ufsc, five, provider), RangeError);
});

test('agenda com chegada fixa: o motorista sai mais cedo para absorver as paradas', () => {
  const arrival = 7 * 60 + 50;
  const s = scheduleBackward(PLACES.kobrasol, brunoStops, PLACES.ufsc, arrival, provider, route);
  const total = routeMinutes(PLACES.kobrasol, brunoStops, PLACES.ufsc, provider, route);
  assert.ok(Math.abs(s.departure - (arrival - total)) < 1e-9);
  assert.equal(s.stopTimes.length, 2);
  assert.ok(s.departure < s.stopTimes[0] && s.stopTimes[0] < s.stopTimes[1] && s.stopTimes[1] < arrival);
});
