// Utilitários dos testes de segurança do Click.
//
// * O ATACANTE usa sempre a chave publicável + o JWT de um usuário comum (ou nenhum JWT,
//   no caso do `anon`). A chave secreta/service_role só aparece aqui, no PREPARO e na
//   LIMPEZA dos dados de teste — nunca dentro de um teste como "atacante".
// * Usuários de teste são criados pela API admin com celular +55489937xxxxx e senha
//   aleatória: não usamos os celulares de teste (5548991111111 etc.) para não brigar com
//   os testes funcionais que rodam ao mesmo tempo (limite de 1 SMS a cada 5 s por número).
// * Grupos de teste ficam numa área sem motoristas do seed (sul de Palhoça) e só no
//   domingo: nunca aparecem na busca de quem testa de segunda a sexta.
// * Tudo o que é criado é apagado no `after` de cada arquivo (e sobras de execuções
//   interrompidas são apagadas no começo — `purgeLeftovers`).
import { execSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// supabase-js já está instalado no app: reaproveitamos (sem dependência nova).
const requireFromApp = createRequire(new URL('../../app/package.json', import.meta.url));
const { createClient } = requireFromApp('@supabase/supabase-js');

export type Client = any; // SupabaseClient (sem checagem de tipos: rodamos com --experimental-strip-types)

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..');
export const BACKEND = join(REPO, 'backend');

export const API_URL = (process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
export const FUNCTIONS_URL = `${API_URL}/functions/v1`;
export const TEST_EMAIL_DOMAIN = 'click.test';
export const TEST_EMAIL_PREFIX = 'sec-';
/** Celulares fictícios usados só no teste de cadastro sem OTP (sem "+": como o Auth guarda). */
export const SIGNUP_TEST_PHONE_PREFIX = '55489939';
/**
 * Celulares fictícios dos usuários de teste (criados pela API admin, já confirmados, login
 * por senha). Sem SMS: o provedor de e-mail fica desligado (VULN-3), então não dá para usar e-mail.
 */
export const TEST_USER_PHONE_PREFIX = '55489937';

// ---------------------------------------------------------------------------
// Chaves
// ---------------------------------------------------------------------------
function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

let statusCache: Record<string, string> | null = null;
/** `npx supabase status -o env` (só para preparo/limpeza: traz a chave secreta). */
function supabaseStatus(): Record<string, string> {
  if (statusCache) return statusCache;
  statusCache = {};
  try {
    const out = execSync('npx supabase status -o env', {
      cwd: BACKEND,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 60_000,
      shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh',
    }).toString();
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)="?([^"]*)"?$/);
      if (m) statusCache[m[1]] = m[2];
    }
  } catch {
    // CLI indisponível: as chaves podem vir por variável de ambiente.
  }
  return statusCache;
}

export function keys() {
  const appEnv = readEnvFile(join(REPO, 'app', '.env.local'));
  const publishable =
    process.env.SUPABASE_PUBLISHABLE_KEY ?? appEnv.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? supabaseStatus().PUBLISHABLE_KEY ?? '';
  const service =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    supabaseStatus().SECRET_KEY ??
    supabaseStatus().SERVICE_ROLE_KEY ??
    '';
  const anonJwt = process.env.SUPABASE_ANON_KEY ?? supabaseStatus().ANON_KEY ?? '';
  const jwtSecret = process.env.SUPABASE_JWT_SECRET ?? supabaseStatus().JWT_SECRET ?? '';
  return { publishable, service, anonJwt, jwtSecret };
}

// ---------------------------------------------------------------------------
// Ambiente no ar?
// ---------------------------------------------------------------------------
export type Env = {
  /** Mensagem de skip (string) ou false quando dá para rodar. */
  skip: string | false;
  publishable: string;
  service: string;
  anonJwt: string;
  jwtSecret: string;
  functionsUp: boolean;
};

async function reachable(url: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch {
    return null;
  }
}

let envPromise: Promise<Env> | null = null;
export function loadEnv(): Promise<Env> {
  envPromise ??= (async () => {
    const health = await reachable(`${API_URL}/auth/v1/health`);
    if (!health) {
      return {
        skip: `API local do Supabase fora do ar (${API_URL}). Rode "cd backend; npx supabase start".`,
        publishable: '', service: '', anonJwt: '', jwtSecret: '', functionsUp: false,
      };
    }
    const k = keys();
    if (!k.publishable || !k.service) {
      return {
        skip: 'Chaves não encontradas: defina SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY (ou deixe o "npx supabase status" funcionar).',
        ...k, functionsUp: false,
      };
    }
    const fn = await reachable(`${FUNCTIONS_URL}/match-search`, { method: 'OPTIONS' });
    return { skip: false, ...k, functionsUp: !!fn && fn.status < 500 };
  })();
  return envPromise;
}

/** Skip para testes que dependem das Edge Functions. */
export function fnSkip(env: Env): string | false {
  if (env.skip) return env.skip;
  return env.functionsUp ? false : 'Edge Functions fora do ar (docker start supabase_edge_runtime_click).';
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------
const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Cliente anônimo (só a chave publicável) — o que qualquer pessoa extrai do app. */
export function anonClient(env: Env): Client {
  return createClient(API_URL, env.publishable, noSession);
}

/** Cliente service_role — SÓ preparo/limpeza. */
export function adminClient(env: Env): Client {
  return createClient(API_URL, env.service, noSession);
}

export type TestUser = {
  id: string;
  email: string;
  label: string;
  token: string;
  db: Client;
};

/** Cria um usuário confirmado pela API admin e faz login por senha (cliente do "atacante"). */
export async function createUser(env: Env, label: string, displayName = label): Promise<TestUser> {
  const admin = adminClient(env);
  const phone = `+${TEST_USER_PHONE_PREFIX}${randomBytes(4).readUInt32BE(0).toString().slice(-5).padStart(5, '0')}`;
  const password = randomBytes(18).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({
    phone,
    password,
    phone_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) throw new Error(`createUser(${label}): ${error.message}`);
  const db = createClient(API_URL, env.publishable, noSession);
  const { data: s, error: sErr } = await db.auth.signInWithPassword({ phone, password });
  if (sErr) throw new Error(`login(${label}): ${sErr.message}`);
  // `email` guarda o contato do usuário (aqui, o celular): os testes procuram ele vazando na resposta.
  return { id: data.user.id, email: phone, label, token: s.session.access_token, db };
}

/** Apaga tudo o que pertence aos usuários de teste, na ordem das FKs, e os próprios usuários. */
export async function cleanupUsers(env: Env, userIds: string[]) {
  if (!userIds.length) return;
  const admin = adminClient(env);
  const del = async (table: string, col: string, ids: string[]) => {
    if (!ids.length) return;
    const { error } = await admin.from(table).delete().in(col, ids);
    if (error) console.warn(`[limpeza] ${table}.${col}: ${error.message}`);
  };
  const { data: groups } = await admin.from('groups').select('id').in('driver_id', userIds);
  const groupIds: string[] = (groups ?? []).map((g: { id: string }) => g.id);
  await del('ride_shares', 'driver_id', userIds);
  await del('ride_shares', 'passenger_id', userIds);
  await del('subscriptions', 'passenger_id', userIds);
  await del('subscriptions', 'group_id', groupIds);
  await del('reports', 'reporter_id', userIds);
  await del('groups', 'id', groupIds); // cascata: group_members, member_pickups, trips, trip_pins, trip_events, ratings
  await del('group_members', 'passenger_id', userIds);
  for (const id of userIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && !/not found/i.test(error.message)) console.warn(`[limpeza] deleteUser ${id}: ${error.message}`);
  }
}

/**
 * Apaga usuários `sec-*@click.test` (e celulares +5548993xxxxx criados pelo teste de
 * cadastro) que sobraram de execuções interrompidas. Só os criados há mais de
 * `olderThanMinutes`, para não apagar usuários de outro arquivo rodando em paralelo.
 */
export async function purgeLeftovers(env: Env, olderThanMinutes = 30) {
  const admin = adminClient(env);
  const ids: string[] = [];
  const cutoff = Date.now() - olderThanMinutes * 60_000;
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      const ours =
        (u.email?.startsWith(TEST_EMAIL_PREFIX) && u.email.endsWith(`@${TEST_EMAIL_DOMAIN}`)) ||
        (typeof u.phone === 'string' &&
          (u.phone.startsWith(SIGNUP_TEST_PHONE_PREFIX) || u.phone.startsWith(TEST_USER_PHONE_PREFIX)));
      if (ours && new Date(u.created_at).getTime() < cutoff) ids.push(u.id);
    }
    if (data.users.length < 200) break;
  }
  await cleanupUsers(env, ids);
}

/** Registro de usuários criados num arquivo de teste, para limpar no `after`. */
export function userPool(env: Env) {
  const created: TestUser[] = [];
  return {
    created,
    async create(label: string, displayName?: string) {
      const u = await createUser(env, label, displayName);
      created.push(u);
      return u;
    },
    track(id: string) {
      created.push({ id } as TestUser);
    },
    async cleanup() {
      await cleanupUsers(env, created.map((u) => u.id));
    },
  };
}

// ---------------------------------------------------------------------------
// Geografia
// ---------------------------------------------------------------------------
export type LatLng = { lat: number; lng: number };
export const ewkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
export const lineEwkt = (pts: LatLng[]) => `SRID=4326;LINESTRING(${pts.map((p) => `${p.lng} ${p.lat}`).join(', ')})`;

export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Ponto a `meters` de `from`, na direção de `from` → `toward` (aprox. plana, ok para < 5 km). */
export function extrapolate(from: LatLng, toward: LatLng, meters: number): LatLng {
  const d = haversine(from, toward);
  const t = meters / d;
  return { lat: from.lat + (toward.lat - from.lat) * t, lng: from.lng + (toward.lng - from.lng) * t };
}

/** Todos os objetos {lat, lng} e pares [lng, lat] numéricos dentro de um JSON qualquer. */
export function allCoordinates(value: unknown, out: LatLng[] = []): LatLng[] {
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every((v) => typeof v === 'number') && Math.abs(value[1]) <= 90) {
      out.push({ lng: value[0], lat: value[1] });
    }
    for (const v of value) allCoordinates(v, out);
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.lat === 'number' && typeof o.lng === 'number') out.push({ lat: o.lat, lng: o.lng });
    for (const v of Object.values(o)) allCoordinates(v, out);
  }
  return out;
}

/** Todas as chaves (em qualquer nível) de um JSON. */
export function allKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) allKeys(v, out);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// HTTP cru (Edge Functions e PostgREST sem supabase-js)
// ---------------------------------------------------------------------------
export async function callFunction(
  env: Env,
  name: string,
  opts: { token?: string | null; body?: unknown; rawBody?: string; method?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { apikey: env.publishable, ...(opts.headers ?? {}) };
  if (opts.token !== null && opts.token !== undefined) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) body = JSON.stringify(opts.body);
  if (body !== undefined) headers['Content-Type'] ??= 'application/json';
  const res = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: opts.method ?? 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* corpo não-JSON */
  }
  return { status: res.status, headers: res.headers, text, json };
}

// ---------------------------------------------------------------------------
// JWT (para forjar tokens inválidos/expirados)
// ---------------------------------------------------------------------------
const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url');

export function signHs256(payload: Record<string, unknown>, secret: string): string {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

export function unsignedJwt(payload: Record<string, unknown>): string {
  return `${b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.`;
}

export function decodeJwt(token: string): Record<string, any> {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
}

// ---------------------------------------------------------------------------
// Cenário de teste: área isolada (sul de Palhoça), só domingo.
// ---------------------------------------------------------------------------
export const AREA = {
  driverOrigin: { lat: -27.86, lng: -48.7 },
  /** Parada intermediária do motorista (fora da linha reta origem → destino). */
  driverStop: { lat: -27.82, lng: -48.655 },
  driverDestination: { lat: -27.74, lng: -48.68 },
  days: ['sun'],
  arrival: '08:00',
} as const;

/** Corpo válido do ride-publish (o que o app manda). */
export function rideBody(overrides: Record<string, unknown> = {}, plate = randomPlate()) {
  return {
    ride: {
      origin: { ...AREA.driverOrigin, label: 'Casa do motorista (teste de segurança)' },
      destination: { ...AREA.driverDestination, label: 'Trabalho do motorista (teste de segurança)' },
      stops: [{ ...AREA.driverStop, label: 'Escola do filho (teste de segurança)' }],
      days: [...AREA.days],
      arrival: AREA.arrival,
      seats: 3,
      maxStops: 3,
      maxDetourMinutes: 15,
      vehicle: { make: 'Fiat', model: 'Uno', color: 'Preto', plate, kmPerLiter: 12 },
      ...overrides,
    },
  };
}

/** Placa Mercosul aleatória que começa com "ZZ" (fora das placas do seed). */
export function randomPlate(): string {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const r = (s: string) => s[Math.floor(Math.random() * s.length)];
  return `ZZ${r(L)}${r('0123456789')}${r(L)}${r('0123456789')}${r('0123456789')}`;
}

/**
 * Monta, com service_role, um grupo completo de um motorista de teste:
 * veículo, rotina, rota base, parada, grupo (status escolhido) — sem passar pela
 * Edge Function. Útil para testes de RLS que precisam de linhas conhecidas.
 */
export async function seedGroup(
  env: Env,
  driverId: string,
  opts: { status?: 'open' | 'full' | 'paused' | 'closed'; plate?: string } = {},
) {
  const admin = adminClient(env);
  const must = <T>(r: { data: T; error: any }, what: string): T => {
    if (r.error) throw new Error(`seedGroup ${what}: ${r.error.message}`);
    return r.data;
  };
  const vehicle: any = must(
    await admin
      .from('vehicles')
      .insert({ owner_id: driverId, make: 'Fiat', model: 'Uno', color: 'Preto', plate: opts.plate ?? randomPlate(), passenger_seats: 4 })
      .select('id, plate')
      .single(),
    'vehicle',
  );
  const routine: any = must(
    await admin
      .from('routines')
      .insert({
        user_id: driverId,
        role: 'driver',
        origin: ewkt(AREA.driverOrigin),
        destination: ewkt(AREA.driverDestination),
        origin_label: 'Rua Secreta, 1',
        destination_label: 'Empresa Secreta',
        days: AREA.days,
        arrival_earliest: AREA.arrival,
        arrival_latest: AREA.arrival,
      })
      .select('id')
      .single(),
    'routine',
  );
  const route: any = must(
    await admin
      .from('driver_routes')
      .insert({
        driver_id: driverId,
        routine_id: routine.id,
        path: lineEwkt([AREA.driverOrigin, AREA.driverStop, AREA.driverDestination]),
        distance_m: 15000,
        duration_s: 1500,
        source: 'haversine',
      })
      .select('id')
      .single(),
    'driver_route',
  );
  must(
    await admin
      .from('driver_route_waypoints')
      .insert({ driver_route_id: route.id, driver_id: driverId, seq: 1, point: ewkt(AREA.driverStop), label: 'Escola do filho' }),
    'waypoint',
  );
  const group: any = must(
    await admin
      .from('groups')
      .insert({
        driver_id: driverId,
        vehicle_id: vehicle.id,
        driver_route_id: route.id,
        seats_offered: 4,
        days: AREA.days,
        arrival_time: AREA.arrival,
        status: opts.status ?? 'paused',
      })
      .select('id')
      .single(),
    'group',
  );
  return { vehicleId: vehicle.id as string, plate: vehicle.plate as string, routineId: routine.id as string, routeId: route.id as string, groupId: group.id as string };
}

/** Coloca um passageiro no grupo (service_role), com endereço exato em member_pickups. */
export async function seedMember(
  env: Env,
  groupId: string,
  passengerId: string,
  opts: { pickup: LatLng; dropoff: LatLng; order: number; status?: string; withRoutine?: boolean },
) {
  const admin = adminClient(env);
  let routineId: string | null = null;
  if (opts.withRoutine !== false) {
    const r = await admin
      .from('routines')
      .insert({
        user_id: passengerId,
        role: 'passenger',
        origin: ewkt(opts.pickup),
        destination: ewkt(opts.dropoff),
        origin_label: 'Casa do passageiro (teste)',
        destination_label: 'Trabalho do passageiro (teste)',
        days: AREA.days,
        arrival_earliest: '07:45',
        arrival_latest: '08:15',
      })
      .select('id')
      .single();
    if (r.error) throw new Error(`seedMember routine: ${r.error.message}`);
    routineId = r.data.id;
  }
  const area = { lat: Math.round(opts.pickup.lat / 0.0015) * 0.0015, lng: Math.round(opts.pickup.lng / 0.0015) * 0.0015 };
  const m = await admin
    .from('group_members')
    .insert({
      group_id: groupId,
      passenger_id: passengerId,
      routine_id: routineId,
      status: opts.status ?? 'active',
      pickup_order: opts.order * 2,
      dropoff_order: opts.order * 2 + 1,
      pickup_time: '07:30',
      dropoff_time: '07:55',
      pickup_area: ewkt(area),
      walk_meters: 0,
    })
    .select('id')
    .single();
  if (m.error) throw new Error(`seedMember member: ${m.error.message}`);
  const p = await admin.from('member_pickups').insert({
    member_id: m.data.id,
    pickup_point: ewkt(opts.pickup),
    pickup_label: 'Rua do Passageiro, 42 (porta de casa)',
    dropoff_point: ewkt(opts.dropoff),
    dropoff_label: 'Trabalho do passageiro',
    pickup_mode: 'door',
  });
  if (p.error) throw new Error(`seedMember pickups: ${p.error.message}`);
  return { memberId: m.data.id as string, routineId };
}

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Asserções de RLS
// ---------------------------------------------------------------------------
/** Leitura bloqueada: erro de permissão OU zero linhas. Devolve as linhas (para mensagens). */
export async function readRows(q: PromiseLike<{ data: any; error: any }>): Promise<{ rows: any[]; error: any }> {
  const { data, error } = await q;
  return { rows: error ? [] : Array.isArray(data) ? data : data ? [data] : [], error };
}

/**
 * Escrita bloqueada: erro (RLS/privilégio) OU zero linhas afetadas. Use `.select()` na
 * query do atacante para o PostgREST devolver as linhas afetadas.
 */
export async function writeBlocked(q: PromiseLike<{ data: any; error: any }>): Promise<{ blocked: boolean; detail: string }> {
  const { data, error } = await q;
  if (error) return { blocked: true, detail: `${error.code ?? ''} ${error.message}` };
  const n = Array.isArray(data) ? data.length : data ? 1 : 0;
  return { blocked: n === 0, detail: `${n} linha(s) afetada(s): ${JSON.stringify(data)?.slice(0, 300)}` };
}
