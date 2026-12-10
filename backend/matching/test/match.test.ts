import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXTURE_DRIVERS,
  FIXTURE_REQUESTS,
  HaversineProvider,
  PLACES,
  compareMatches,
  distanceToPolylineMeters,
  evaluateDriver,
  explainMatches,
  findMatches,
  isValidOrder,
  parseClock,
} from '../index.ts';
import type { Driver, Match, PassengerRequest } from '../index.ts';

const provider = new HaversineProvider();
const driver = (id: string): Driver => {
  const d = FIXTURE_DRIVERS.find((x) => x.id === id);
  assert.ok(d, id);
  return structuredClone(d);
};
const request = (id: string): PassengerRequest => {
  const r = FIXTURE_REQUESTS.find((x) => x.id === id);
  assert.ok(r, id);
  return structuredClone(r);
};
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;

test('Costeira → Centro casa com Ana (Campeche → Centro) dentro de todas as regras', () => {
  const r = request('req-juliana');
  const ev = evaluateDriver(r, driver('drv-ana'), provider);
  assert.ok(ev.ok, JSON.stringify(ev));
  const m = ev.match;
  assert.ok(m.detourMinutes <= 8);
  assert.ok(m.walkMeters <= 800);
  assert.ok(isValidOrder(m.stops));
  assert.ok(parseClock(m.driverDeparture) < parseClock(m.pickup.time));
  assert.ok(parseClock(m.pickup.time) < parseClock(m.dropoff.time));
  assert.ok(parseClock(m.dropoff.time) >= parseClock(r.arrivalWindow.earliest));
  assert.ok(parseClock(m.dropoff.time) <= parseClock(r.arrivalWindow.latest));
  assert.equal(m.driverArrival, '08:00');
  assert.equal(m.occupants, 2);
  assert.equal(m.seatsLeft, 2);
  assert.deepEqual(m.commonDays, [...WEEK]);
  assert.ok(m.monthlyPrice > 0 && m.monthlyPrice === m.priceBreakdown.total);
  // Rateio: 1 passageiro + motorista = 2 ocupantes; taxa à parte da cota.
  assert.equal(m.priceBreakdown.passengers, 1);
  assert.equal(m.priceBreakdown.occupants, 2);
  assert.ok(Math.abs(m.priceBreakdown.costShare - (0.775 * m.priceBreakdown.sharedKm * 22) / 2) < 0.5); // sharedKm exibido com 1 casa
  assert.equal(m.monthlyPrice, Math.round((m.priceBreakdown.costShare + m.priceBreakdown.platformFee) * 100) / 100);
  assert.ok(m.sharedKm > 5 && m.sharedKm < 10);
});

test('desvio acima de 8 min é rejeitado (Coqueiros → UFSC no carro do Bruno)', () => {
  const ev = evaluateDriver(request('req-pedro'), driver('drv-bruno'), provider);
  assert.equal(ev.ok, false);
  assert.equal(!ev.ok && ev.reason, 'detour_too_long');
  // Prova de que foi o limite: afrouxando para 30 min, o mesmo par casa.
  const loose = evaluateDriver(request('req-pedro'), driver('drv-bruno'), provider, { maxDriverDetourMinutes: 30 });
  assert.ok(loose.ok);
  assert.ok(loose.ok && loose.match.detourMinutes > 8);
});

test('o desvio é total: soma o que os passageiros atuais já custam', () => {
  const ev = evaluateDriver(request('req-larissa'), driver('drv-bruno'), provider);
  assert.ok(ev.ok);
  const m = ev.ok ? ev.match : (null as never);
  assert.ok(m.detourMinutes > m.addedMinutes, 'Helena já custava desvio');
  assert.ok(m.detourMinutes <= 8);
});

test('tempo extra de passageiro que já está no grupo: ≤ 5 min e configurável', () => {
  const ev = evaluateDriver(request('req-larissa'), driver('drv-bruno'), provider);
  assert.ok(ev.ok);
  const helena = ev.ok ? ev.match.passengerImpacts.find((i) => i.passengerId === 'pax-helena') : undefined;
  assert.ok(helena && helena.extraMinutes > 0 && helena.extraMinutes <= 5);
  const strict = evaluateDriver(request('req-larissa'), driver('drv-bruno'), provider, { maxPassengerExtraMinutes: 0.5 });
  assert.equal(!strict.ok && strict.reason, 'passenger_delay');
});

test('carro cheio é rejeitado', () => {
  const r: PassengerRequest = {
    id: 'req-x',
    passengerId: 'pax-x',
    origin: PLACES.estreito,
    destination: PLACES.centro,
    days: [...WEEK],
    arrivalWindow: { earliest: '07:30', latest: '08:10' },
  };
  const full = driver('drv-eduardo');
  assert.equal(full.seats, 2);
  const ev = evaluateDriver(r, full, provider);
  assert.equal(!ev.ok && ev.reason, 'car_full');
  // Com um banco a mais, o mesmo pedido entra.
  const roomy = { ...full, seats: 3 };
  const ok = evaluateDriver(r, roomy, provider);
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.equal(ok.ok && ok.match.seatsLeft, 0);
  assert.equal(ok.ok && ok.match.occupants, 4);
});

test('passageiro que já está no grupo não casa de novo', () => {
  const r: PassengerRequest = { ...request('req-larissa'), passengerId: 'pax-helena' };
  const ev = evaluateDriver(r, driver('drv-bruno'), provider);
  assert.equal(!ev.ok && ev.reason, 'already_in_group');
});

test('dias sem interseção são rejeitados', () => {
  const r = request('req-rodrigo'); // só sábado e domingo
  const ev = evaluateDriver(r, driver('drv-bruno'), provider);
  assert.equal(!ev.ok && ev.reason, 'no_common_days');
  assert.deepEqual(findMatches(r, FIXTURE_DRIVERS, provider), []);
  // Um dia em comum já basta (mínimo padrão = 1).
  const oneDay = evaluateDriver({ ...r, days: ['sat', 'fri'] }, driver('drv-bruno'), provider);
  assert.ok(oneDay.ok);
  assert.deepEqual(oneDay.ok && oneDay.match.commonDays, ['fri']);
  assert.equal(oneDay.ok && oneDay.match.priceBreakdown.ridesPerMonth, 4);
});

test('janela de horário incompatível é rejeitada', () => {
  const r = { ...request('req-juliana'), arrivalWindow: { earliest: '06:00', latest: '06:30' } };
  const ev = evaluateDriver(r, driver('drv-ana'), provider);
  assert.equal(!ev.ok && ev.reason, 'time_window');
});

test('fora do corredor de 2 km é rejeitado (pré-filtro)', () => {
  const ev = evaluateDriver(request('req-camila'), driver('drv-ana'), provider); // Lagoa não fica na rota Campeche–Centro
  assert.equal(!ev.ok && ev.reason, 'out_of_corridor');
});

test('ponto de embarque na rota (caminhada ≤ 400 m) quando poupa desvio ao motorista', () => {
  // ~250 m a leste da linha Campeche → Centro, na altura da Costeira.
  const nearRoute = { lat: -27.6362, lng: -48.5159 };
  const ana = driver('drv-ana');
  const off = distanceToPolylineMeters(nearRoute, [ana.origin, ana.destination]);
  assert.ok(off > 200 && off < 320, `${off}`);
  const r: PassengerRequest = {
    id: 'req-walk',
    passengerId: 'pax-walk',
    origin: nearRoute,
    destination: { lat: -27.5975, lng: -48.5485 },
    days: [...WEEK],
    arrivalWindow: { earliest: '07:30', latest: '08:05' },
  };
  // Ir até a porta custaria ~2 min de ida e volta pelas ruas locais: o app sugere caminhar.
  const ev = evaluateDriver(r, ana, provider);
  assert.ok(ev.ok, JSON.stringify(ev));
  const m = ev.ok ? ev.match : (null as never);
  assert.equal(m.pickup.mode, 'route_point');
  assert.ok(m.pickup.walkMeters > 200 && m.pickup.walkMeters <= 400, `${m.pickup.walkMeters}`);
  assert.ok(distanceToPolylineMeters(m.pickup.location, [ana.origin, ana.destination]) < 1);

  // Se o produto tolerar mais desvio para poupar caminhada, vai até a porta.
  const door = evaluateDriver(r, ana, provider, { doorPreferenceMinutes: 5 });
  assert.equal(door.ok && door.match.pickup.mode, 'door');
  assert.equal(door.ok && door.match.pickup.walkMeters, 0);
  assert.ok(door.ok && door.match.detourMinutes > m.detourMinutes);
});

test('longe da rota (> 400 m a pé): só a porta, e só se o desvio couber', () => {
  const ana = driver('drv-ana');
  const r: PassengerRequest = {
    id: 'req-far',
    passengerId: 'pax-far',
    origin: { lat: -27.6345, lng: -48.5135 }, // ~600 m da linha
    destination: { lat: -27.5975, lng: -48.5485 },
    days: [...WEEK],
    arrivalWindow: { earliest: '07:30', latest: '08:05' },
  };
  assert.ok(distanceToPolylineMeters(r.origin, [ana.origin, ana.destination]) > 500);
  const ev = evaluateDriver(r, ana, provider);
  assert.ok(ev.ok, JSON.stringify(ev));
  assert.equal(ev.ok && ev.match.pickup.mode, 'door');
  const tight = evaluateDriver(r, ana, provider, { maxDriverDetourMinutes: 5 });
  assert.equal(!tight.ok && tight.reason, 'detour_too_long');
});

test('doorPreferenceMinutes = 0 escolhe sempre o menor desvio', () => {
  const r: PassengerRequest = {
    id: 'req-walk',
    passengerId: 'pax-walk',
    origin: { lat: -27.6362, lng: -48.5159 },
    destination: { lat: -27.5975, lng: -48.5485 },
    days: [...WEEK],
    arrivalWindow: { earliest: '07:30', latest: '08:05' },
  };
  const ev = evaluateDriver(r, driver('drv-ana'), provider, { doorPreferenceMinutes: 0 });
  assert.equal(ev.ok && ev.match.pickup.mode, 'route_point');
});

test('ranking: menor desvio primeiro, mesmo contra avaliação melhor', () => {
  const ana = driver('drv-ana');
  // Clone da Ana que já leva alguém (Campeche → Centro): desvio total maior.
  const busy: Driver = {
    ...ana,
    id: 'drv-ana-2',
    name: 'Ana Clone',
    rating: 5.0,
    stops: [
      { id: 'z:p', passengerId: 'pax-z', kind: 'pickup', location: { lat: -27.662, lng: -48.4995 } },
      { id: 'z:d', passengerId: 'pax-z', kind: 'dropoff', location: { lat: -27.6005, lng: -48.5465 } },
    ],
  };
  const ms = findMatches(request('req-juliana'), [busy, ana], provider);
  assert.deepEqual(
    ms.map((m) => m.driverId),
    ['drv-ana', 'drv-ana-2'],
  );
  assert.ok(Math.round(ms[0].detourMinutes) < Math.round(ms[1].detourMinutes));
  assert.equal(ms[1].occupants, 3);
  assert.ok(ms[1].monthlyPrice < ms[0].monthlyPrice, 'mais ocupantes, preço menor');
});

test('ranking: empate de desvio e caminhada → melhor avaliação primeiro', () => {
  const base = driver('drv-ana');
  const twins: Driver[] = [
    { ...base, id: 'drv-a', name: 'Gêmeo A', rating: 4.2 },
    { ...base, id: 'drv-b', name: 'Gêmeo B', rating: 4.9 },
  ];
  const ms = findMatches(request('req-juliana'), twins, provider);
  assert.deepEqual(
    ms.map((m) => m.driverId),
    ['drv-b', 'drv-a'],
  );
});

test('ranking: caminhada desempata antes do horário e da avaliação', () => {
  const r = request('req-juliana');
  const [m] = findMatches(r, [driver('drv-ana')], provider);
  const a: Match = { ...m, driverId: 'a', walkMeters: 300, driverRating: 5 };
  const b: Match = { ...m, driverId: 'b', walkMeters: 0, driverRating: 4 };
  const c: Match = { ...m, driverId: 'c', walkMeters: 0, driverRating: 4, detourMinutes: m.detourMinutes + 3 };
  const sorted = [a, c, b].sort((x, y) => compareMatches(x, y, r)).map((x) => x.driverId);
  assert.deepEqual(sorted, ['b', 'a', 'c']);
});

test('limit corta a lista', () => {
  const base = driver('drv-ana');
  const many = [4.1, 4.5, 4.9].map((rating, i): Driver => ({ ...base, id: `drv-${i}`, rating }));
  const ms = findMatches(request('req-juliana'), many, provider, { limit: 1 });
  assert.equal(ms.length, 1);
  assert.equal(ms[0].driverId, 'drv-2');
});

test('fixtures: dados coerentes e a maioria dos passageiros encontra um Click', () => {
  assert.equal(FIXTURE_DRIVERS.length, 6);
  assert.equal(FIXTURE_REQUESTS.length, 10);
  for (const d of FIXTURE_DRIVERS) {
    assert.ok(isValidOrder(d.stops), d.id);
    assert.ok(new Set(d.stops.map((s) => s.passengerId)).size <= d.seats, d.id);
  }
  let withMatch = 0;
  for (const r of FIXTURE_REQUESTS) {
    const { matches, rejected } = explainMatches(r, FIXTURE_DRIVERS, provider);
    assert.equal(matches.length + rejected.length, FIXTURE_DRIVERS.length);
    for (const m of matches) {
      assert.ok(m.detourMinutes <= 8, `${r.id}/${m.driverId}`);
      assert.ok(m.pickup.walkMeters <= 400 && m.dropoff.walkMeters <= 400);
      assert.ok(m.passengerImpacts.every((i) => i.extraMinutes <= 5));
      assert.ok(isValidOrder(m.stops));
    }
    if (matches.length > 0) withMatch++;
  }
  assert.ok(withMatch >= 7, `só ${withMatch} de 10 passageiros com match`);
});
