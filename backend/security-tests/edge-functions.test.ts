// Edge Functions `match-search` e `ride-publish`: autenticação, métodos, CORS, corpo
// malformado/gigante, validação de entrada, IDOR e mass assignment.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  API_URL,
  adminClient,
  callFunction,
  createUser,
  fnSkip,
  loadEnv,
  randomPlate,
  rideBody,
  signHs256,
  unsignedJwt,
  userPool,
  type TestUser,
} from './helpers.ts';

const env = await loadEnv();
const skip = fnSkip(env);
const FUNCTIONS = ['match-search', 'ride-publish'] as const;

// ---------------------------------------------------------------------------
describe('Edge Functions — autenticação, métodos e CORS', { skip }, () => {
  const pool = userPool(env);
  let user: TestUser;
  let deleted: { id: string; token: string };
  let revokedToken: string;

  before(async () => {
    user = await pool.create('edgeUser');
    // Token legítimo de um usuário que depois é apagado.
    const ghost = await createUser(env, 'edgeGhost');
    deleted = { id: ghost.id, token: ghost.token };
    await adminClient(env).auth.admin.deleteUser(ghost.id);
    // Token de uma sessão encerrada (logout global).
    const leaver = await pool.create('edgeLogout');
    revokedToken = leaver.token;
    await leaver.db.auth.signOut({ scope: 'global' });
  });
  after(async () => {
    if (!skip) await pool.cleanup();
  });

  const now = () => Math.floor(Date.now() / 1000);
  const claims = (sub: string, exp: number) => ({ sub, role: 'authenticated', aud: 'authenticated', iat: now() - 10, exp, iss: `${API_URL}/auth/v1` });

  for (const fn of FUNCTIONS) {
    test(`${fn}: sem Authorization → 401`, async () => {
      const r = await callFunction(env, fn, { token: null, body: {} });
      assert.equal(r.status, 401, r.text);
    });
    test(`${fn}: token lixo, alg=none e assinatura forjada → 401`, async () => {
      const bad = [
        'lixo',
        'a.b.c',
        unsignedJwt(claims(user.id, now() + 3600)),
        signHs256(claims(user.id, now() + 3600), 'segredo-errado-com-pelo-menos-32-caracteres!!'),
      ];
      for (const token of bad) {
        const r = await callFunction(env, fn, { token, body: {} });
        assert.equal(r.status, 401, `${token.slice(0, 20)}…: ${r.status} ${r.text}`);
      }
    });
    test(`${fn}: token expirado (assinado com o segredo certo) → 401`, { skip: env.jwtSecret ? false : 'JWT_SECRET indisponível' }, async () => {
      const r = await callFunction(env, fn, { token: signHs256(claims(user.id, now() - 60), env.jwtSecret), body: {} });
      assert.equal(r.status, 401, r.text);
    });
    test(`${fn}: chave anon/publicável no lugar do token do usuário → 401`, async () => {
      for (const token of [env.anonJwt, env.publishable].filter(Boolean)) {
        const r = await callFunction(env, fn, { token, body: {} });
        assert.equal(r.status, 401, `${token.slice(0, 14)}…: ${r.status} ${r.text}`);
      }
    });
    test(`${fn}: token válido de usuário apagado → 401`, async () => {
      const r = await callFunction(env, fn, { token: deleted.token, body: {} });
      assert.equal(r.status, 401, r.text);
    });
    test(`${fn}: token de sessão encerrada (logout global) → 401`, async () => {
      const r = await callFunction(env, fn, { token: revokedToken, body: {} });
      assert.equal(r.status, 401, r.text);
    });
    test(`${fn}: métodos diferentes de POST/OPTIONS → 405`, async () => {
      for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
        const r = await callFunction(env, fn, { token: user.token, method, body: method === 'GET' ? undefined : {} });
        assert.equal(r.status, 405, `${method}: ${r.status} ${r.text}`);
      }
    });
    test(`${fn}: CORS não libera credenciais para origem qualquer`, async () => {
      // Preflight de navegador: quem responde é o gateway (Kong), com "*" e todos os métodos.
      // Aceitável porque a autenticação é por header Bearer (sem cookie): o que não pode é
      // refletir a origem do atacante junto com Allow-Credentials: true.
      const pre = await callFunction(env, fn, { method: 'OPTIONS', headers: { Origin: 'https://site-malicioso.example', 'Access-Control-Request-Method': 'POST' } });
      assert.equal(pre.status, 200);
      assert.notEqual(pre.headers.get('access-control-allow-credentials'), 'true', 'CORS com credenciais');
      assert.ok(['*', null].includes(pre.headers.get('access-control-allow-origin')), `origem refletida: ${pre.headers.get('access-control-allow-origin')}`);
      // OPTIONS simples chega na função: só POST/OPTIONS.
      const own = await callFunction(env, fn, { method: 'OPTIONS' });
      assert.equal(own.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
    });
  }

  test(
    'VULN: token de sessão encerrada continua aceito pelo PostgREST até expirar (jwt_expiry 3600 s)',
    { todo: 'VULN-14' },
    async () => {
      const res = await fetch(`${API_URL}/rest/v1/profiles?select=id`, { headers: { apikey: env.publishable, Authorization: `Bearer ${revokedToken}` } });
      assert.notEqual(res.status, 200, 'PostgREST aceitou token de sessão já encerrada');
    },
  );
});

// ---------------------------------------------------------------------------
describe('ride-publish — entrada, IDOR e mass assignment', { skip }, () => {
  const pool = userPool(env);
  let attacker: TestUser;
  let victim: TestUser;
  let victimRide: any;
  let victimPlate: string;
  const admin = skip ? null : adminClient(env);

  before(async () => {
    [attacker, victim] = await Promise.all([pool.create('pubAtacante', 'Átila K.'), pool.create('pubVitima', 'Vera L.')]);
    victimPlate = randomPlate();
    const r = await callFunction(env, 'ride-publish', { token: victim.token, body: rideBody({}, victimPlate) });
    if (r.status !== 200) throw new Error(`preparo: vítima não publicou (${r.status} ${r.text})`);
    victimRide = r.json.ride;
  });
  after(async () => {
    if (!skip) await pool.cleanup();
  });

  const groupsOf = async (id: string) => (await admin.from('groups').select('id, status').eq('driver_id', id).in('status', ['open', 'full', 'paused'])).data ?? [];

  test('corpo que não é JSON, JSON que não é objeto ou ação desconhecida → 400', async () => {
    for (const rawBody of ['{quebrado', '', '[]', 'null', '"texto"', '42', JSON.stringify({ action: 'delete_all' })]) {
      const r = await callFunction(env, 'ride-publish', { token: attacker.token, rawBody });
      assert.equal(r.status, 400, `${JSON.stringify(rawBody)} → ${r.status} ${r.text}`);
    }
  });

  test('corpo gigante (~2,5 MB) não derruba a função (4xx, nunca 5xx)', async () => {
    const huge = rideBody({ origin: { lat: -27.8, lng: -48.7, label: 'x'.repeat(2_500_000) } });
    const r = await callFunction(env, 'ride-publish', { token: attacker.token, body: huge });
    assert.ok(r.status >= 400 && r.status < 500, `${r.status} ${r.text.slice(0, 200)}`);
  });

  const invalid: [string, Record<string, unknown>][] = [
    ['origem fora da Grande Florianópolis (São Paulo)', { origin: { lat: -23.55, lng: -46.63, label: 'SP' } }],
    ['origem (0,0)', { origin: { lat: 0, lng: 0, label: 'Nulo' } }],
    ['latitude impossível', { destination: { lat: 1e308, lng: -48.6, label: 'x' } }],
    ['coordenada como texto', { origin: { lat: '-27.8', lng: '-48.7', label: 'x' } }],
    ['parada fora da área', { stops: [{ lat: -30, lng: -51, label: 'Porto Alegre' }] }],
    ['mais de 3 paradas', { stops: Array.from({ length: 10 }, (_, i) => ({ lat: -27.8 + i * 0.001, lng: -48.68, label: `p${i}` })) }],
    ['vagas = 99', { seats: 99, maxStops: 1 }],
    ['vagas = 0', { seats: 0, maxStops: 1 }],
    ['vagas fracionadas', { seats: 2.5, maxStops: 1 }],
    ['maxStops > vagas', { seats: 2, maxStops: 4 }],
    ['desvio 999 min', { maxDetourMinutes: 999 }],
    ['dia inválido', { days: ['mon', "sun'; drop table groups;--"] }],
    ['sem dias', { days: [] }],
    ['horário 25:00', { arrival: '25:00' }],
    ['horário com injeção', { arrival: "08:00'; drop table groups;--" }],
    ['placa inválida', { vehicle: { make: 'A', model: 'B', color: 'C', plate: 'ABC', kmPerLiter: 10 } }],
    ['consumo 1000 km/l', { vehicle: { make: 'A', model: 'B', color: 'C', plate: randomPlate(), kmPerLiter: 1000 } }],
    ['marca com 10 mil caracteres', { vehicle: { make: 'A'.repeat(10_000), model: 'B', color: 'C', plate: randomPlate(), kmPerLiter: 10 } }],
    ['rótulo com 10 mil caracteres', { origin: { lat: -27.86, lng: -48.7, label: 'L'.repeat(10_000) } }],
    ['partida = destino', { destination: { lat: -27.86, lng: -48.7, label: 'mesmo lugar' } }],
    ['sem veículo', { vehicle: null }],
  ];
  for (const [name, patch] of invalid) {
    test(`entrada inválida (${name}) → 400 e nada gravado`, async () => {
      const r = await callFunction(env, 'ride-publish', { token: attacker.token, body: rideBody(patch) });
      assert.equal(r.status, 400, `${r.status} ${r.text.slice(0, 200)}`);
    });
  }
  test('nenhuma das entradas inválidas criou carona para o atacante', async () => {
    assert.deepEqual(await groupsOf(attacker.id), []);
  });

  test('IDOR: ids de outro motorista no corpo são ignorados (a carona é sempre do dono do token)', async () => {
    const body: any = rideBody();
    Object.assign(body, { p_driver: victim.id, driverId: victim.id, userId: victim.id, user_id: victim.id });
    Object.assign(body.ride, { driver_id: victim.id, group_id: victimRide.group_id, groupId: victimRide.group_id, vehicle_id: victimRide.vehicle.id });
    const r = await callFunction(env, 'ride-publish', { token: attacker.token, body });
    assert.equal(r.status, 200, r.text);
    assert.notEqual(r.json.ride.group_id, victimRide.group_id);
    const mine = await groupsOf(attacker.id);
    assert.equal(mine.length, 1);
    assert.deepEqual(await groupsOf(victim.id), [{ id: victimRide.group_id, status: 'open' }], 'carona da vítima mudou');
  });

  test('mass assignment: status, vagas ocupadas, papel, verificação e limites fora do esquema são ignorados', async () => {
    const body: any = rideBody({
      status: 'full',
      seats_filled: 99,
      detour_minutes: 99,
      max_detour_minutes: 99,
      planned_departure: '00:00',
      verification_status: 'verified',
      role: 'admin',
      rating_avg: 5,
    });
    Object.assign(body, { role: 'admin', verification_status: 'verified' });
    const r = await callFunction(env, 'ride-publish', { token: attacker.token, body });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.ride.status, 'open');
    assert.equal(r.json.ride.seats_filled, 0);
    assert.equal(r.json.ride.max_detour_minutes, 15);
    const { data: prof } = await admin.from('profiles').select('role, verification_status, rating_avg').eq('id', attacker.id).single();
    assert.deepEqual(prof, { role: 'driver', verification_status: 'pending', rating_avg: null });
  });

  test('textos com aspas/SQL/HTML são gravados literalmente (consulta parametrizada)', async () => {
    const evil = `Rua X'); delete from public.groups; -- <script>alert(1)</script>`;
    const r = await callFunction(env, 'ride-publish', {
      token: attacker.token,
      body: rideBody({ origin: { lat: -27.86, lng: -48.7, label: evil } }),
    });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.ride.origin_label, evil);
    assert.equal((await groupsOf(victim.id)).length, 1, 'carona da vítima sumiu');
  });

  test('pausar com o id de outro motorista no corpo só pausa a própria carona', async () => {
    const r = await callFunction(env, 'ride-publish', { token: attacker.token, body: { action: 'pause', p_driver: victim.id, driverId: victim.id } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.ride.status, 'paused');
    assert.deepEqual(await groupsOf(victim.id), [{ id: victimRide.group_id, status: 'open' }]);
  });

  test('pausar sem carona publicada → 404', async () => {
    const lonely = await pool.create('pubSemCarona');
    const r = await callFunction(env, 'ride-publish', { token: lonely.token, body: { action: 'pause' } });
    assert.equal(r.status, 404, r.text);
  });

  test('placa ativa de outra conta é recusada (409 plate_taken)', async () => {
    const r = await callFunction(env, 'ride-publish', { token: attacker.token, body: rideBody({}, victimPlate) });
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json?.error?.code, 'plate_taken');
  });

  test(
    'protegido (VULN-8; era: qualquer conta "sequestra" a placa de um carro alheio inserindo o veículo direto pelo PostgREST, e o dono real fica bloqueado)',
    async () => {
      const plate = randomPlate();
      // Atacante: insert direto em vehicles (sem Edge Function, sem conferência de CRLV, 6 lugares).
      const squat = await attacker.db.from('vehicles').insert({ owner_id: attacker.id, make: 'X', model: 'Y', color: 'Z', plate, passenger_seats: 6 }).select('id').single();
      // Dono real do carro tenta publicar.
      const owner = await pool.create('pubDonoReal');
      const r = await callFunction(env, 'ride-publish', { token: owner.token, body: rideBody({}, plate) });
      assert.ok(squat.error, `insert direto em vehicles aceito (${squat.data?.id}); ride-publish do dono real → ${r.status} ${r.json?.error?.code ?? ''}`);
    },
  );

  test(
    'VULN: motorista sem verificação (verification_status = pending) publica carona que entra no match',
    { todo: 'VULN-7' },
    async () => {
      const fresh = await pool.create('pubNaoVerificado');
      const r = await callFunction(env, 'ride-publish', { token: fresh.token, body: rideBody() });
      assert.notEqual(r.status, 200, 'carona publicada por motorista não verificado');
    },
  );
});

// ---------------------------------------------------------------------------
describe('match-search — IDOR e erros', { skip }, () => {
  const pool = userPool(env);
  let attacker: TestUser;
  let victimRoutine: string;

  before(async () => {
    const victim = await pool.create('msVitima');
    attacker = await pool.create('msAtacante');
    const { data, error } = await victim.db
      .from('routines')
      .insert({
        user_id: victim.id,
        role: 'passenger',
        origin: 'SRID=4326;POINT(-48.668 -27.785)',
        destination: 'SRID=4326;POINT(-48.6795 -27.746)',
        origin_label: 'Casa da vítima',
        days: ['sun'],
        arrival_earliest: '07:50',
        arrival_latest: '08:10',
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    victimRoutine = data.id;
  });
  after(async () => {
    if (!skip) await pool.cleanup();
  });

  test('sem rotina própria → 404', async () => {
    const r = await callFunction(env, 'match-search', { token: attacker.token, body: {} });
    assert.equal(r.status, 404, r.text);
  });

  test('IDOR: routineId de outra pessoa → 404 (não busca com a casa da vítima)', async () => {
    const r = await callFunction(env, 'match-search', { token: attacker.token, body: { routineId: victimRoutine } });
    assert.equal(r.status, 404, r.text);
    assert.ok(!r.text.includes('Casa da vítima'));
  });

  test('routineId com injeção PostgREST/SQL não vaza dados', async () => {
    for (const routineId of [`${victimRoutine},id.neq.null`, '*', "' or 1=1 --"]) {
      const r = await callFunction(env, 'match-search', { token: attacker.token, body: { routineId } });
      assert.notEqual(r.status, 200, `${routineId}: ${r.text.slice(0, 200)}`);
    }
  });

  test(
    'protegido (VULN-12; era: routineId inválido devolve 500 com a mensagem crua do Postgres)',
    async () => {
      const r = await callFunction(env, 'match-search', { token: attacker.token, body: { routineId: 'nao-e-uuid' } });
      assert.ok(r.status < 500 && !/invalid input syntax|uuid/i.test(r.text), `${r.status} ${r.text}`);
    },
  );
});
