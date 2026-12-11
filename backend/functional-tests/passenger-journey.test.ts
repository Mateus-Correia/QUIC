// Jornada do passageiro, ponta a ponta no stack local: login por SMS → rotina
// (Trindade → Sapiens Parque, seg–sex, chegar até 08:00) → busca de caronas.
// Usa o passageiro 2 (+5548992222222) e o código do app (lib/api.ts) com um
// cliente supabase-js autenticado. No fim, devolve os passageiros ao estado conhecido.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  admin,
  apiDownReason,
  callFn,
  checkMatch,
  EMPTY_REASONS,
  importApp,
  metersBetween,
  must,
  otpLogin,
  P,
  PHONES,
  restoreTestPassengers,
  search,
  setAppSupabase,
  setPassengerRoutine,
  userClient,
  type Session,
} from './helpers.ts';

const down = await apiDownReason();
if (down) console.log(`# testes da jornada do passageiro pulados: ${down}`);

const MARINA_GROUP = '55555555-0000-4000-8000-000000000001';
const MARINA_ORIGIN = { lat: -27.602, lng: -48.5262 };
const MARINA_DEST = { lat: -27.4372, lng: -48.4875 };
const ROUTINE = {
  origin: P.trindade,
  destination: P.sapiens,
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  earliest: '07:45',
  latest: '08:00',
};

describe('Jornada do passageiro (API local)', { skip: down ?? false, timeout: 240_000 }, () => {
  let p2: Session;
  let api: any;

  before(async () => {
    await restoreTestPassengers();
    api = await importApp('lib/api.ts');
  });

  after(async () => {
    await setAppSupabase(null);
    await restoreTestPassengers();
  });

  test('login por SMS com o código de teste cria a sessão e o perfil de passageiro', async () => {
    p2 = await otpLogin(PHONES.p2);
    assert.match(p2.token, /^ey/);
    assert.equal(p2.phone, PHONES.p2.slice(1));
    await setAppSupabase(userClient(p2.token));
    const profile = await api.loadProfile(p2.userId);
    assert.equal(profile.role, 'passenger');
    assert.ok(profile.displayName.length >= 2);
  });

  test('código errado não abre sessão', async () => {
    await assert.rejects(otpLogin(PHONES.p2, '000000'), (e: Error) => /expired|invalid|token/i.test(e.message));
  });

  test('sem rotina, a busca responde 404 not_found (o app manda montar a rotina)', async () => {
    const r = await callFn('match-search', p2.token, {});
    assert.equal(r.status, 404);
    assert.equal(r.body.error.code, 'not_found');
    assert.equal(typeof r.body.error.message, 'string');
  });

  test('salvar a rotina pelo app grava papel, pontos, dias e janela de 15 min até a chegada', async () => {
    const id = await api.saveRoutine(p2.userId, 'passenger', {
      origin: 'Trindade',
      destination: 'Sapiens Parque',
      originPoint: { lat: P.trindade.lat, lng: P.trindade.lng },
      destinationPoint: { lat: P.sapiens.lat, lng: P.sapiens.lng },
      days: ['seg', 'ter', 'qua', 'qui', 'sex'],
      arrival: '08:00',
    });
    assert.match(id, /^[0-9a-f-]{36}$/);

    const back = await api.loadRoutine('passenger');
    assert.equal(back.id, id);
    assert.equal(back.origin, 'Trindade');
    assert.equal(back.destination, 'Sapiens Parque');
    assert.deepEqual(back.days, ['seg', 'ter', 'qua', 'qui', 'sex']);
    assert.equal(back.arrival, '08:00');
    assert.ok(metersBetween(back.originPoint, P.trindade) < 1);
    assert.ok(metersBetween(back.destinationPoint, P.sapiens) < 1);

    const { data } = must(await admin().from('routines').select('role, days, arrival_earliest, arrival_latest').eq('id', id).single());
    assert.equal(data.role, 'passenger');
    assert.deepEqual(data.days, ['mon', 'tue', 'wed', 'thu', 'fri']);
    assert.equal(data.arrival_earliest, '07:45:00');
    assert.equal(data.arrival_latest, '08:00:00');
  });

  test('salvar de novo atualiza a mesma rotina (uma ativa por papel) e mantém a ordem da semana', async () => {
    const before = await api.loadRoutine('passenger');
    const id = await api.saveRoutine(p2.userId, 'both', { ...before, days: ['sex', 'seg', 'qua'] });
    assert.equal(id, before.id, '"os dois" grava como passageiro, na mesma linha');
    const back = await api.loadRoutine('both');
    assert.deepEqual(back.days, ['seg', 'qua', 'sex']);
    const { data } = must(
      await admin().from('routines').select('id').eq('user_id', p2.userId).eq('role', 'passenger').eq('active', true),
    );
    assert.equal(data.length, 1);
    // volta para seg–sex
    await api.saveRoutine(p2.userId, 'passenger', { ...before });
  });

  let found: any;
  test('a busca devolve a carona da Marina com preço, embarque, horários e prévia coerentes', async () => {
    const res = await search(p2.token);
    assert.equal(res.empty, null);
    assert.ok(!Number.isNaN(Date.parse(res.searchedAt)));
    found = res.matches.find((m) => m.groupId === MARINA_GROUP);
    assert.ok(found, `Marina não apareceu: ${res.matches.map((m) => m.driver.displayName).join(', ')}`);
    for (const m of res.matches) checkMatch(m, ROUTINE);

    assert.equal(found.driver.displayName, 'Marina S.');
    assert.deepEqual(found.vehicle, { make: 'Chevrolet', model: 'Onix', color: 'Prata' });
    assert.equal(found.seatsTotal, 4);
    assert.equal(found.price.passengers, 2, 'Lucas já está no grupo: você é o segundo passageiro');
    assert.equal(found.driverArrival, '07:58');
    assert.deepEqual(found.commonDays, ROUTINE.days);
    // Onix 12,5 km/l: 6,30/12,5 + 0,25 = R$ 0,754/km (abaixo do teto)
    assert.equal(found.price.costPerKm, 0.754);
    assert.equal(found.price.costPerKmCapped, false);
    assert.ok(found.detourMinutes <= 8, 'desvio padrão do seed: 8 min');
  });

  test('a lista vem ordenada por desvio e respeita o limit', async () => {
    const res = await search(p2.token);
    for (let i = 1; i < res.matches.length; i++) {
      assert.ok(
        Math.floor(res.matches[i].detourMinutes) >= Math.floor(res.matches[i - 1].detourMinutes),
        'ordem: desvio (faixas de 1 min) primeiro',
      );
    }
    const one = await callFn('match-search', p2.token, { limit: 1 });
    assert.equal(one.status, 200);
    assert.ok(one.body.matches.length <= 1);
    const big = await callFn('match-search', p2.token, { limit: 999 });
    assert.ok(big.body.matches.length <= 20, 'limite máximo de 20');
    const zero = await callFn('match-search', p2.token, { limit: 0 });
    assert.equal(zero.body.matches.length, 1, 'limit 0 vira 1');
  });

  test('corrigido (BUG-6): limit inválido (texto) deveria usar o padrão, não esconder as caronas com motivo errado', async () => {
    const r = await callFn('match-search', p2.token, { limit: 'dez' });
    assert.equal(r.status, 200);
    assert.ok(r.body.matches.some((m: any) => m.groupId === MARINA_GROUP), `veio ${r.body.matches.length} caronas, empty = ${JSON.stringify(r.body.empty)}`);
  });

  test('a prévia da rota esconde ~500 m da casa e do trabalho da motorista', () => {
    assert.ok(found.routePreview.length >= 2);
    for (const pt of found.routePreview) {
      assert.ok(metersBetween(pt, MARINA_ORIGIN) >= 490, `ponto a ${metersBetween(pt, MARINA_ORIGIN).toFixed(0)} m da casa`);
      assert.ok(metersBetween(pt, MARINA_DEST) >= 490, `ponto a ${metersBetween(pt, MARINA_DEST).toFixed(0)} m do destino`);
    }
  });

  test('fetchMatches do app converte a resposta para o modelo de tela (toGroup)', async () => {
    const { groups, empty } = await api.fetchMatches();
    assert.equal(empty, null);
    const g = groups.find((x: any) => x.id === MARINA_GROUP);
    assert.ok(g);
    assert.equal(g.driver.name, 'Marina S.');
    assert.equal(g.driver.car, 'Onix prata');
    assert.equal(g.driver.plate, '', 'placa só depois da assinatura');
    assert.equal(g.priceMonth, found.price.totalCents / 100);
    assert.equal(g.seatsTotal, 4);
    assert.equal(g.seatsTaken, 1, 'Lucas (sem contar você)');
    assert.deepEqual(g.days, ['seg', 'ter', 'qua', 'qui', 'sex']);
    assert.equal(g.pickup.time, found.pickup.time);
    assert.equal(g.pickup.label, found.pickup.mode === 'door' ? 'Na sua porta' : `Ponto na rota, ${found.pickup.walkMeters} m a pé`);
    assert.equal(g.stops.length, found.timeline.length);
    assert.equal(g.stops.filter((s: any) => s.me).length, 2);
    assert.deepEqual(g.routePreview, found.routePreview);
  });

  // ---------------------------------------------------------------- telas vazias
  async function searchWith(r: typeof ROUTINE) {
    await setPassengerRoutine(p2, r);
    return search(p2.token);
  }

  test('trajeto sem motorista (Canasvieiras → Campeche): lista vazia com no_drivers e lista de espera', async () => {
    const res = await searchWith({ ...ROUTINE, origin: P.canasvieiras, destination: P.campeche });
    assert.deepEqual(res.matches, []);
    assert.deepEqual(res.empty, { reason: 'no_drivers', waitlist: true });
  });

  test('sentido contrário (Sapiens → Trindade) não casa com quem vai para Sapiens', async () => {
    const res = await searchWith({ ...ROUTINE, origin: P.sapiens, destination: P.trindade });
    assert.ok(!res.matches.some((m) => m.groupId === MARINA_GROUP));
    if (res.matches.length === 0) assert.equal(res.empty?.waitlist, true);
  });

  test('só fim de semana: ninguém aparece e o motivo é um dos conhecidos', async () => {
    const res = await searchWith({ ...ROUTINE, days: ['sat', 'sun'] });
    assert.deepEqual(res.matches, []);
    assert.ok(EMPTY_REASONS.includes(res.empty!.reason), res.empty!.reason);
    assert.equal(res.empty!.waitlist, true);
  });

  test(
    'só fim de semana: o motivo deveria ser no_common_days (os motoristas do trajeto não vão nesses dias)',
    { todo: 'BUG-1' },
    async () => {
      const res = await searchWith({ ...ROUTINE, days: ['sat', 'sun'] });
      assert.equal(res.empty?.reason, 'no_common_days');
    },
  );

  test('chegada muito cedo (07:00): motoristas existem, mas o motivo é time_window', async () => {
    const res = await searchWith({ ...ROUTINE, earliest: '06:45', latest: '07:00' });
    assert.ok(!res.matches.some((m) => m.groupId === MARINA_GROUP), 'Marina chega 07:58');
    for (const m of res.matches) checkMatch(m, { ...ROUTINE, earliest: '06:45', latest: '07:00' });
    if (res.matches.length === 0) assert.equal(res.empty?.reason, 'time_window');
  });

  test('chegar até 08:30 (janela 08:15–08:30) também não casa com quem chega 07:58', async () => {
    const res = await searchWith({ ...ROUTINE, earliest: '08:15', latest: '08:30' });
    assert.ok(!res.matches.some((m) => m.groupId === MARINA_GROUP));
  });
});
