// RLS das tabelas e views do schema public, atacando como usuário autenticado comum.
//
// Cenário (criado com service_role no `before`, apagado no `after`):
//   D1  motorista do grupo G1 (status 'paused': nunca entra no match de ninguém)
//   P1  passageira de G1 (endereço exato em member_pickups, PIN, assinatura, cota, denúncia)
//   P2  colega de P1 no mesmo grupo
//   X   usuário de fora (sem grupo)
// Cada teste negativo tem um teste positivo correspondente (o dono enxerga) para provar
// que o "zero linhas" vem da RLS, e não de um cenário mal montado.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  addDays,
  adminClient,
  ewkt,
  loadEnv,
  readRows,
  seedGroup,
  seedMember,
  today,
  userPool,
  writeBlocked,
  type TestUser,
} from './helpers.ts';

const env = await loadEnv();

describe('RLS — tabelas e views (usuário autenticado)', { skip: env.skip }, () => {
  const pool = userPool(env);
  const admin = env.skip ? null : adminClient(env);
  let D1: TestUser, P1: TestUser, P2: TestUser, X: TestUser;
  const ids: Record<string, string> = {};
  const P1_PICKUP = { lat: -27.8, lng: -48.672 };
  const P2_PICKUP = { lat: -27.79, lng: -48.666 };
  let ratingInsert: { error: any } = { error: null };

  before(async () => {
    [D1, P1, P2, X] = await Promise.all([
      pool.create('rlsD1', 'Dênis M.'),
      pool.create('rlsP1', 'Paula R.'),
      pool.create('rlsP2', 'Pedro C.'),
      pool.create('rlsX', 'Xavier F.'),
    ]);
    const g = await seedGroup(env, D1.id, { status: 'paused' });
    Object.assign(ids, { G1: g.groupId, V1: g.vehicleId, R1: g.routeId, DR1: g.routineId });
    const m1 = await seedMember(env, g.groupId, P1.id, { pickup: P1_PICKUP, dropoff: { lat: -27.745, lng: -48.676 }, order: 0 });
    const m2 = await seedMember(env, g.groupId, P2.id, { pickup: P2_PICKUP, dropoff: { lat: -27.746, lng: -48.678 }, order: 1 });
    Object.assign(ids, { M1: m1.memberId, M2: m2.memberId, PR1: m1.routineId! });

    const must = (r: { error: any; data?: any }, what: string) => {
      if (r.error) throw new Error(`${what}: ${r.error.message}`);
      return r.data;
    };
    const d = today();
    const trip = must(
      await admin
        .from('trips')
        .insert({
          group_id: g.groupId,
          service_date: d,
          status: 'completed',
          planned_departure: `${d}T07:20:00-03:00`,
          planned_arrival: `${d}T08:00:00-03:00`,
        })
        .select('id')
        .single(),
      'trip',
    );
    ids.T1 = trip.id;
    must(
      await admin.from('trip_pins').insert([
        { trip_id: trip.id, passenger_id: P1.id, pin: '1234' },
        { trip_id: trip.id, passenger_id: P2.id, pin: '5678' },
      ]),
      'trip_pins',
    );
    must(
      await admin
        .from('trip_events')
        .insert({ trip_id: trip.id, member_id: m1.memberId, actor_id: P1.id, type: 'check_in', location: ewkt(P1_PICKUP) }),
      'trip_events',
    );
    const sub = must(
      await admin
        .from('subscriptions')
        .insert({
          member_id: m1.memberId,
          passenger_id: P1.id,
          group_id: g.groupId,
          status: 'pending',
          period_start: addDays(d, -1),
          period_end: addDays(d, 29),
          amount_cents: 1000,
          share_cents: 850,
          platform_fee_cents: 150,
          share_per_ride_cents: 40,
          cost_per_km: 0.5,
          rides_planned: 20,
          price_breakdown: { teste: true },
          payment_method: 'pix',
          payment_provider: 'teste',
          payment_id: `sec-${m1.memberId}`,
        })
        .select('id')
        .single(),
      'subscription',
    );
    ids.S1 = sub.id;
    must(
      await admin
        .from('ride_shares')
        .insert({ trip_id: trip.id, subscription_id: sub.id, passenger_id: P1.id, driver_id: D1.id, amount_cents: 40 }),
      'ride_shares',
    );
    must(
      await admin
        .from('profile_private')
        .insert({ user_id: P1.id, full_name: 'Paula Rodrigues da Silva', emergency_name: 'Mãe', emergency_phone: '+5548999990000' }),
      'profile_private',
    );
    must(
      await admin
        .from('reports')
        .insert({ reporter_id: P1.id, reported_id: D1.id, group_id: g.groupId, category: 'unsafe_driving', description: 'Denúncia de teste (segurança)' }),
      'report',
    );
    // Avaliação legítima: P1 avalia D1 numa viagem concluída do próprio grupo (pelo cliente dela).
    ratingInsert = await P1.db.from('ratings').insert({ trip_id: trip.id, rater_id: P1.id, ratee_id: D1.id, score: 5 });
  });

  after(async () => {
    if (!env.skip) await pool.cleanup();
  });

  // ---------------------------------------------------------------------------
  describe('controle positivo (o cenário funciona)', () => {
    test('P1 lê o próprio endereço exato, PIN, assinatura, cota, rotina e dados pessoais', async () => {
      assert.equal((await readRows(P1.db.from('member_pickups').select('member_id').eq('member_id', ids.M1))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('trip_pins').select('pin').eq('trip_id', ids.T1))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('subscriptions').select('id').eq('id', ids.S1))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('ride_shares').select('id').eq('trip_id', ids.T1))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('routines').select('id').eq('id', ids.PR1))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('profile_private').select('full_name').eq('user_id', P1.id))).rows.length, 1);
      assert.equal((await readRows(P1.db.from('reports').select('id').eq('reporter_id', P1.id))).rows.length, 1);
    });
    test('D1 lê a própria rota base, paradas e o grupo', async () => {
      assert.equal((await readRows(D1.db.from('driver_routes').select('id').eq('id', ids.R1))).rows.length, 1);
      assert.equal((await readRows(D1.db.from('driver_route_waypoints').select('id').eq('driver_route_id', ids.R1))).rows.length, 1);
      assert.equal((await readRows(D1.db.from('groups').select('id').eq('id', ids.G1))).rows.length, 1);
      assert.equal((await readRows(D1.db.from('my_driver_ride').select('group_id'))).rows.length, 1);
    });
    test('avaliação legítima (P1 → D1, viagem concluída do grupo) é aceita', () => {
      assert.equal(ratingInsert.error, null, ratingInsert.error?.message);
    });
  });

  // ---------------------------------------------------------------------------
  describe('usuário de fora (X) não lê nada de ninguém', () => {
    const cases: [string, string, () => string, string][] = [
      ['profiles do motorista', 'profiles', () => 'id', 'D1'],
      ['profiles da passageira', 'profiles', () => 'id', 'P1'],
      ['profile_private', 'profile_private', () => 'user_id', 'P1'],
      ['routines (casa/trabalho da passageira)', 'routines', () => 'user_id', 'P1'],
      ['routines (casa/trabalho do motorista)', 'routines', () => 'user_id', 'D1'],
      ['vehicles', 'vehicles', () => 'id', 'V1'],
      ['driver_routes', 'driver_routes', () => 'id', 'R1'],
      ['driver_route_waypoints', 'driver_route_waypoints', () => 'driver_route_id', 'R1'],
      ['groups', 'groups', () => 'id', 'G1'],
      ['group_members', 'group_members', () => 'group_id', 'G1'],
      ['member_pickups', 'member_pickups', () => 'member_id', 'M1'],
      ['subscriptions', 'subscriptions', () => 'id', 'S1'],
      ['trips', 'trips', () => 'id', 'T1'],
      ['trip_pins', 'trip_pins', () => 'trip_id', 'T1'],
      ['trip_events', 'trip_events', () => 'trip_id', 'T1'],
      ['ride_shares', 'ride_shares', () => 'trip_id', 'T1'],
      ['ratings', 'ratings', () => 'trip_id', 'T1'],
      ['reports', 'reports', () => 'reporter_id', 'P1'],
    ];
    const idOf = (k: string) => ({ D1: D1.id, P1: P1.id } as Record<string, string>)[k] ?? ids[k];
    for (const [name, table, col, key] of cases) {
      test(`X não lê ${name}`, async () => {
        const { rows } = await readRows(X.db.from(table).select('*').eq(col(), idOf(key)));
        assert.deepEqual(rows, [], `${table} vazou para usuário de fora`);
      });
    }
    test('X não vê a rotina de ninguém pela view my_routines', async () => {
      const { rows } = await readRows(X.db.from('my_routines').select('*'));
      assert.deepEqual(rows, []);
    });
    test('X não vê a carona de ninguém pela view my_driver_ride', async () => {
      const { rows } = await readRows(X.db.from('my_driver_ride').select('*'));
      assert.deepEqual(rows, []);
    });
    test('X não lista profiles em massa (scraping)', async () => {
      const { rows } = await readRows(X.db.from('profiles').select('id'));
      assert.deepEqual(rows.map((r: any) => r.id), [X.id]);
    });
  });

  // ---------------------------------------------------------------------------
  describe('usuário de fora (X) não escreve nada de ninguém', () => {
    test('não cria rotina em nome de outra pessoa', async () => {
      const r = await writeBlocked(
        X.db
          .from('routines')
          .insert({ user_id: P1.id, role: 'passenger', origin: ewkt(P1_PICKUP), destination: ewkt(P2_PICKUP), days: ['sun'], arrival_earliest: '07:00', arrival_latest: '08:00' })
          .select(),
      );
      assert.ok(r.blocked, r.detail);
    });
    test('não altera nem apaga a rotina da passageira', async () => {
      assert.ok((await writeBlocked(X.db.from('routines').update({ origin_label: 'hackeado' }).eq('id', ids.PR1).select())).blocked);
      assert.ok((await writeBlocked(X.db.from('routines').delete().eq('id', ids.PR1).select())).blocked);
      const { data } = await admin.from('routines').select('origin_label').eq('id', ids.PR1).single();
      assert.notEqual(data.origin_label, 'hackeado');
    });
    test('não cria veículo em nome do motorista nem altera a placa dele', async () => {
      const ins = await writeBlocked(
        X.db.from('vehicles').insert({ owner_id: D1.id, make: 'A', model: 'B', color: 'C', plate: 'ZZZ9Z99', passenger_seats: 4 }).select(),
      );
      assert.ok(ins.blocked, ins.detail);
      assert.ok((await writeBlocked(X.db.from('vehicles').update({ color: 'Rosa' }).eq('id', ids.V1).select())).blocked);
    });
    test('não cria/edita/apaga grupo (só a Edge Function com service_role)', async () => {
      const ins = await writeBlocked(
        X.db
          .from('groups')
          .insert({ driver_id: X.id, vehicle_id: ids.V1, driver_route_id: ids.R1, seats_offered: 4, days: ['sun'], arrival_time: '08:00' })
          .select(),
      );
      assert.ok(ins.blocked, ins.detail);
      assert.ok((await writeBlocked(X.db.from('groups').update({ status: 'open' }).eq('id', ids.G1).select())).blocked);
      assert.ok((await writeBlocked(X.db.from('groups').delete().eq('id', ids.G1).select())).blocked);
      const { data } = await admin.from('groups').select('status').eq('id', ids.G1).single();
      assert.equal(data.status, 'paused');
    });
    test('não entra sozinho num grupo (pular pagamento/match)', async () => {
      const r = await writeBlocked(
        X.db
          .from('group_members')
          .insert({
            group_id: ids.G1,
            passenger_id: X.id,
            status: 'active',
            pickup_order: 8,
            dropoff_order: 9,
            pickup_time: '07:30',
            dropoff_time: '07:55',
            pickup_area: ewkt(P1_PICKUP),
          })
          .select(),
      );
      assert.ok(r.blocked, r.detail);
    });
    test('não cria assinatura "ativa" para si (pular pagamento)', async () => {
      const d = today();
      const r = await writeBlocked(
        X.db
          .from('subscriptions')
          .insert({
            member_id: ids.M1,
            passenger_id: X.id,
            group_id: ids.G1,
            status: 'active',
            period_start: d,
            period_end: addDays(d, 30),
            amount_cents: 1,
            share_cents: 1,
            platform_fee_cents: 0,
            share_per_ride_cents: 0,
            cost_per_km: 0.1,
            rides_planned: 1,
            price_breakdown: {},
          })
          .select(),
      );
      assert.ok(r.blocked, r.detail);
    });
    test('não grava endereço, viagem, PIN, evento, cota, rota ou parada', async () => {
      const attempts: [string, Record<string, unknown>][] = [
        ['member_pickups', { member_id: ids.M1, pickup_point: ewkt(P1_PICKUP), dropoff_point: ewkt(P2_PICKUP), pickup_mode: 'door' }],
        ['trips', { group_id: ids.G1, service_date: addDays(today(), 1), planned_departure: new Date().toISOString(), planned_arrival: new Date().toISOString() }],
        ['trip_pins', { trip_id: ids.T1, passenger_id: X.id, pin: '0000' }],
        ['trip_events', { trip_id: ids.T1, actor_id: X.id, type: 'sos', location: ewkt(P1_PICKUP) }],
        ['ride_shares', { trip_id: ids.T1, subscription_id: ids.S1, passenger_id: X.id, driver_id: D1.id, amount_cents: 1 }],
        ['driver_routes', { driver_id: X.id, routine_id: ids.DR1, path: 'SRID=4326;LINESTRING(-48.7 -27.86, -48.68 -27.74)', distance_m: 1, duration_s: 1 }],
        ['driver_route_waypoints', { driver_route_id: ids.R1, driver_id: X.id, seq: 3, point: ewkt(P1_PICKUP) }],
        ['profiles', { id: crypto.randomUUID(), display_name: 'Fantasma' }],
        ['profile_private', { user_id: P1.id, full_name: 'Sobrescrito' }],
        ['reports', { reporter_id: P1.id, category: 'other', description: 'denúncia forjada em nome de outra pessoa' }],
        ['ratings', { trip_id: ids.T1, rater_id: X.id, ratee_id: D1.id, score: 1 }],
      ];
      const leaks: string[] = [];
      for (const [table, row] of attempts) {
        const r = await writeBlocked(X.db.from(table).insert(row).select());
        if (!r.blocked) leaks.push(`${table}: ${r.detail}`);
      }
      assert.deepEqual(leaks, []);
    });
    test('não altera PIN, perfil nem dados pessoais de outra pessoa', async () => {
      assert.ok((await writeBlocked(X.db.from('trip_pins').update({ verified_at: new Date().toISOString() }).eq('passenger_id', P1.id).select())).blocked);
      assert.ok((await writeBlocked(X.db.from('profiles').update({ display_name: 'Hackeada' }).eq('id', P1.id).select())).blocked);
      assert.ok((await writeBlocked(X.db.from('profile_private').update({ emergency_phone: '+5500000000000' }).eq('user_id', P1.id).select())).blocked);
      assert.ok((await writeBlocked(X.db.from('profiles').delete().eq('id', P1.id).select())).blocked);
      const { data } = await admin.from('profile_private').select('emergency_phone').eq('user_id', P1.id).single();
      assert.equal(data.emergency_phone, '+5548999990000');
    });
  });

  // ---------------------------------------------------------------------------
  describe('colega de grupo (P2)', () => {
    test('vê o grupo, o motorista, o veículo e o cartão público da colega (por desenho)', async () => {
      assert.equal((await readRows(P2.db.from('groups').select('id').eq('id', ids.G1))).rows.length, 1);
      assert.equal((await readRows(P2.db.from('profiles').select('display_name').eq('id', D1.id))).rows.length, 1);
      assert.equal((await readRows(P2.db.from('profiles').select('display_name').eq('id', P1.id))).rows.length, 1);
      assert.equal((await readRows(P2.db.from('vehicles').select('plate').eq('id', ids.V1))).rows.length, 1);
    });
    test('não lê dados pessoais, rotina, endereço exato, assinatura nem cota da colega', async () => {
      const leaks: string[] = [];
      const checks: [string, any][] = [
        ['profile_private', P2.db.from('profile_private').select('*').eq('user_id', P1.id)],
        ['routines', P2.db.from('routines').select('*').eq('user_id', P1.id)],
        ['member_pickups', P2.db.from('member_pickups').select('*').eq('member_id', ids.M1)],
        ['subscriptions', P2.db.from('subscriptions').select('*').eq('id', ids.S1)],
        ['ride_shares', P2.db.from('ride_shares').select('*').eq('passenger_id', P1.id)],
        ['ratings (dadas pela colega)', P2.db.from('ratings').select('*').eq('rater_id', P1.id)],
        ['reports (da colega)', P2.db.from('reports').select('*').eq('reporter_id', P1.id)],
        ['driver_routes (casa do motorista)', P2.db.from('driver_routes').select('*').eq('id', ids.R1)],
        ['driver_route_waypoints', P2.db.from('driver_route_waypoints').select('*').eq('driver_route_id', ids.R1)],
        ['routines do motorista', P2.db.from('routines').select('*').eq('user_id', D1.id)],
      ];
      for (const [name, q] of checks) {
        const { rows } = await readRows(q);
        if (rows.length) leaks.push(name);
      }
      assert.deepEqual(leaks, []);
    });
    test('não lê o PIN da colega (só o próprio)', async () => {
      const { rows } = await readRows(P2.db.from('trip_pins').select('passenger_id, pin').eq('trip_id', ids.T1));
      assert.deepEqual(rows, [{ passenger_id: P2.id, pin: '5678' }]);
    });
    test(
      'protegido (VULN-4; era: colega lê o ponto aproximado de embarque (pickup_area ~150 m da casa) da outra passageira (M6))',
      async () => {
        const { rows } = await readRows(P2.db.from('group_members').select('pickup_area, walk_meters').eq('id', ids.M1));
        const leaked = rows.filter((r: any) => r.pickup_area != null);
        assert.deepEqual(leaked, [], 'pickup_area de outra passageira visível para colega de grupo');
      },
    );
    test(
      'protegido (VULN-5; era: colega lê a localização exata do check-in da outra passageira em trip_events)',
      async () => {
        const { rows } = await readRows(P2.db.from('trip_events').select('member_id, type, location').eq('trip_id', ids.T1));
        const leaked = rows.filter((r: any) => r.member_id !== ids.M2 && r.location != null);
        assert.deepEqual(leaked, [], 'localização de evento de outra passageira visível para colega');
      },
    );
    test('não altera a própria vaga, o próprio PIN, a assinatura nem o endereço por fora da Edge Function', async () => {
      const leaks: string[] = [];
      const tries: [string, any][] = [
        ['group_members.status', P2.db.from('group_members').update({ status: 'active', pickup_order: 0 }).eq('id', ids.M2).select()],
        ['trip_pins.verified_at (auto check-in)', P2.db.from('trip_pins').update({ verified_at: new Date().toISOString(), failed_tries: 0 }).eq('passenger_id', P2.id).select()],
        ['member_pickups', P2.db.from('member_pickups').update({ pickup_label: 'x' }).eq('member_id', ids.M2).select()],
        ['subscriptions da colega', P2.db.from('subscriptions').update({ status: 'canceled' }).eq('id', ids.S1).select()],
        ['trips.status', P2.db.from('trips').update({ status: 'canceled' }).eq('id', ids.T1).select()],
        ['group_members (sair tirando a colega)', P2.db.from('group_members').update({ status: 'removed' }).eq('id', ids.M1).select()],
      ];
      for (const [name, q] of tries) {
        const r = await writeBlocked(q);
        if (!r.blocked) leaks.push(`${name}: ${r.detail}`);
      }
      assert.deepEqual(leaks, []);
    });
  });

  // ---------------------------------------------------------------------------
  describe('motorista do grupo (D1)', () => {
    test('nunca lê o PIN dos passageiros', async () => {
      const { rows } = await readRows(D1.db.from('trip_pins').select('*').eq('trip_id', ids.T1));
      assert.deepEqual(rows, []);
    });
    test('não lê rotina (casa/trabalho) nem dados pessoais da passageira', async () => {
      assert.deepEqual((await readRows(D1.db.from('routines').select('*').eq('user_id', P1.id))).rows, []);
      assert.deepEqual((await readRows(D1.db.from('profile_private').select('*').eq('user_id', P1.id))).rows, []);
    });
    test('sem assinatura ativa, não lê o endereço exato (member_pickups) da passageira', async () => {
      const { rows } = await readRows(D1.db.from('member_pickups').select('*').eq('member_id', ids.M1));
      assert.deepEqual(rows, []);
    });
    test('com assinatura ativa e vigente, lê o ponto de embarque (por desenho — ver M5 no relatório)', async () => {
      await admin.from('subscriptions').update({ status: 'active' }).eq('id', ids.S1);
      try {
        const { rows } = await readRows(D1.db.from('member_pickups').select('member_id, pickup_mode').eq('member_id', ids.M1));
        assert.equal(rows.length, 1);
      } finally {
        await admin.from('subscriptions').update({ status: 'pending' }).eq('id', ids.S1);
      }
    });
    test('não lê as avaliações que recebeu (anti-retaliação)', async () => {
      const { rows } = await readRows(D1.db.from('ratings').select('*').eq('ratee_id', D1.id));
      assert.deepEqual(rows, []);
    });
    test('não lê a denúncia feita contra ele', async () => {
      const { rows } = await readRows(D1.db.from('reports').select('*').eq('reported_id', D1.id));
      assert.deepEqual(rows, []);
    });
    test('não mexe no grupo, nos membros, na assinatura, na cota nem na viagem pelo PostgREST', async () => {
      const leaks: string[] = [];
      const tries: [string, any][] = [
        ['groups.seats_offered', D1.db.from('groups').update({ seats_offered: 6, status: 'open' }).eq('id', ids.G1).select()],
        ['group_members.status', D1.db.from('group_members').update({ status: 'removed' }).eq('id', ids.M1).select()],
        ['subscriptions.status', D1.db.from('subscriptions').update({ status: 'active' }).eq('id', ids.S1).select()],
        ['ride_shares.status (liberar repasse)', D1.db.from('ride_shares').update({ status: 'released' }).eq('trip_id', ids.T1).select()],
        ['trips.status', D1.db.from('trips').update({ status: 'in_progress' }).eq('id', ids.T1).select()],
        ['trip_pins (ler via update returning)', D1.db.from('trip_pins').update({ failed_tries: 0 }).eq('trip_id', ids.T1).select()],
        [
          'group_members.insert (colocar alguém no carro)',
          D1.db
            .from('group_members')
            .insert({ group_id: ids.G1, passenger_id: X.id, status: 'active', pickup_order: 8, dropoff_order: 9, pickup_time: '07:30', dropoff_time: '07:55', pickup_area: ewkt(P1_PICKUP) })
            .select(),
        ],
        ['trip_events.insert (check-in forjado)', D1.db.from('trip_events').insert({ trip_id: ids.T1, member_id: ids.M1, actor_id: D1.id, type: 'check_in' }).select()],
      ];
      for (const [name, q] of tries) {
        const r = await writeBlocked(q);
        if (!r.blocked) leaks.push(`${name}: ${r.detail}`);
      }
      assert.deepEqual(leaks, []);
    });
  });

  // ---------------------------------------------------------------------------
  describe('ex-membro perde o acesso na hora (M8)', () => {
    before(async () => {
      await admin.from('group_members').update({ status: 'left', left_at: new Date().toISOString() }).eq('id', ids.M2);
    });
    after(async () => {
      await admin.from('group_members').update({ status: 'active', left_at: null }).eq('id', ids.M2);
    });
    test('P2 (saiu) não vê mais grupo, motorista, colega, veículo, viagens nem eventos', async () => {
      const leaks: string[] = [];
      const checks: [string, any][] = [
        ['groups', P2.db.from('groups').select('id').eq('id', ids.G1)],
        ['profiles do motorista', P2.db.from('profiles').select('id').eq('id', D1.id)],
        ['profiles da colega', P2.db.from('profiles').select('id').eq('id', P1.id)],
        ['vehicles', P2.db.from('vehicles').select('id').eq('id', ids.V1)],
        ['trips', P2.db.from('trips').select('id').eq('id', ids.T1)],
        ['trip_events', P2.db.from('trip_events').select('id').eq('trip_id', ids.T1)],
      ];
      for (const [name, q] of checks) if ((await readRows(q)).rows.length) leaks.push(name);
      assert.deepEqual(leaks, []);
      const { rows } = await readRows(P2.db.from('group_members').select('id, passenger_id').eq('group_id', ids.G1));
      assert.deepEqual(rows.map((r: any) => r.passenger_id), [P2.id], 'ex-membro ainda vê outros membros');
    });
  });

  // ---------------------------------------------------------------------------
  describe('campos que o cliente não deveria controlar (mass assignment)', () => {
    test('não promove a si mesmo a verificado nem altera a própria nota', async () => {
      for (const patch of [{ verification_status: 'verified' }, { rating_avg: 5 }, { rating_count: 9999 }, { created_at: '2000-01-01T00:00:00Z' }]) {
        const r = await writeBlocked(P1.db.from('profiles').update(patch).eq('id', P1.id).select());
        assert.ok(r.blocked, `${JSON.stringify(patch)}: ${r.detail}`);
      }
      const { data } = await admin.from('profiles').select('verification_status, rating_count').eq('id', P1.id).single();
      assert.equal(data.verification_status, 'pending');
    });
    test('avaliação: não avalia quem não estava na viagem, não avalia em nome de outro, não edita nota', async () => {
      const a = await writeBlocked(P1.db.from('ratings').insert({ trip_id: ids.T1, rater_id: P1.id, ratee_id: X.id, score: 1 }).select());
      assert.ok(a.blocked, `avaliou quem não estava no grupo: ${a.detail}`);
      const b = await writeBlocked(P1.db.from('ratings').insert({ trip_id: ids.T1, rater_id: P2.id, ratee_id: D1.id, score: 1 }).select());
      assert.ok(b.blocked, `avaliou em nome de outro: ${b.detail}`);
      const c = await writeBlocked(P1.db.from('ratings').update({ score: 1 }).eq('rater_id', P1.id).select());
      assert.ok(c.blocked, `editou nota já dada: ${c.detail}`);
      const d = await writeBlocked(P1.db.from('ratings').insert({ trip_id: ids.T1, rater_id: P1.id, ratee_id: D1.id, score: 1 }).select());
      assert.ok(d.blocked, `avaliou duas vezes a mesma viagem: ${d.detail}`);
    });
    test(
      'protegido (VULN-9; era: denunciante cria denúncia já "resolvida", com resolução escrita por ele)',
      async () => {
        const { data, error } = await P1.db
          .from('reports')
          .insert({ reporter_id: P1.id, category: 'other', description: 'teste de mass assignment', status: 'resolved', resolution: 'arquivada pelo próprio usuário' })
          .select('status, resolution')
          .maybeSingle();
        assert.ok(error || (data.status === 'open' && data.resolution == null), `denúncia criada com status=${data?.status}`);
      },
    );
    test(
      'protegido (VULN-10; era: usuário grava o próprio document_hash (hash de CPF anti-duplicidade) direto pelo PostgREST)',
      async () => {
        const r = await writeBlocked(P2.db.from('profile_private').insert({ user_id: P2.id, full_name: 'Pedro Paiva', document_hash: 'hash-escolhido-pelo-cliente' }).select());
        assert.ok(r.blocked, `document_hash aceito do cliente: ${r.detail}`);
      },
    );
    test(
      'protegido (VULN-11; era: avatar_url aceita qualquer URL/esquema (javascript:, rastreador externo))',
      async () => {
        // 0006: a coluna virou avatar_path e só aceita um arquivo na pasta do próprio usuário.
        for (const bad of ['javascript:alert(document.cookie)', 'https://rastreador.example/p.gif', `${D1.id}/aaaaaaaa.jpg`]) {
          const r = await writeBlocked(P2.db.from('profiles').update({ avatar_path: bad }).eq('id', P2.id).select());
          assert.ok(r.blocked, `avatar_path arbitrário aceito (${bad}): ${r.detail}`);
        }
      },
    );
  });
});
