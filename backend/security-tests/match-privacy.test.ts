// Privacidade da resposta do `match-search` (docs/seguranca/lgpd-privacidade.md, M1, M2, M4, M6):
// nada de coordenadas/nomes/ids de outros passageiros, nada do telefone/e-mail/placa do
// motorista, nada da casa/trabalho/paradas do motorista, prévia da rota sem ~500 m nas pontas.
//
// Cenário: motorista de teste publica pela própria Edge Function (com uma parada no meio,
// ex.: escola do filho); um passageiro "antigo" é colocado no grupo com service_role (com
// endereço exato fora da rota); a passageira atacante cadastra a rotina direto pelo
// PostgREST (como o app faz) e busca.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  AREA,
  adminClient,
  allCoordinates,
  allKeys,
  callFunction,
  ewkt,
  extrapolate,
  fnSkip,
  haversine,
  loadEnv,
  randomPlate,
  rideBody,
  seedMember,
  userPool,
  type LatLng,
  type TestUser,
} from './helpers.ts';

const env = await loadEnv();
const skip = fnSkip(env);

/** Passageiro já no grupo: mora ~350 m fora da linha da rota. */
const MEMBER_PICKUP = { lat: -27.8, lng: -48.6735 };
const MEMBER_DROPOFF = { lat: -27.745, lng: -48.676 };
/** Rotina da atacante: no trecho parada → destino. */
const ATTACKER_ORIGIN = { lat: -27.785, lng: -48.668 };
const ATTACKER_DEST = { lat: -27.746, lng: -48.6795 };

const FORBIDDEN_KEYS = [
  'phone', 'email', 'plate', 'members', 'passengerId', 'passenger_id', 'memberId', 'member_id', 'routeLine', 'route_line',
  'origin', 'destination', 'stops', 'waypoints', 'label', 'origin_label', 'destination_label', 'pickup_area', 'full_name',
  'document_hash', 'emergency_phone', 'routineId', 'routine_id', 'window',
];

async function searchFor(user: TestUser, groupId: string, body: Record<string, unknown> = {}) {
  const r = await callFunction(env, 'match-search', { token: user.token, body });
  const match = r.json?.matches?.find((m: any) => m.groupId === groupId);
  return { r, match };
}

describe('match-search — privacidade da resposta', { skip }, () => {
  const pool = userPool(env);
  let driver: TestUser, member: TestUser, attacker: TestUser;
  let groupId: string;
  let plate: string;
  let res: { r: any; match: any };

  before(async () => {
    [driver, member, attacker] = await Promise.all([
      pool.create('mpMotorista', 'Roberto Carlos Braga'),
      pool.create('mpMembro', 'Joana Segredo'),
      pool.create('mpAtacante', 'Ana T.'),
    ]);
    plate = randomPlate();
    const pub = await callFunction(env, 'ride-publish', { token: driver.token, body: rideBody({}, plate) });
    if (pub.status !== 200) throw new Error(`preparo: ride-publish ${pub.status} ${pub.text}`);
    groupId = pub.json.ride.group_id;
    await seedMember(env, groupId, member.id, { pickup: MEMBER_PICKUP, dropoff: MEMBER_DROPOFF, order: 0 });
    const ins = await attacker.db.from('routines').insert({
      user_id: attacker.id,
      role: 'passenger',
      origin: ewkt(ATTACKER_ORIGIN),
      destination: ewkt(ATTACKER_DEST),
      days: [...AREA.days],
      arrival_earliest: '07:50',
      arrival_latest: '08:10',
    });
    if (ins.error) throw new Error(`preparo: rotina ${ins.error.message}`);
    res = await searchFor(attacker, groupId);
  });
  after(async () => {
    if (!skip) await pool.cleanup();
  });

  test('pré-condição: a busca encontra o grupo de teste', () => {
    assert.equal(res.r.status, 200, res.r.text);
    assert.ok(res.match, `grupo de teste fora do resultado: ${res.r.text.slice(0, 400)}`);
  });

  test('a resposta não tem campos sensíveis (telefone, placa, membros, pontas da rota, rótulos...)', () => {
    const keys = allKeys(res.r.json);
    assert.deepEqual(FORBIDDEN_KEYS.filter((k) => keys.has(k)), []);
  });

  test('a resposta não cita ids, nome, e-mail do outro passageiro nem e-mail/placa/endereços do motorista', () => {
    const text = res.r.text;
    const secrets = [member.id, 'Joana', member.email, driver.email, plate, 'Casa do motorista', 'Trabalho do motorista', 'Escola do filho', 'Rua do Passageiro'];
    assert.deepEqual(secrets.filter((s) => text.includes(s)), []);
  });

  test('nenhuma coordenada da resposta fica a < 30 m da casa/trabalho do outro passageiro', () => {
    const near = allCoordinates(res.r.json).filter((c) => haversine(c, MEMBER_PICKUP) < 30 || haversine(c, MEMBER_DROPOFF) < 30);
    assert.deepEqual(near, []);
  });

  test('a linha do tempo só traz horário, tipo e "sou eu" (nada de onde ficam as paradas dos outros)', () => {
    for (const item of res.match.timeline) {
      assert.deepEqual(Object.keys(item).sort(), ['kind', 'me', 'time']);
    }
  });

  test('routePreview: todos os pontos a ≥ 450 m da casa e do trabalho do motorista (M2)', () => {
    const pts: LatLng[] = res.match.routePreview;
    assert.ok(pts.length >= 2, 'sem prévia da rota');
    const close = pts.filter((p) => haversine(p, AREA.driverOrigin) < 450 || haversine(p, AREA.driverDestination) < 450);
    assert.deepEqual(close, []);
  });

  test(
    'protegido (VULN-1; era: routePreview expõe a parada intermediária exata do motorista (ex.: escola do filho))',
    () => {
      const pts: LatLng[] = res.match.routePreview;
      const d = Math.min(...pts.map((p) => haversine(p, AREA.driverStop)));
      assert.ok(d > 150, `há um vértice da prévia a ${d.toFixed(1)} m da parada do motorista`);
    },
  );

  test(
    'protegido (VULN-2; era: a casa e o trabalho do motorista são reconstruídos prolongando a prévia em 500 m (corte em linha reta))',
    () => {
      const pts: LatLng[] = res.match.routePreview;
      const home = extrapolate(pts[0], pts[1], -500);
      const work = extrapolate(pts[pts.length - 1], pts[pts.length - 2], -500);
      const dh = haversine(home, AREA.driverOrigin);
      const dw = haversine(work, AREA.driverDestination);
      assert.ok(dh > 250 && dw > 250, `casa reconstruída a ${dh.toFixed(0)} m, trabalho a ${dw.toFixed(0)} m do real`);
    },
  );

  test(
    'protegido (VULN-11; era: o nome completo do motorista vai na resposta (M1 pede só primeiro nome + inicial))',
    () => {
      assert.match(res.match.driver.displayName, /^\S+( \S\.)?$/, `displayName = "${res.match.driver.displayName}"`);
    },
  );

  test(
    'VULN: caminhada e horários vão exatos (T4 pede faixas de 100 m e múltiplos de 5 min contra triangulação)',
    { todo: 'VULN-15' },
    () => {
      const m = res.match;
      const minutes = [m.driverDeparture, ...m.timeline.map((x: any) => x.time)].map((t: string) => Number(t.slice(3, 5)));
      assert.equal(m.walkMeters % 100, 0, `walkMeters = ${m.walkMeters}`);
      assert.deepEqual(minutes.filter((x) => x % 5 !== 0), [], `horários: ${m.timeline.map((x: any) => x.time).join(', ')}`);
    },
  );

  test('limit gigante é limitado a 20 resultados', async () => {
    const r = await callFunction(env, 'match-search', { token: attacker.token, body: { limit: 100000 } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.matches.length <= 20);
  });

  test(
    'VULN: passageira sem verificação de identidade busca normalmente (M4 exige conta verificada)',
    { todo: 'VULN-6' },
    async () => {
      const { data } = await adminClient(env).from('profiles').select('verification_status').eq('id', attacker.id).single();
      assert.equal(data.verification_status, 'pending');
      assert.notEqual(res.r.status, 200, 'busca liberada para conta não verificada');
    },
  );

  test(
    'VULN: sem limite de frequência — 25 buscas seguidas da mesma conta passam todas (T4 anti-scraping)',
    { todo: 'VULN-6' },
    async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 25; i++) statuses.push((await callFunction(env, 'match-search', { token: attacker.token, body: {} })).status);
      assert.ok(statuses.some((s) => s === 429), `status: ${[...new Set(statuses)].join(', ')}`);
    },
  );
});

// Mesmo ataque nos dados do seed (Marina: Carvoeira → Sapiens Parque), só leitura.
describe('match-search — rota de um motorista do seed', { skip }, () => {
  const pool = userPool(env);
  const MARINA_HOME = { lat: -27.602, lng: -48.5262 };
  const MARINA_WORK = { lat: -27.4372, lng: -48.4875 };
  const LUCAS_HOME = { lat: -27.5893, lng: -48.518 };
  let r: any;
  let match: any;

  before(async () => {
    const p = await pool.create('mpSeed', 'Bia S.');
    const ins = await p.db.from('routines').insert({
      user_id: p.id,
      role: 'passenger',
      origin: ewkt({ lat: -27.5852, lng: -48.5065 }),
      destination: ewkt({ lat: -27.44, lng: -48.489 }),
      days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      arrival_earliest: '07:45',
      arrival_latest: '08:05',
    });
    if (ins.error) throw new Error(ins.error.message);
    ({ r, match } = await searchFor(p, '55555555-0000-4000-8000-000000000001'));
  });
  after(async () => {
    if (!skip) await pool.cleanup();
  });

  test('não expõe a casa do passageiro do seed (Lucas) e a prévia fica a ≥ 450 m das pontas', (t) => {
    if (!match) return t.skip(`grupo da Marina fora do resultado agora (status ${r.status}) — talvez pausado por outro teste`);
    assert.deepEqual(allCoordinates(r.json).filter((c) => haversine(c, LUCAS_HOME) < 30), []);
    const pts: LatLng[] = match.routePreview;
    assert.deepEqual(pts.filter((p) => haversine(p, MARINA_HOME) < 450 || haversine(p, MARINA_WORK) < 450), []);
  });

  test('protegido (VULN-2): casa da Marina não sai prolongando a prévia', (t) => {
    if (!match) return t.skip('grupo da Marina fora do resultado agora');
    const pts: LatLng[] = match.routePreview;
    const d = haversine(extrapolate(pts[0], pts[1], -500), MARINA_HOME);
    assert.ok(d > 250, `casa reconstruída a ${d.toFixed(0)} m da real`);
  });
});
