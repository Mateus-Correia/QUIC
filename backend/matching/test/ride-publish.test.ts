// Lógica da Edge Function ride-publish (backend/supabase/functions/ride-publish/core.ts):
// validação do que o motorista envia e montagem da rota base. Sem banco e sem Deno.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRoutePath,
  lineEwkt,
  mapDbError,
  normalizePlate,
  parseAction,
  publishParams,
  validateRideInput,
  type RideInput,
} from '../../supabase/functions/ride-publish/core.ts';
import { haversineMeters } from '../geo.ts';
import { HaversineProvider } from '../travel.ts';

const provider = new HaversineProvider();

const valid = () => ({
  origin: { lat: -27.6020, lng: -48.5262, label: 'Carvoeira' },
  destination: { lat: -27.4380, lng: -48.4890, label: 'Sapiens Parque' },
  stops: [{ lat: -27.5890, lng: -48.5185, label: 'Trindade' }],
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  arrival: '08:00',
  seats: 3,
  maxStops: 2,
  maxDetourMinutes: 8,
  vehicle: { make: 'Chevrolet', model: 'Onix', color: 'Prata', plate: 'qjt-4e21', kmPerLiter: 12.5 },
});

const fields = (raw: unknown) => {
  const v = validateRideInput(raw);
  return v.ok ? [] : v.errors.map((e) => e.field);
};

test('entrada válida: normaliza placa, ordena dias e arredonda', () => {
  const v = validateRideInput({ ...valid(), days: ['fri', 'mon', 'mon'], maxDetourMinutes: 7.44 });
  assert.ok(v.ok, JSON.stringify(v));
  const r = (v as { value: RideInput }).value;
  assert.equal(r.vehicle.plate, 'QJT4E21');
  assert.deepEqual(r.days, ['mon', 'fri']);
  assert.equal(r.maxDetourMinutes, 7.4);
  assert.equal(r.stops.length, 1);
});

test('aceita o corpo embrulhado em { ride } e sem paradas', () => {
  const v = validateRideInput({ ride: { ...valid(), stops: undefined } });
  assert.ok(v.ok);
  assert.deepEqual(v.ok && v.value.stops, []);
});

test('coordenadas fora da Grande Florianópolis são recusadas', () => {
  assert.deepEqual(fields({ ...valid(), origin: { lat: -23.55, lng: -46.63, label: 'São Paulo' } }), ['origin']);
  assert.deepEqual(fields({ ...valid(), stops: [{ lat: 0, lng: 0, label: 'x' }] }), ['stops.0']);
  assert.deepEqual(fields({ ...valid(), destination: { lat: 'a', lng: 1, label: 'x' } }), ['destination']);
});

test('no máximo 3 paradas; parada sem nome recebe "Parada N"', () => {
  const s = { lat: -27.59, lng: -48.52 };
  assert.deepEqual(fields({ ...valid(), stops: [s, s, s, s] }), ['stops']);
  const v = validateRideInput({ ...valid(), stops: [s, s, s] });
  assert.ok(v.ok);
  assert.deepEqual(v.ok && v.value.stops.map((x) => x.label), ['Parada 1', 'Parada 2', 'Parada 3']);
});

test('partida e destino precisam ser lugares diferentes', () => {
  const o = valid().origin;
  assert.deepEqual(fields({ ...valid(), destination: { ...o, label: 'Mesmo lugar' } }), ['destination']);
});

test('vagas 1–4 e limite de paradas de 1 até as vagas', () => {
  assert.ok(fields({ ...valid(), seats: 0 }).includes('seats'));
  assert.ok(fields({ ...valid(), seats: 5 }).includes('seats'));
  assert.ok(fields({ ...valid(), seats: 2.5 }).includes('seats'));
  assert.deepEqual(fields({ ...valid(), seats: 2, maxStops: 3 }), ['maxStops']);
  assert.deepEqual(fields({ ...valid(), maxStops: 0 }), ['maxStops']);
  assert.deepEqual(fields({ ...valid(), seats: 4, maxStops: 4 }), []);
});

test('desvio máximo de 2 a 15 min', () => {
  assert.deepEqual(fields({ ...valid(), maxDetourMinutes: 1 }), ['maxDetourMinutes']);
  assert.deepEqual(fields({ ...valid(), maxDetourMinutes: 16 }), ['maxDetourMinutes']);
  assert.deepEqual(fields({ ...valid(), maxDetourMinutes: '8' }), ['maxDetourMinutes']);
  assert.deepEqual(fields({ ...valid(), maxDetourMinutes: 2 }), []);
  assert.deepEqual(fields({ ...valid(), maxDetourMinutes: 15 }), []);
});

test('dias e horário de chegada', () => {
  assert.deepEqual(fields({ ...valid(), days: [] }), ['days']);
  assert.deepEqual(fields({ ...valid(), days: ['seg'] }), ['days']);
  assert.deepEqual(fields({ ...valid(), arrival: '8:00' }), ['arrival']);
  assert.deepEqual(fields({ ...valid(), arrival: '24:00' }), ['arrival']);
  assert.deepEqual(fields({ ...valid(), arrival: '07:45' }), []);
});

test('veículo: campos obrigatórios, placa Mercosul ou antiga, consumo opcional', () => {
  const veh = valid().vehicle;
  assert.deepEqual(fields({ ...valid(), vehicle: undefined }), ['vehicle']);
  assert.deepEqual(fields({ ...valid(), vehicle: { ...veh, make: '  ' } }), ['vehicle.make']);
  assert.deepEqual(fields({ ...valid(), vehicle: { ...veh, plate: 'AB12345' } }), ['vehicle.plate']);
  assert.deepEqual(fields({ ...valid(), vehicle: { ...veh, plate: 'ABC1234' } }), []); // antiga
  assert.deepEqual(fields({ ...valid(), vehicle: { ...veh, kmPerLiter: 0 } }), ['vehicle.kmPerLiter']);
  const v = validateRideInput({ ...valid(), vehicle: { ...veh, kmPerLiter: null } });
  assert.ok(v.ok);
  assert.equal(v.ok && v.value.vehicle.kmPerLiter, null);
});

test('normalizePlate tira hífen/espaço e põe em maiúsculas', () => {
  assert.equal(normalizePlate(' abc-1d23 '), 'ABC1D23');
});

test('parseAction: publicar por padrão, pausar/retomar, resto inválido', () => {
  assert.equal(parseAction({ ride: {} }), 'publish');
  assert.equal(parseAction({ action: 'pause' }), 'pause');
  assert.equal(parseAction({ action: 'resume' }), 'resume');
  assert.equal(parseAction({ action: 'delete' }), null);
});

test('rota base: passa pela parada, densificada, começa e termina nas pontas', () => {
  const r = valid();
  const pts = [r.origin, r.stops[0], r.destination];
  const { line, distanceM, durationS } = buildRoutePath(pts, provider, 400);
  assert.deepEqual(line[0], { lat: r.origin.lat, lng: r.origin.lng });
  assert.deepEqual(line.at(-1), { lat: r.destination.lat, lng: r.destination.lng });
  assert.ok(line.some((p) => p.lat === r.stops[0].lat && p.lng === r.stops[0].lng), 'passa pela parada');
  for (let i = 1; i < line.length; i++) assert.ok(haversineMeters(line[i - 1], line[i]) <= 401, 'passo ≤ 400 m');
  // Distância = soma das pernas × sinuosidade (1,3); duração a 30 km/h.
  const legs = haversineMeters(pts[0], pts[1]) + haversineMeters(pts[1], pts[2]);
  assert.ok(Math.abs(distanceM - legs * 1.3) < 2);
  assert.ok(Math.abs(durationS - (distanceM / 1000 / 30) * 3600) < 2);
});

test('rota sem parada intermediária e EWKT da linha', () => {
  const a = { lat: -27.6, lng: -48.52 };
  const b = { lat: -27.6, lng: -48.515 };
  const { line } = buildRoutePath([a, b], provider, 10_000);
  assert.deepEqual(line, [a, b]);
  assert.equal(lineEwkt(line), 'SRID=4326;LINESTRING(-48.52 -27.6, -48.515 -27.6)');
  assert.throws(() => buildRoutePath([a], provider));
});

test('publishParams monta os parâmetros da função SQL', () => {
  const v = validateRideInput(valid());
  assert.ok(v.ok);
  const p = publishParams('user-1', (v as { value: RideInput }).value, provider);
  assert.equal(p.p_driver, 'user-1');
  assert.equal(p.p_origin, 'SRID=4326;POINT(-48.5262 -27.602)');
  assert.match(p.p_path, /^SRID=4326;LINESTRING\(-48\.5262 -27\.602, /);
  assert.deepEqual(p.p_waypoints, [{ lat: -27.589, lng: -48.5185, label: 'Trindade' }]);
  assert.equal(p.p_seats, 3);
  assert.equal(p.p_max_stops, 2);
  assert.equal(p.p_vehicle.plate, 'QJT4E21');
  assert.ok(p.p_distance_m > 15_000 && p.p_duration_s > 0);
});

test('erros do banco viram respostas amigáveis', () => {
  assert.equal(mapDbError({ message: 'plate_taken' }).status, 409);
  assert.equal(mapDbError({ code: '23505', message: 'duplicate key value violates unique constraint "vehicles_plate_active_uq"' }).code, 'plate_taken');
  assert.equal(mapDbError({ message: 'has_members' }).code, 'has_members');
  assert.equal(mapDbError({ message: 'algo estranho' }).status, 500);
});
