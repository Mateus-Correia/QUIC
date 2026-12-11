// Mensagens de validação do ride-publish chegando ao cliente de forma utilizável:
// 400 + { error: { code, message, fields: [{ field, message }] } }, message = 1º campo,
// nomes de campo iguais aos que a tela /publish usa (origin, destination, stops.N,
// days, vehicle.plate…), e nada gravado quando a entrada é inválida.
// Também pelo código do app (lib/driver-api.ts): RideError com `fields`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';

import {
  admin,
  apiDownReason,
  callFn,
  cleanupTempUsers,
  importApp,
  must,
  P,
  publish,
  rideInput,
  setAppSupabase,
  tempUser,
  userClient,
  type Session,
} from './helpers.ts';

const down = await apiDownReason();
if (down) console.log(`# testes de validação do ride-publish pulados: ${down}`);

const okVehicle = { make: 'Fiat', model: 'Uno', color: 'Branco', plate: 'QAZ4F56', kmPerLiter: null };

/** [descrição, sobrescrita da carona válida, campo esperado, trecho da mensagem] */
const CASES: [string, Record<string, unknown>, string, RegExp][] = [
  ['partida ausente', { origin: undefined }, 'origin', /Escolha o local/],
  ['partida sem coordenada numérica', { origin: { lat: '-27.6', lng: -48.6, label: 'X' } }, 'origin', /Escolha o local/],
  ['destino fora da Grande Florianópolis (São Paulo)', { destination: { lat: -23.55, lng: -46.63, label: 'SP' } }, 'destination', /fora da Grande Florian/],
  ['destino a menos de 500 m da partida', { destination: { lat: P.palhocaA.lat + 0.002, lng: P.palhocaA.lng, label: 'Perto' } }, 'destination', /muito perto/],
  ['partida sem nome', { origin: { lat: P.palhocaA.lat, lng: P.palhocaA.lng, label: '   ' } }, 'origin', /nome ao local/],
  ['4 paradas no caminho', { stops: [P.palhocaA, P.palhocaA, P.palhocaA, P.palhocaA].map((p) => ({ ...p })) }, 'stops', /No máximo 3 paradas/],
  ['parada fora da área', { stops: [{ lat: -30, lng: -51, label: 'POA' }] }, 'stops.0', /fora da Grande Florian/],
  ['paradas não é lista', { stops: 'escola' }, 'stops', /Paradas inválidas/],
  ['nenhum dia', { days: [] }, 'days', /pelo menos um dia/],
  ['dia em português', { days: ['seg'] }, 'days', /Dia da semana inválido/],
  ['chegada 25:00', { arrival: '25:00' }, 'arrival', /HH:MM/],
  ['chegada sem zero à esquerda (8:00)', { arrival: '8:00' }, 'arrival', /HH:MM/],
  ['0 vagas', { seats: 0, maxStops: 1 }, 'seats', /Vagas: de 1 a 4/],
  ['5 vagas', { seats: 5, maxStops: 1 }, 'seats', /Vagas: de 1 a 4/],
  ['vagas fracionadas', { seats: 2.5, maxStops: 1 }, 'seats', /Vagas/],
  ['limite de paradas maior que as vagas', { seats: 2, maxStops: 3 }, 'maxStops', /até o número de vagas/],
  ['limite de paradas zero', { maxStops: 0 }, 'maxStops', /de 1 até/],
  ['desvio de 1 min', { maxDetourMinutes: 1 }, 'maxDetourMinutes', /de 2 a 15 min/],
  ['desvio de 16 min', { maxDetourMinutes: 16 }, 'maxDetourMinutes', /de 2 a 15 min/],
  ['sem veículo', { vehicle: undefined }, 'vehicle', /Informe o veículo/],
  ['placa inválida', { vehicle: { ...okVehicle, plate: 'AB-123' } }, 'vehicle.plate', /Placa inválida/],
  ['marca vazia', { vehicle: { ...okVehicle, make: ' ' } }, 'vehicle.make', /Informe a marca/],
  ['consumo de 2 km/l', { vehicle: { ...okVehicle, kmPerLiter: 2 } }, 'vehicle.kmPerLiter', /Consumo: de 3 a 50/],
  ['consumo como texto', { vehicle: { ...okVehicle, kmPerLiter: '12' } }, 'vehicle.kmPerLiter', /Consumo/],
];

describe('Validação do ride-publish (API local)', { skip: down ?? false, timeout: 240_000 }, () => {
  let u: Session;
  before(async () => {
    u = await tempUser('Val Motorista');
  });
  after(async () => {
    await setAppSupabase(null);
    await cleanupTempUsers();
  });

  for (const [name, over, field, msg] of CASES) {
    test(`${name} → 400 invalid_input no campo "${field}"`, async () => {
      const r = await publish(u.token, rideInput({ vehicle: okVehicle, ...over }));
      assert.equal(r.status, 400, JSON.stringify(r.body));
      const e = r.body.error;
      assert.equal(e.code, 'invalid_input');
      assert.ok(Array.isArray(e.fields) && e.fields.length >= 1);
      const f = e.fields.find((x: any) => x.field === field);
      assert.ok(f, `campo ${field} ausente em ${JSON.stringify(e.fields)}`);
      assert.match(f.message, msg);
      assert.equal(e.message, e.fields[0].message, 'message = mensagem do primeiro campo');
      for (const x of e.fields) assert.ok(typeof x.message === 'string' && x.message.length > 3);
    });
  }

  test('vários erros de uma vez: todos os campos voltam, na ordem do formulário', async () => {
    const r = await callFn('ride-publish', u.token, { ride: {} });
    assert.equal(r.status, 400);
    assert.deepEqual(
      r.body.error.fields.map((f: any) => f.field),
      ['origin', 'destination', 'days', 'arrival', 'seats', 'maxStops', 'maxDetourMinutes', 'vehicle'],
    );
  });

  test('corpo que não é JSON → 400 com mensagem', async () => {
    const r = await callFn('ride-publish', u.token, undefined, '{carona');
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'invalid_input');
    assert.match(r.body.error.message, /JSON/);
  });

  test('ação desconhecida → 400 com mensagem', async () => {
    const r = await callFn('ride-publish', u.token, { action: 'delete' });
    assert.equal(r.status, 400);
    assert.match(r.body.error.message, /Ação desconhecida/);
  });

  test('entrada inválida não grava nada (nem carro, nem rotina, nem grupo, nem muda o papel)', async () => {
    const a = admin();
    for (const t of ['vehicles', 'groups']) {
      const col = t === 'vehicles' ? 'owner_id' : 'driver_id';
      const { data } = must(await a.from(t).select('id').eq(col, u.userId));
      assert.deepEqual(data, [], t);
    }
    const { data: r } = must(await a.from('routines').select('id').eq('user_id', u.userId));
    assert.deepEqual(r, []);
    const { data: p } = must(await a.from('profiles').select('role').eq('id', u.userId).single());
    assert.equal(p.role, 'passenger');
  });

  test('corrigido (BUG-4): o código de erro de validação é o documentado no contrato (docs/backend/api.md)', async () => {
    const r = await publish(u.token, rideInput({ vehicle: okVehicle, seats: 9 }));
    assert.equal(r.body.error.code, 'invalid_input');
    const doc = readFileSync(new URL('../../docs/backend/api.md', import.meta.url), 'utf8');
    assert.match(doc, /`invalid_input`/, 'api.md deveria documentar invalid_input');
    assert.doesNotMatch(doc, /validation_failed/, 'api.md ainda cita validation_failed');
  });

  test('parada sem nome é aceita e ganha o nome padrão "Parada 1"', async () => {
    const stop = { lat: (P.palhocaA.lat + P.palhocaB.lat) / 2, lng: (P.palhocaA.lng + P.palhocaB.lng) / 2 };
    const r = await publish(u.token, rideInput({ vehicle: okVehicle, stops: [stop] }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.ride.stops[0].label, 'Parada 1');
  });

  test('pelo app: publishRide com placa inválida vira RideError com fields que a tela mapeia', async () => {
    const driverApi = await importApp('lib/driver-api.ts');
    await setAppSupabase(userClient(u.token));
    const draft = {
      origin: P.palhocaA,
      destination: P.palhocaB,
      stops: [{ lat: -30, lng: -51, label: 'Longe' }],
      days: ['seg', 'qua'],
      arrival: '07:30',
      seats: 2,
      maxStops: 2,
      maxDetourMinutes: 8,
      vehicle: { make: 'Fiat', model: 'Uno', color: 'Branco', plate: '12345', kmPerLiter: null },
    };
    await assert.rejects(driverApi.publishRide(draft), (e: any) => {
      assert.ok(e instanceof driverApi.RideError);
      assert.equal(e.code, 'invalid_input');
      const map = Object.fromEntries(e.fields.map((f: any) => [f.field, f.message]));
      assert.match(map['stops.0'], /fora da Grande Florian/);
      assert.match(map['vehicle.plate'], /Placa inválida/);
      assert.equal(e.message, e.fields[0].message);
      assert.equal(driverApi.rideErrorMessage(e, () => 'genérica'), e.message);
      return true;
    });
  });

  test('pelo app: placa com hífen e minúsculas é normalizada antes de enviar e publica', async () => {
    const driverApi = await importApp('lib/driver-api.ts');
    await setAppSupabase(userClient(u.token));
    const ride = await driverApi.publishRide({
      origin: P.palhocaA,
      destination: P.palhocaB,
      stops: [],
      days: ['sex', 'seg'],
      arrival: '07:30',
      seats: 2,
      maxStops: 1,
      maxDetourMinutes: 5,
      vehicle: { make: 'Fiat', model: 'Uno', color: 'Branco', plate: 'qaz-4f56', kmPerLiter: 11.25 },
    });
    assert.equal(ride.vehicle.plate, 'QAZ4F56');
    assert.deepEqual(ride.days, ['seg', 'sex']);
    assert.equal(ride.arrival, '07:30');
    assert.equal(ride.maxStops, 1);
    assert.equal(ride.maxDetourMinutes, 5);
    assert.equal(ride.vehicle.kmPerLiter, 11.3, 'consumo arredondado a 0,1');
  });
});
