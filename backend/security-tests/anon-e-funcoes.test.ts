// O que a chave publicável sozinha (anon) alcança, e se as funções SECURITY DEFINER
// "só service_role" estão mesmo fechadas para anon e authenticated via PostgREST `rpc`.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  API_URL,
  AREA,
  adminClient,
  anonClient,
  ewkt,
  lineEwkt,
  loadEnv,
  readRows,
  seedGroup,
  userPool,
  writeBlocked,
  type TestUser,
} from './helpers.ts';

const env = await loadEnv();

const TABLES = [
  'profiles', 'profile_private', 'vehicles', 'routines', 'driver_routes', 'driver_route_waypoints', 'groups',
  'group_members', 'member_pickups', 'subscriptions', 'trips', 'trip_pins', 'trip_events', 'ride_shares',
  'ratings', 'reports', 'my_routines', 'my_driver_ride',
];

describe('anon (só a chave publicável do app)', { skip: env.skip }, () => {
  for (const table of TABLES) {
    test(`anon não lê ${table}`, async () => {
      const { rows } = await readRows(anonClient(env).from(table).select('*').limit(5));
      assert.deepEqual(rows, [], `${table} legível sem login`);
    });
  }

  test('anon não escreve em tabela nenhuma', async () => {
    const leaks: string[] = [];
    const tries: [string, Record<string, unknown>][] = [
      ['profiles', { id: crypto.randomUUID(), display_name: 'Anônimo' }],
      ['routines', { user_id: crypto.randomUUID(), role: 'passenger', origin: ewkt(AREA.driverOrigin), destination: ewkt(AREA.driverDestination), days: ['sun'], arrival_earliest: '07:00', arrival_latest: '08:00' }],
      ['reports', { reporter_id: crypto.randomUUID(), category: 'other', description: 'denúncia anônima forjada' }],
      ['vehicles', { owner_id: crypto.randomUUID(), make: 'A', model: 'B', color: 'C', plate: 'ZZZ1Z11', passenger_seats: 1 }],
    ];
    for (const [table, row] of tries) {
      const r = await writeBlocked(anonClient(env).from(table).insert(row).select());
      if (!r.blocked) leaks.push(`${table}: ${r.detail}`);
    }
    assert.deepEqual(leaks, []);
  });

  test('a documentação OpenAPI do PostgREST para anon não lista tabelas nem funções internas', async () => {
    const res = await fetch(`${API_URL}/rest/v1/`, { headers: { apikey: env.publishable } });
    if (res.status !== 200) return; // OpenAPI desligado: melhor ainda
    const spec = await res.json();
    const paths = Object.keys(spec.paths ?? {}).filter((p) => p !== '/');
    assert.deepEqual(paths.filter((p) => p !== '/rpc/valid_weekdays'), [], `anon enxerga: ${paths.join(', ')}`);
  });

  test('anon não executa os helpers de RLS (is_group_driver, shares_group, has_active_subscription, trip_group...)', async () => {
    const calls: [string, Record<string, unknown>][] = [
      ['is_group_driver', { p_group: crypto.randomUUID() }],
      ['is_group_member', { p_group: crypto.randomUUID() }],
      ['in_group', { p_group: crypto.randomUUID() }],
      ['shares_group', { p_other: crypto.randomUUID() }],
      ['has_active_subscription', { p_member: crypto.randomUUID() }],
      ['trip_group', { p_trip: crypto.randomUUID() }],
    ];
    const open: string[] = [];
    for (const [fn, args] of calls) {
      const { error } = await anonClient(env).rpc(fn, args);
      if (!error) open.push(fn);
    }
    assert.deepEqual(open, []);
  });
});

describe('funções SECURITY DEFINER só para service_role', { skip: env.skip }, () => {
  const pool = userPool(env);
  let attacker: TestUser;
  let victim: TestUser;
  let victimGroup: string;

  before(async () => {
    [attacker, victim] = await Promise.all([pool.create('fnAtacante'), pool.create('fnVitima', 'Vitória M.')]);
    victimGroup = (await seedGroup(env, victim.id, { status: 'paused' })).groupId;
  });
  after(async () => {
    if (!env.skip) await pool.cleanup();
  });

  const point = ewkt(AREA.driverOrigin);
  const rpcCases = (victimId: () => string): [string, () => Record<string, unknown>][] => [
    ['match_candidates', () => ({ p_origin: point, p_destination: ewkt(AREA.driverDestination), p_days: ['sun'], p_corridor_m: 100000, p_limit: 1000 })],
    ['match_group_details', () => ({ p_groups: [victimGroup, '55555555-0000-4000-8000-000000000001'] })],
    [
      'publish_driver_ride',
      () => ({
        p_driver: victimId(),
        p_origin: point,
        p_origin_label: 'x',
        p_destination: ewkt(AREA.driverDestination),
        p_destination_label: 'y',
        p_waypoints: [],
        p_path: lineEwkt([AREA.driverOrigin, AREA.driverDestination]),
        p_distance_m: 1000,
        p_duration_s: 600,
        p_days: ['sun'],
        p_arrival: '08:00',
        p_seats: 1,
        p_max_stops: 1,
        p_max_detour: 5,
        p_vehicle: { make: 'A', model: 'B', color: 'C', plate: 'ZZZ0Z00' },
      }),
    ],
    ['set_driver_ride_paused', () => ({ p_driver: victimId(), p_paused: false })],
  ];

  for (const who of ['anon', 'authenticated'] as const) {
    for (const [fn, args] of rpcCases(() => victim.id)) {
      test(`${who} não chama rpc ${fn} (nem agindo como outro motorista)`, async () => {
        const db = who === 'anon' ? anonClient(env) : attacker.db;
        const { data, error } = await db.rpc(fn, args());
        assert.ok(error, `${fn} executou para ${who}: ${JSON.stringify(data)?.slice(0, 200)}`);
        // 42501 = permission denied (a função existe e foi recusada). PGRST202 aqui indicaria
        // argumentos errados no teste — não provaria nada, então não é aceito.
        assert.equal(String(error.code), '42501', `${fn}: erro inesperado ${error.code} ${error.message}`);
      });
    }
  }

  test('a carona da vítima continua como estava (nada foi publicado/retomado em nome dela)', async () => {
    const admin = adminClient(env);
    const { data } = await admin.from('groups').select('id, status').eq('driver_id', victim.id);
    assert.deepEqual(data, [{ id: victimGroup, status: 'paused' }]);
  });

  test('funções de gatilho (handle_new_user, refresh_rating, touch_updated_at) não são chamáveis por rpc', async () => {
    for (const fn of ['handle_new_user', 'refresh_rating', 'touch_updated_at']) {
      const { error } = await attacker.db.rpc(fn, {});
      assert.ok(error, `${fn} chamável por rpc`);
    }
  });
});
