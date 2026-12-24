import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CachedProvider,
  FLORIPA_TRAVEL,
  HaversineProvider,
  PLACES,
  distanceToPolylineMeters,
  formatClock,
  haversineMeters,
  nearestPointOnPolyline,
  parseClock,
} from '../index.ts';

test('haversine Centro → UFSC ≈ 3,1 km em linha reta', () => {
  const m = haversineMeters(PLACES.centro, PLACES.ufsc);
  assert.ok(m > 2900 && m < 3200, `${m}`);
  assert.equal(haversineMeters(PLACES.centro, PLACES.centro), 0);
});

test('HaversineProvider: km × 1,3 de sinuosidade, 30 km/h por padrão', () => {
  const p = new HaversineProvider();
  const straightKm = haversineMeters(PLACES.campeche, PLACES.centro) / 1000;
  assert.ok(Math.abs(p.km(PLACES.campeche, PLACES.centro) - straightKm * 1.3) < 1e-9);
  assert.ok(Math.abs(p.minutes(PLACES.campeche, PLACES.centro) - ((straightKm * 1.3) / 30) * 60) < 1e-9);
  const fast = new HaversineProvider({ speedKmh: 60 });
  assert.ok(Math.abs(fast.minutes(PLACES.campeche, PLACES.centro) * 2 - p.minutes(PLACES.campeche, PLACES.centro)) < 1e-9);
  assert.throws(() => new HaversineProvider({ sinuosity: 0.9 }), RangeError);
});

test('FLORIPA_TRAVEL: Trindade (UFSC) → Sapiens Parque fica perto do Google Maps (24,7–25,1 km; 20–35 min)', () => {
  const p = new HaversineProvider(FLORIPA_TRAVEL);
  const ufsc = { lat: -27.6005, lng: -48.5195 };
  const sapiens = { lat: -27.4405, lng: -48.5005 };
  const km = p.km(ufsc, sapiens);
  const min = p.minutes(ufsc, sapiens);
  assert.ok(km > 23 && km < 27, `${km} km`);
  assert.ok(min >= 20 && min <= 36, `${min} min`);
  // trecho curto num bairro: alguns minutos, não segundos
  const near = { lat: -27.5905, lng: -48.5195 };
  assert.ok(p.minutes(ufsc, near) > 1.5 && p.minutes(ufsc, near) < 8);
  // parada fixa, quando configurada, soma por trecho
  assert.ok(Math.abs(new HaversineProvider({ ...FLORIPA_TRAVEL, stopMinutes: 1 }).minutes(ufsc, sapiens) - min - 1) < 1e-9);
  // mesmo ponto não cobra a parada
  assert.equal(new HaversineProvider({ stopMinutes: 1 }).minutes(ufsc, ufsc), 0);
  assert.throws(() => new HaversineProvider({ stopMinutes: -1 }), RangeError);
});

test('CachedProvider memoiza sem mudar o resultado', () => {
  let calls = 0;
  const inner = { minutes: (a: { lat: number }, b: { lat: number }) => (calls++, Math.abs(a.lat - b.lat) * 100) };
  const c = new CachedProvider(inner);
  const v1 = c.minutes(PLACES.centro, PLACES.ufsc);
  const v2 = c.minutes(PLACES.centro, PLACES.ufsc);
  assert.equal(v1, v2);
  assert.equal(calls, 1);
  assert.ok(c.km(PLACES.centro, PLACES.ufsc) > 0); // sem km(): estima pelos minutos
});

test('ponto mais próximo na polilinha', () => {
  const line = [PLACES.campeche, PLACES.centro];
  const n = nearestPointOnPolyline(PLACES.campeche, line);
  assert.ok(n.meters < 1);
  assert.equal(n.t, 0);
  // Lagoa está bem longe da linha Campeche–Centro.
  assert.ok(distanceToPolylineMeters(PLACES.lagoa, line) > 3000);
});

test('relógio HH:MM', () => {
  assert.equal(parseClock('07:45'), 465);
  assert.equal(formatClock(465.4), '07:45');
  assert.equal(formatClock(-10), '23:50');
  assert.throws(() => parseClock('7h45'), RangeError);
  assert.throws(() => parseClock('24:00'), RangeError);
});
