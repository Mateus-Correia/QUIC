// Jornada do motorista, ponta a ponta no stack local: publicar (com e sem parada) →
// my_driver_ride → passageiro do corredor encontra → editar (grupo novo, antigo
// fechado) → pausar some da busca → retomar volta → limites (desvio, paradas) →
// carona com passageiros não é editada (has_members).
//
// Motorista e passageiros são usuários descartáveis (corredor Palhoça → São José,
// sem motoristas do seed), apagados no fim. O passageiro 1 (papel "both", carona
// Fiat Argo TST1A23) só pausa e retoma a carona dele, e é devolvido ao estado conhecido.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  addSeedMember,
  admin,
  apiDownReason,
  callFn,
  checkMatch,
  cleanupTempUsers,
  clock,
  importApp,
  lerp,
  loginPhone,
  metersBetween,
  must,
  P,
  PHONES,
  publish,
  restoreTestPassengers,
  rideInput,
  search,
  setAppSupabase,
  setPassengerRoutine,
  tempUser,
  userClient,
  type LatLng,
  type Session,
} from './helpers.ts';

const down = await apiDownReason();
if (down) console.log(`# testes da jornada do motorista pulados: ${down}`);

const A = P.palhocaA;
const B = P.palhocaB;

/** Ponto a `meters` da linha A→B, na perpendicular, na fração t do caminho. */
function offLine(t: number, meters: number): LatLng {
  const base = lerp(A, B, t);
  const kx = 111_320 * Math.cos((base.lat * Math.PI) / 180);
  const ky = 110_540;
  const dx = (B.lng - A.lng) * kx;
  const dy = (B.lat - A.lat) * ky;
  const len = Math.hypot(dx, dy);
  // normal à esquerda (-dy, dx), em graus
  return { lat: base.lat + ((dx / len) * meters) / ky, lng: base.lng + ((-dy / len) * meters) / kx };
}

const Q_ROUTINE = {
  origin: { ...lerp(A, B, 0.2), label: 'Casa da Q' },
  destination: { ...lerp(A, B, 0.85), label: 'Trabalho da Q' },
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  earliest: '07:45',
  latest: '08:00',
};

describe('Jornada do motorista (API local)', { skip: down ?? false, timeout: 300_000 }, () => {
  let d: Session; // motorista
  let q: Session; // passageira no corredor
  let driverApi: any;
  const plate = 'QAZ1B23';
  let firstGroup: string;
  let secondGroup: string;

  before(async () => {
    await restoreTestPassengers();
    driverApi = await importApp('lib/driver-api.ts');
    d = await tempUser('Duda Motorista');
    q = await tempUser('Quel Passageira');
    await setPassengerRoutine(q, Q_ROUTINE);
  });

  after(async () => {
    await setAppSupabase(null);
    await cleanupTempUsers();
    await restoreTestPassengers();
  });

  const qFinds = async (groupId: string) => (await search(q.token)).matches.find((m) => m.groupId === groupId);

  test('publicar sem parada: 200 com a carona como o app lê (my_driver_ride)', async () => {
    const r = await publish(d.token, rideInput({ vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate: 'qaz-1b23', kmPerLiter: 13 } }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const ride = r.body.ride;
    firstGroup = ride.group_id;
    assert.equal(ride.status, 'open');
    assert.equal(ride.seats, 3);
    assert.equal(ride.seats_filled, 0);
    assert.equal(ride.max_stops, 3);
    assert.equal(ride.max_detour_minutes, 8);
    assert.deepEqual(ride.days, ['mon', 'tue', 'wed', 'thu', 'fri']);
    assert.equal(ride.arrival_time, '08:00');
    assert.equal(ride.origin_label, A.label);
    assert.equal(ride.destination_label, B.label);
    assert.deepEqual(ride.stops, []);
    assert.equal(ride.vehicle.plate, plate, 'placa normalizada (sem hífen, maiúscula)');
    assert.equal(Number(ride.vehicle.kmPerLiter), 13);
    // rota base: começa na partida e termina no destino
    const line = ride.route_line as [number, number][];
    assert.ok(line.length >= 2);
    assert.ok(metersBetween({ lng: line[0][0], lat: line[0][1] }, A) < 1);
    assert.ok(metersBetween({ lng: line.at(-1)![0], lat: line.at(-1)![1] }, B) < 1);
    assert.ok(ride.distance_m > metersBetween(A, B), 'distância ≥ linha reta');
    // saída estimada = chegada − duração (sem passageiros)
    const dep = clock(ride.planned_departure);
    assert.ok(Math.abs(clock('08:00') - dep - ride.duration_s / 60) <= 1, `saída ${ride.planned_departure}, duração ${ride.duration_s}s`);
  });

  test('quem era só passageiro vira motorista', async () => {
    const { data } = must(await admin().from('profiles').select('role').eq('id', d.userId).single());
    assert.equal(data.role, 'driver');
  });

  test('loadMyRide e loadMyVehicle do app leem a carona e o carro publicados', async () => {
    await setAppSupabase(userClient(d.token));
    const ride = await driverApi.loadMyRide();
    assert.equal(ride.groupId, firstGroup);
    assert.equal(ride.status, 'open');
    assert.deepEqual(ride.days, ['seg', 'ter', 'qua', 'qui', 'sex']);
    assert.equal(ride.arrival, '08:00');
    assert.equal(ride.origin.label, A.label);
    assert.equal(ride.routeLine[0].lat, A.lat);
    const v = await driverApi.loadMyVehicle(d.userId);
    assert.deepEqual(v, { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 });
  });

  test('passageira no corredor encontra a carona com dados coerentes', async () => {
    const m = await qFinds(firstGroup);
    assert.ok(m, 'carona recém-publicada não apareceu na busca');
    checkMatch(m, Q_ROUTINE);
    assert.equal(m.driver.displayName, 'Duda M.', 'nome público: primeiro nome + inicial (LGPD M1)');
    assert.deepEqual(m.vehicle, { make: 'Fiat', model: 'Mobi', color: 'Vermelho' });
    assert.equal(m.seatsTotal, 3);
    assert.equal(m.seatsLeft, 2);
    assert.equal(m.price.passengers, 1);
    assert.equal(m.driverArrival, '08:00');
    // 13 km/l: 6,30/13 + 0,25 = 0,7346 → abaixo do teto
    assert.equal(m.price.costPerKm, 0.67); // Mobi 13 km/l: 6,50/13 + 0,17
    // prévia sem as pontas da motorista
    for (const pt of m.routePreview) {
      assert.ok(metersBetween(pt, A) >= 490 && metersBetween(pt, B) >= 490);
    }
  });

  test('editar com uma parada: grupo novo, antigo fechado, parada na rota', async () => {
    const stop = { ...offLine(0.5, 300), label: 'Escola' };
    const r = await publish(d.token, rideInput({ stops: [stop], arrival: '07:55', maxDetourMinutes: 10, vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 } }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const ride = r.body.ride;
    secondGroup = ride.group_id;
    assert.notEqual(secondGroup, firstGroup);
    assert.equal(ride.arrival_time, '07:55');
    assert.equal(ride.max_detour_minutes, 10);
    assert.equal(ride.stops.length, 1);
    assert.equal(ride.stops[0].label, 'Escola');
    assert.ok(metersBetween(ride.stops[0], stop) < 1);
    const line = (ride.route_line as [number, number][]).map(([lng, lat]) => ({ lat, lng }));
    assert.ok(line.some((p) => metersBetween(p, stop) < 1), 'a rota passa pela parada');

    const a = admin();
    const old = must(await a.from('groups').select('status').eq('id', firstGroup).single());
    assert.equal(old.data.status, 'closed');
    const routines = must(await a.from('routines').select('id').eq('user_id', d.userId).eq('role', 'driver').eq('active', true));
    assert.equal(routines.data.length, 1, 'só uma rotina de motorista ativa');
    const vehicles = must(await a.from('vehicles').select('id').eq('owner_id', d.userId).eq('active', true));
    assert.equal(vehicles.data.length, 1, 'mesma placa: mesmo carro');
  });

  test('a busca mostra o grupo novo e não o antigo', async () => {
    const res = await search(q.token);
    assert.ok(res.matches.some((m) => m.groupId === secondGroup), 'grupo novo sumiu');
    assert.ok(!res.matches.some((m) => m.groupId === firstGroup), 'grupo fechado ainda aparece');
    const m = res.matches.find((x) => x.groupId === secondGroup);
    checkMatch(m, Q_ROUTINE);
    assert.equal(m.driverArrival, '07:55');
  });

  test('pausar tira a carona da busca; retomar devolve', async () => {
    const p = await callFn('ride-publish', d.token, { action: 'pause' });
    assert.equal(p.status, 200);
    assert.equal(p.body.ride.status, 'paused');
    assert.equal(p.body.ride.group_id, secondGroup);
    assert.equal(await qFinds(secondGroup), undefined, 'carona pausada apareceu');

    const r = await callFn('ride-publish', d.token, { action: 'resume' });
    assert.equal(r.status, 200);
    assert.equal(r.body.ride.status, 'open');
    assert.ok(await qFinds(secondGroup), 'carona retomada não voltou');
  });

  test('setRidePaused do app pausa e retoma pela Edge Function', async () => {
    await setAppSupabase(userClient(d.token));
    const paused = await driverApi.setRidePaused(true);
    assert.equal(paused.status, 'paused');
    const open = await driverApi.setRidePaused(false);
    assert.equal(open.status, 'open');
  });

  test('desvio máximo: passageiro a 1,2 km da rota entra com 15 min e fica de fora com 3 min', async () => {
    const r = await tempUser('Rui Longe');
    const far = {
      origin: { ...offLine(0.25, 1200), label: 'Longe' },
      destination: { ...lerp(A, B, 0.85), label: 'Trabalho' },
      days: Q_ROUTINE.days,
      earliest: '07:45',
      latest: '08:00',
    };
    await setPassengerRoutine(r, far);

    const wide = await publish(d.token, rideInput({ maxDetourMinutes: 15, vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 } }));
    assert.equal(wide.status, 200);
    const resWide = await search(r.token);
    const m = resWide.matches.find((x) => x.groupId === wide.body.ride.group_id);
    assert.ok(m, `não apareceu com desvio de 15 min (motivo: ${resWide.empty?.reason})`);
    checkMatch(m, far);
    assert.ok(m.detourMinutes > 3 && m.detourMinutes <= 15, `desvio ${m.detourMinutes}`);

    const tight = await publish(d.token, rideInput({ maxDetourMinutes: 3, vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 } }));
    assert.equal(tight.status, 200);
    const resTight = await search(r.token);
    assert.ok(!resTight.matches.some((x) => x.groupId === tight.body.ride.group_id), 'passou do desvio do motorista');
    if (resTight.matches.length === 0) assert.equal(resTight.empty?.reason, 'detour_too_long');

    // passageira em cima da rota continua cabendo no desvio mínimo do app (3 min)
    const near = await qFinds(tight.body.ride.group_id);
    assert.ok(near, 'quem está na rota deveria caber em 3 min de desvio');
    assert.ok(near.detourMinutes <= 3);
  });

  let limitedGroup: string;
  test('limite de paradas atingido: o grupo some da busca', async () => {
    const r = await publish(d.token, rideInput({ seats: 3, maxStops: 1, vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 } }));
    assert.equal(r.status, 200);
    limitedGroup = r.body.ride.group_id;
    const before = await qFinds(limitedGroup);
    assert.ok(before, 'com 0 de 1 parada, a carona deveria aparecer');
    await addSeedMember(limitedGroup, 1, lerp(A, B, 0.3), lerp(A, B, 0.7));
    const res = await search(q.token);
    assert.ok(!res.matches.some((m) => m.groupId === limitedGroup), 'limite de paradas ignorado');
    if (res.matches.length === 0) assert.ok(res.empty);
  });

  test('limite de paradas atingido: o motivo da lista vazia deveria ser car_full', { todo: 'BUG-1' }, async () => {
    const res = await search(q.token);
    assert.deepEqual(res.matches, []);
    assert.equal(res.empty?.reason, 'car_full');
  });

  test('com 1 de 1 parada ocupada, seats_filled conta o passageiro e retomar deixa a carona "full"', async () => {
    const p = await callFn('ride-publish', d.token, { action: 'pause' });
    assert.equal(p.body.ride.status, 'paused');
    assert.equal(p.body.ride.seats_filled, 1);
    const r = await callFn('ride-publish', d.token, { action: 'resume' });
    assert.equal(r.status, 200);
    assert.equal(r.body.ride.status, 'full', 'membros ≥ min(vagas, paradas) → full');
  });

  test('carona com passageiros não pode ser editada (409 has_members) e continua como estava', async () => {
    const r = await publish(d.token, rideInput({ arrival: '08:30', vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 } }));
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'has_members');
    assert.match(r.body.error.message, /passageiros/);
    const { data } = must(await userClient(d.token).from('my_driver_ride').select('group_id, arrival_time').maybeSingle());
    assert.equal(data.group_id, limitedGroup);
    assert.equal(data.arrival_time, '08:00');
  });

  test('pelo app, has_members chega como RideError com a mensagem pronta para a tela', async () => {
    await setAppSupabase(userClient(d.token));
    const draft = {
      origin: A,
      destination: B,
      stops: [],
      days: ['seg', 'ter'],
      arrival: '08:10',
      seats: 3,
      maxStops: 3,
      maxDetourMinutes: 8,
      vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate, kmPerLiter: 13 },
    };
    await assert.rejects(driverApi.publishRide(draft), (e: any) => {
      assert.equal(e.name, 'RideError');
      assert.equal(e.code, 'has_members');
      assert.equal(driverApi.rideErrorMessage(e, () => 'genérica'), e.message);
      return true;
    });
  });

  test('pausar sem carona publicada: 404 com mensagem', async () => {
    const e = await tempUser('Sem Carona');
    const r = await callFn('ride-publish', e.token, { action: 'pause' });
    assert.equal(r.status, 404);
    assert.equal(r.body.error.code, 'not_found');
    assert.match(r.body.error.message, /carona/);
  });

  test('papel "both" continua "both" ao publicar; placa de outra conta é recusada (plate_taken)', async () => {
    const e = await tempUser('Bia Ambos');
    must(await admin().from('profiles').update({ role: 'both' }).eq('id', e.userId));
    const taken = await publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB, vehicle: { make: 'Chevrolet', model: 'Onix', color: 'Prata', plate: 'QJT4E21', kmPerLiter: null } }));
    assert.equal(taken.status, 409);
    assert.equal(taken.body.error.code, 'plate_taken');
    const ok = await publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB }));
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const { data } = must(await admin().from('profiles').select('role').eq('id', e.userId).single());
    assert.equal(data.role, 'both');
  });

  test('dois toques em publicar ao mesmo tempo: as duas respondem 200 e sobra uma carona aberta só', async () => {
    const e = await tempUser('Duplo Toque');
    const [x, y] = await Promise.all([
      publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB, arrival: '07:10' })),
      publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB, arrival: '07:20' })),
    ]);
    assert.equal(x.status, 200, JSON.stringify(x.body));
    assert.equal(y.status, 200, JSON.stringify(y.body));
    const a = admin();
    const open = must(await a.from('groups').select('id').eq('driver_id', e.userId).in('status', ['open', 'full', 'paused']));
    assert.equal(open.data.length, 1);
    const routines = must(await a.from('routines').select('id').eq('user_id', e.userId).eq('active', true));
    assert.equal(routines.data.length, 1);
    const vehicles = must(await a.from('vehicles').select('id').eq('owner_id', e.userId).eq('active', true));
    assert.equal(vehicles.data.length, 1);
  });

  test('trocar de placa desativa o carro antigo e cria outro', async () => {
    const e = await tempUser('Caio Troca');
    assert.equal((await publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB, vehicle: { make: 'VW', model: 'Gol', color: 'Cinza', plate: 'QAZ2C34', kmPerLiter: null } }))).status, 200);
    assert.equal((await publish(e.token, rideInput({ origin: P.sulA, destination: P.sulB, vehicle: { make: 'VW', model: 'Polo', color: 'Preto', plate: 'QAZ3D45', kmPerLiter: 14 } }))).status, 200);
    const { data } = must(await admin().from('vehicles').select('plate, active').eq('owner_id', e.userId).order('created_at'));
    assert.deepEqual(data, [
      { plate: 'QAZ2C34', active: false },
      { plate: 'QAZ3D45', active: true },
    ]);
  });

  test('passageiro 1 (papel both): a carona de teste aparece para o passageiro 2, some ao pausar e volta ao retomar', async () => {
    const p1 = await loginPhone(PHONES.p1);
    const p2 = await loginPhone(PHONES.p2);
    const { data: ride } = must(await userClient(p1.token).from('my_driver_ride').select('*').maybeSingle());
    assert.ok(ride, 'passageiro 1 sem carona publicada');
    assert.equal(ride.vehicle.plate, 'TST1A23');
    await setPassengerRoutine(p2, { origin: P.trindade, destination: P.sapiens, days: ['mon', 'tue', 'wed', 'thu', 'fri'], earliest: '07:45', latest: '08:00' });
    try {
      const findP1 = async () => (await search(p2.token)).matches.find((m) => m.groupId === ride.group_id);
      const seen = await findP1();
      assert.ok(seen, 'carona do passageiro 1 não apareceu para o passageiro 2');
      checkMatch(seen, { origin: P.trindade, destination: P.sapiens, days: ['mon', 'tue', 'wed', 'thu', 'fri'], earliest: '07:45', latest: '08:00' });
      assert.equal((await callFn('ride-publish', p1.token, { action: 'pause' })).body.ride.status, 'paused');
      assert.equal(await findP1(), undefined);
      assert.equal((await callFn('ride-publish', p1.token, { action: 'resume' })).body.ride.status, 'open');
      assert.ok(await findP1());
      // o passageiro 1 (rotina de passageiro no mesmo trajeto) nunca vê a própria carona
      assert.ok(!(await search(p1.token)).matches.some((m) => m.groupId === ride.group_id));
    } finally {
      await callFn('ride-publish', p1.token, { action: 'resume' });
    }
  });
});
