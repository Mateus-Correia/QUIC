// Utilitários dos testes funcionais (stack local do Supabase + módulos puros do app).
//
// - Conexão: URL e chave publishable de app/.env.local; chave service_role de
//   SUPABASE_SERVICE_ROLE_KEY ou de `npx supabase status -o env` (só para preparar e
//   limpar dados, nunca para o que está sendo testado).
// - Login: telefones de teste (OTP 123456) por signInWithOtp + verifyOtp, com cache do
//   token em arquivo temporário para não estourar o limite de SMS/verificações do Auth
//   local (o time de segurança usa os mesmos números). Usuários descartáveis (e-mail e
//   senha, criados pela API admin) isolam os cenários de motorista e são apagados no fim.
// - Módulos do app: `importApp()` registra hooks do Node que resolvem o alias `@/`,
//   trocam `lib/supabase.ts` e os módulos nativos (react-native, expo-*) por stubs e
//   compilam .tsx com o TypeScript que já está em app/node_modules. Nada novo instalado.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..');
export const APP_DIR = join(ROOT, 'app');
export const APP_SRC = join(APP_DIR, 'src');

const appRequire = createRequire(join(APP_DIR, 'package.json'));
// supabase-js já instalado no app (CommonJS): sem dependência nova no backend.
const { createClient } = appRequire('@supabase/supabase-js') as {
  createClient: (url: string, key: string, opts?: Record<string, unknown>) => any;
};
export type Client = any;

// ---------------------------------------------------------------------------
// Ambiente
// ---------------------------------------------------------------------------
function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const envLocal = readEnvFile(join(APP_DIR, '.env.local'));
export const SUPABASE_URL = process.env.SUPABASE_URL ?? envLocal.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const PUBLIC_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? envLocal.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

const CACHE_FILE = join(tmpdir(), 'click-functional-tests-cache.json');
type Cache = { serviceKey?: string; sessions?: Record<string, { token: string; userId: string; exp: number }> };
function readCache(): Cache {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Cache;
  } catch {
    return {};
  }
}
function writeCache(c: Cache) {
  try {
    writeFileSync(CACHE_FILE, JSON.stringify(c));
  } catch {
    // cache é só otimização
  }
}

function loadServiceKey(): string {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return process.env.SUPABASE_SERVICE_ROLE_KEY;
  const cached = readCache().serviceKey;
  if (cached) return cached;
  const out = execSync('npx supabase status -o env', {
    cwd: join(ROOT, 'backend'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 90_000,
  });
  const key = /SERVICE_ROLE_KEY="?([^"\r\n]+)"?/.exec(out)?.[1];
  if (!key) throw new Error('Não achei SERVICE_ROLE_KEY em `npx supabase status -o env`');
  writeCache({ ...readCache(), serviceKey: key });
  return key;
}

/**
 * Confere se a API local responde (Auth + gateway das Edge Functions). Devolve o
 * motivo para pular os testes, ou null se está tudo no ar.
 */
export async function apiDownReason(): Promise<string | null> {
  if (!PUBLIC_KEY) return 'app/.env.local sem EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY';
  try {
    const health = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: PUBLIC_KEY },
      signal: AbortSignal.timeout(15000),
    });
    if (!health.ok) return `Auth local respondeu ${health.status}`;
    const fn = await fetch(`${SUPABASE_URL}/functions/v1/match-search`, {
      method: 'OPTIONS',
      signal: AbortSignal.timeout(30000),
    });
    if (fn.status >= 500) return `Edge Functions fora do ar (${fn.status})`;
  } catch (e) {
    return `API local fora do ar em ${SUPABASE_URL} (${(e as Error).message})`;
  }
  try {
    loadServiceKey();
  } catch (e) {
    return `sem chave service_role: ${(e as Error).message}`;
  }
  return null;
}

let _admin: Client | null = null;
/** Cliente service_role: SÓ para preparar e limpar dados. */
export function admin(): Client {
  _admin ??= createClient(SUPABASE_URL, loadServiceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  return _admin;
}

/** Cliente "do usuário": tudo passa pela RLS e pelas Edge Functions com o token dele. */
export function userClient(token: string): Client {
  return createClient(SUPABASE_URL, PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function anonClient(): Client {
  return createClient(SUPABASE_URL, PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
export const PHONES = {
  /** Passageiro 1: papel "both", com carona de teste publicada (Fiat Argo TST1A23). */
  p1: '+5548991111111',
  /** Passageiro 2: só passageiro. */
  p2: '+5548992222222',
  marina: '+5548990000001',
} as const;
export const OTP = '123456';

export type Session = { userId: string; token: string; phone?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Faz o login por SMS de verdade (signInWithOtp + verifyOtp). Repete se o Auth pedir espera. */
export async function otpLogin(phone: string, code = OTP): Promise<Session> {
  const sb = anonClient();
  for (let attempt = 0; ; attempt++) {
    const { error } = await sb.auth.signInWithOtp({ phone });
    if (!error) break;
    // "For security purposes, you can only request this after N seconds" (max_frequency 5s)
    const wait = /after (\d+) seconds?/.exec(error.message)?.[1];
    if (attempt < 4 && (wait || /rate|security purposes/i.test(error.message))) {
      await sleep((Number(wait ?? 5) + 1) * 1000);
      continue;
    }
    throw error;
  }
  const { data, error } = await sb.auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error) throw error;
  if (!data.session) throw new Error('verifyOtp sem sessão');
  const s = { userId: data.session.user.id, token: data.session.access_token, phone: data.session.user.phone };
  const cache = readCache();
  cache.sessions = { ...cache.sessions, [phone]: { token: s.token, userId: s.userId, exp: data.session.expires_at ?? 0 } };
  writeCache(cache);
  return s;
}

/** Sessão de um telefone de teste: reaproveita o token do cache se ainda vale por 10+ min. */
export async function loginPhone(phone: string): Promise<Session> {
  const c = readCache().sessions?.[phone];
  if (c && c.exp * 1000 - Date.now() > 10 * 60_000) {
    // Confere se o token ainda é aceito (o banco pode ter sido recriado).
    const { data } = await anonClient().auth.getUser(c.token);
    if (data?.user?.id === c.userId) return { userId: c.userId, token: c.token, phone };
  }
  return otpLogin(phone);
}

const tempUsers: string[] = [];

/**
 * Usuário descartável: celular fictício +55489936xxxxx já confirmado e senha, pela API admin
 * (o login por e-mail fica desligado no Auth). Apagado por `cleanupTempUsers()`.
 */
export async function tempUser(displayName: string): Promise<Session> {
  const phone = `+55489936${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`;
  const password = `Qa-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  const { data, error } = await admin().auth.admin.createUser({
    phone,
    password,
    phone_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) throw error;
  tempUsers.push(data.user.id);
  const sb = anonClient();
  const r = await sb.auth.signInWithPassword({ phone, password });
  if (r.error) throw r.error;
  return { userId: data.user.id, token: r.data.session.access_token };
}

/** Apaga tudo o que um usuário tem (grupos primeiro: FK restrict). */
export async function wipeUserData(userId: string) {
  const a = admin();
  const { data: groups } = await a.from('groups').select('id, driver_route_id').eq('driver_id', userId);
  if (groups?.length) {
    const ids = groups.map((g: { id: string }) => g.id);
    must(await a.from('group_members').delete().in('group_id', ids));
    must(await a.from('groups').delete().in('id', ids));
  }
  must(await a.from('group_members').delete().eq('passenger_id', userId));
  must(await a.from('driver_routes').delete().eq('driver_id', userId));
  must(await a.from('routines').delete().eq('user_id', userId));
  must(await a.from('vehicles').delete().eq('owner_id', userId));
}

export async function cleanupTempUsers() {
  while (tempUsers.length) {
    const id = tempUsers.pop()!;
    try {
      await wipeUserData(id);
      await admin().auth.admin.deleteUser(id);
    } catch (e) {
      console.error(`falha ao apagar usuário temporário ${id}:`, (e as Error).message);
    }
  }
}

export function must<T extends { error: unknown; data?: unknown }>(r: T): T {
  if (r.error) throw new Error(`Supabase: ${JSON.stringify(r.error)}`);
  return r;
}

// ---------------------------------------------------------------------------
// Edge Functions (fetch cru: status HTTP + corpo, como o app recebe)
// ---------------------------------------------------------------------------
/** Quantas vezes o runtime local falhou antes da função responder (relatado no fim). */
export const runtimeRetries: string[] = [];

/**
 * Chama a Edge Function. Repete (até 2x) SÓ falhas do runtime local, não da função:
 * worker que estourou o limite de CPU no arranque a frio (500 sem `error.code`) e
 * statement timeout do primeiro uso do PostGIS numa conexão nova. Respostas de erro
 * da própria função ({ error: { code } }) nunca são repetidas.
 */
export async function callFn(name: 'match-search' | 'ride-publish', token: string | null, body?: unknown, raw?: string) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        apikey: PUBLIC_KEY,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    const runtimeFailure =
      res.status >= 500 &&
      (!json?.error?.code || /statement timeout/i.test(json?.error?.message ?? ''));
    if (runtimeFailure && attempt < 2) {
      runtimeRetries.push(`${name} ${res.status} ${text.slice(0, 120)}`);
      console.log(`# ${name}: falha do runtime local (${res.status}), repetindo: ${text.slice(0, 120)}`);
      await sleep(1500);
      continue;
    }
    return { status: res.status, body: json };
  }
}

export async function search(token: string, limit = 20) {
  const r = await callFn('match-search', token, { limit });
  if (r.status !== 200) throw new Error(`match-search ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { searchedAt: string; matches: any[]; empty: { reason: string; waitlist: boolean } | null };
}

export async function publish(token: string, ride: unknown) {
  return callFn('ride-publish', token, { ride });
}

// ---------------------------------------------------------------------------
// Geometria e lugares (mesmas coordenadas de app/src/data/places.ts)
// ---------------------------------------------------------------------------
export type LatLng = { lat: number; lng: number };
export const P = {
  trindade: { lat: -27.589, lng: -48.5185, label: 'Trindade' },
  sapiens: { lat: -27.438, lng: -48.489, label: 'Sapiens Parque' },
  canasvieiras: { lat: -27.433, lng: -48.462, label: 'Canasvieiras' },
  campeche: { lat: -27.68, lng: -48.503, label: 'Campeche' },
  // Corredores sem motoristas do seed (Palhoça / sul da Ilha) para cenários isolados.
  palhocaA: { lat: -27.66, lng: -48.68, label: 'Palhoça — Ponte do Imaruim' },
  palhocaB: { lat: -27.615, lng: -48.635, label: 'São José — Barreiros' },
  sulA: { lat: -27.78, lng: -48.508, label: 'Pântano do Sul' },
  sulB: { lat: -27.735, lng: -48.505, label: 'Armação' },
} as const;

export const lerp = (a: LatLng, b: LatLng, t: number): LatLng => ({
  lat: a.lat + (b.lat - a.lat) * t,
  lng: a.lng + (b.lng - a.lng) * t,
});

/** Desloca `meters` para leste (+) / oeste (-). */
export function eastOf(p: LatLng, meters: number): LatLng {
  return { lat: p.lat, lng: p.lng + meters / (111_320 * Math.cos((p.lat * Math.PI) / 180)) };
}

export function metersBetween(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const ewkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
export const clock = (hhmm: string) => {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  return h * 60 + m;
};

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** Carona válida (corpo de ride-publish) com sobrescritas. */
export function rideInput(over: Record<string, unknown> = {}) {
  return {
    origin: P.palhocaA,
    destination: P.palhocaB,
    stops: [],
    days: WEEKDAYS,
    arrival: '08:00',
    seats: 3,
    maxStops: 3,
    maxDetourMinutes: 8,
    vehicle: { make: 'Fiat', model: 'Mobi', color: 'Vermelho', plate: randomPlate(), kmPerLiter: null },
    ...over,
  };
}

/** Placa Mercosul aleatória com prefixo QAZ (não colide com o seed nem com TST1A23). */
export function randomPlate(): string {
  const d = () => Math.floor(Math.random() * 10);
  const l = 'ABCDEFGHIJ'[Math.floor(Math.random() * 10)];
  return `QAZ${d()}${l}${d()}${d()}`;
}

/** Rotina de passageiro gravada como o app grava (PostgREST com o token, RLS). */
export async function setPassengerRoutine(
  s: Session,
  r: { origin: LatLng & { label?: string }; destination: LatLng & { label?: string }; days: string[]; earliest: string; latest: string },
) {
  const db = userClient(s.token);
  must(await db.from('routines').update({ active: false }).eq('user_id', s.userId).eq('role', 'passenger').eq('active', true));
  const res = must(
    await db
      .from('routines')
      .insert({
        user_id: s.userId,
        role: 'passenger',
        origin: ewkt(r.origin),
        destination: ewkt(r.destination),
        origin_label: r.origin.label ?? null,
        destination_label: r.destination.label ?? null,
        days: r.days,
        arrival_earliest: r.earliest,
        arrival_latest: r.latest,
        active: true,
      })
      .select('id')
      .single(),
  );
  return res.data.id as string;
}

/**
 * Coloca um passageiro do seed num grupo (service_role), como faria a assinatura
 * (subscription-create ainda não existe). Devolve o id do group_member.
 */
export async function addSeedMember(
  groupId: string,
  n: 1 | 3 | 4 | 5 | 6 | 7 | 8 | string,
  pickup: LatLng,
  dropoff: LatLng,
  order = 0,
) {
  const passengerId = typeof n === 'string' ? n : `66666666-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const r = must(
    await admin()
      .from('group_members')
      .insert({
        group_id: groupId,
        passenger_id: passengerId,
        routine_id: null,
        status: 'active',
        pickup_order: order * 2,
        dropoff_order: order * 2 + 1,
        pickup_time: '07:30',
        dropoff_time: '07:50',
        pickup_area: ewkt(pickup),
        walk_meters: 0,
      })
      .select('id')
      .single(),
  );
  must(
    await admin()
      .from('member_pickups')
      .insert({ member_id: r.data.id, pickup_point: ewkt(pickup), dropoff_point: ewkt(dropoff), pickup_mode: 'door' }),
  );
  return r.data.id as string;
}

// ---------------------------------------------------------------------------
// Estado conhecido dos dois passageiros de teste
// ---------------------------------------------------------------------------
/** Carona de teste do passageiro 1 (a que ele já tinha antes da bateria). */
export const P1_RIDE = {
  origin: P.trindade,
  destination: P.sapiens,
  stops: [],
  days: WEEKDAYS,
  arrival: '08:00',
  seats: 3,
  maxStops: 3,
  maxDetourMinutes: 8,
  vehicle: { make: 'Fiat', model: 'Argo', color: 'Branco', plate: 'TST1A23', kmPerLiter: null },
};

async function userIdByPhone(phone: string): Promise<string | null> {
  const digits = phone.replace(/\D/g, '');
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x: { phone?: string }) => x.phone === digits);
    if (u) return u.id;
    if (data.users.length < 200) break;
  }
  return null;
}

/**
 * Deixa os passageiros de teste no estado conhecido:
 *  - P2 (+5548992222222): papel passenger, sem rotina, sem carona, sem veículo;
 *  - P1 (+5548991111111): papel both, rotina de passageiro Trindade → Sapiens (seg–sex,
 *    07:45–08:00) e a carona Fiat Argo TST1A23 publicada e aberta (não pausada).
 * P1 só é republicado se a carona sumiu; se estiver pausada, é retomada.
 */
export async function restoreTestPassengers() {
  const a = admin();
  const p2 = await userIdByPhone(PHONES.p2);
  if (p2) {
    await wipeUserData(p2);
    must(await a.from('profiles').update({ role: 'passenger' }).eq('id', p2));
  }

  const p1Id = await userIdByPhone(PHONES.p1);
  if (!p1Id) return;
  must(await a.from('profiles').update({ role: 'both' }).eq('id', p1Id));
  const { data: routine } = await a
    .from('routines')
    .select('id')
    .eq('user_id', p1Id)
    .eq('role', 'passenger')
    .eq('active', true)
    .maybeSingle();
  if (!routine) {
    must(
      await a.from('routines').insert({
        user_id: p1Id,
        role: 'passenger',
        origin: ewkt(P.trindade),
        destination: ewkt(P.sapiens),
        origin_label: 'Trindade',
        destination_label: 'Sapiens Parque',
        days: WEEKDAYS,
        arrival_earliest: '07:45',
        arrival_latest: '08:00',
      }),
    );
  }
  const { data: group } = await a
    .from('groups')
    .select('id, status')
    .eq('driver_id', p1Id)
    .in('status', ['open', 'full', 'paused'])
    .maybeSingle();
  if (group?.status === 'paused') {
    must(await a.rpc('set_driver_ride_paused', { p_driver: p1Id, p_paused: false }));
  } else if (!group) {
    const s = await loginPhone(PHONES.p1);
    const r = await publish(s.token, P1_RIDE);
    if (r.status !== 200) console.error('não consegui republicar a carona do P1:', r.status, r.body);
    must(await a.from('profiles').update({ role: 'both' }).eq('id', p1Id));
  }
}

// ---------------------------------------------------------------------------
// Módulos do app (alias @/, stubs de nativos, .tsx via TypeScript do app)
// ---------------------------------------------------------------------------
const STUB_DIR = join(HERE, 'stubs');
const STUBS: Record<string, string> = {
  'react-native': join(STUB_DIR, 'react-native.ts'),
  '@react-native-async-storage/async-storage': join(STUB_DIR, 'async-storage.ts'),
  'expo-secure-store': join(STUB_DIR, 'secure-store.ts'),
  'expo-crypto': join(STUB_DIR, 'expo-crypto.ts'),
  'expo-image-manipulator': join(STUB_DIR, 'image-manipulator.ts'),
  'react-native-url-polyfill/auto': join(STUB_DIR, 'empty.ts'),
  'expo-notifications': join(STUB_DIR, 'expo-notifications.ts'),
  'expo-constants': join(STUB_DIR, 'expo-constants.ts'),
  'expo-device': join(STUB_DIR, 'expo-device.ts'),
};
const STUB_FILES: Record<string, string> = {
  [join(APP_SRC, 'lib', 'supabase.ts')]: join(STUB_DIR, 'supabase.ts'),
};

function resolveTsFile(base: string): string | null {
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(cand) && extname(cand)) return cand;
  }
  return null;
}

let hooksOn = false;
function registerAppHooks() {
  if (hooksOn) return;
  hooksOn = true;
  const ts = appRequire('typescript') as typeof import('typescript');
  const appSrcUrl = pathToFileURL(APP_SRC).href;
  registerHooks({
    resolve(specifier, context, next) {
      const parent = context.parentURL ?? '';
      const fromApp = parent.startsWith(appSrcUrl);
      if (fromApp && STUBS[specifier]) return { url: pathToFileURL(STUBS[specifier]).href, shortCircuit: true };
      let file: string | null = null;
      if (specifier.startsWith('file:')) {
        const f = fileURLToPath(specifier);
        if (STUB_FILES[f]) return { url: pathToFileURL(STUB_FILES[f]).href, shortCircuit: true };
      } else if (specifier.startsWith('@/')) file = resolveTsFile(join(APP_SRC, specifier.slice(2)));
      else if (fromApp && specifier.startsWith('.')) file = resolveTsFile(fileURLToPath(new URL(specifier, parent)));
      if (file) {
        const stub = STUB_FILES[file];
        return { url: pathToFileURL(stub ?? file).href, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.startsWith('file:') && url.endsWith('.tsx')) {
        const src = readFileSync(fileURLToPath(url), 'utf8');
        const out = ts.transpileModule(src, {
          fileName: fileURLToPath(url),
          compilerOptions: {
            jsx: ts.JsxEmit.ReactJSX,
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        });
        return { format: 'module', source: out.outputText, shortCircuit: true };
      }
      return next(url, context);
    },
  });
}

/** Importa um módulo do app por caminho relativo a app/src (ex.: 'lib/format.ts'). */
export async function importApp<T = any>(relPath: string): Promise<T> {
  registerAppHooks();
  return (await import(pathToFileURL(join(APP_SRC, relPath)).href)) as T;
}

/** Liga o cliente Supabase que `@/lib/supabase` (stub) entrega ao app. */
export async function setAppSupabase(client: Client | null) {
  const stub = await importApp<{ __setClient: (c: Client | null) => void }>('lib/supabase.ts');
  stub.__setClient(client);
}

// ---------------------------------------------------------------------------
// Conferências de uma resposta do match-search (regras de negócio)
// ---------------------------------------------------------------------------

export const EMPTY_REASONS = [
  'no_common_days',
  'car_full',
  'out_of_corridor',
  'detour_too_long',
  'time_window',
  'passenger_delay',
  'no_drivers',
];

/** Cota esperada pela fórmula documentada (docs/01, "Preço"; arquitetura.md, seção 6). */
export function checkPrice(m: any) {
  const p = m.price;
  const rides = Math.round(new Set(m.commonDays).size * (52 / 12));
  assert.equal(p.ridesPerMonth, rides, 'dias com viagem = dias em comum × 52/12, arredondado');
  assert.equal(p.occupants, p.passengers + 1, 'ocupantes = passageiros + motorista');
  assert.equal(m.occupants, p.occupants);
  assert.ok(p.costPerKm > 0 && p.costPerKm <= 0.9 + 1e-9, `custo/km ${p.costPerKm} acima do teto de R$ 0,90`);
  assert.equal(p.sharedKm, m.sharedKm);
  // sharedKm vem arredondado a 0,1 km: tolerância de ±0,05 km na conta.
  const exact = (p.costPerKm * p.sharedKm * rides * 100) / p.occupants;
  const tol = (p.costPerKm * 0.05 * rides * 100) / p.occupants + 1;
  assert.ok(
    Math.abs(p.shareCents - exact) <= tol,
    `cota ${p.shareCents} ≠ ${exact.toFixed(1)} (custo/km × km × dias ÷ ocupantes) ± ${tol.toFixed(1)}`,
  );
  assert.ok(Math.abs(p.platformFeeCents - p.shareCents * 0.15) <= 1, 'taxa da plataforma = 15% da cota');
  assert.equal(p.totalCents, p.shareCents + p.platformFeeCents, 'total = cota + taxa (centavos exatos)');
  if (rides > 0) assert.ok(Math.abs(p.sharePerRideCents - p.shareCents / rides) <= 1, 'cota por viagem = cota ÷ dias');
  const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;
  assert.match(p.memo, new RegExp(`× ${rides} dias ÷ ${p.occupants} ocupantes`));
  assert.ok(p.memo.includes(`Total: ${brl(p.totalCents)}.`), `memo sem o total: ${p.memo}`);
  assert.ok(p.memo.includes(`= ${brl(p.shareCents)}.`), `memo sem a cota: ${p.memo}`);
}

/** Horários, embarque/desembarque, caminhada, vagas e prévia da rota coerentes. */
export function checkMatch(
  m: any,
  r: { origin: LatLng; destination: LatLng; days: string[]; earliest: string; latest: string },
) {
  // Embarque e desembarque
  for (const [pt, home] of [
    [m.pickup, r.origin],
    [m.dropoff, r.destination],
  ] as const) {
    assert.match(pt.time, /^\d{2}:\d{2}$/);
    const d = metersBetween(pt.location, home);
    if (pt.mode === 'door') {
      assert.equal(pt.walkMeters, 0, 'na porta não tem caminhada');
      assert.ok(d < 5, `embarque "door" a ${d.toFixed(0)} m de casa`);
    } else {
      assert.equal(pt.mode, 'route_point');
      assert.ok(pt.walkMeters > 0 && pt.walkMeters <= 400, `caminhada ${pt.walkMeters} m fora de 1..400`);
      assert.ok(pt.walkMeters + 2 >= d, 'caminhada não pode ser menor que a distância em linha reta');
    }
  }
  assert.equal(m.walkMeters, m.pickup.walkMeters + m.dropoff.walkMeters, 'walkMeters = embarque + desembarque');

  // Horários: saída ≤ embarque < desembarque ≤ chegada do motorista; desembarque na janela
  const [dep, pu, dof, arr] = [m.driverDeparture, m.pickup.time, m.dropoff.time, m.driverArrival].map(clock);
  assert.ok(dep <= pu, `saída ${m.driverDeparture} depois do embarque ${m.pickup.time}`);
  assert.ok(pu < dof, `embarque ${m.pickup.time} não é antes do desembarque ${m.dropoff.time}`);
  assert.ok(dof <= arr, `desembarque ${m.dropoff.time} depois da chegada do motorista ${m.driverArrival}`);
  assert.ok(dof <= clock(r.latest), `chegada ${m.dropoff.time} depois do pedido (${r.latest})`);
  assert.ok(dof >= clock(r.earliest), `chegada ${m.dropoff.time} antes da janela (${r.earliest})`);

  // Linha do tempo
  const tl = m.timeline as { time: string; kind: string; me: boolean }[];
  assert.equal(tl[0].kind, 'start');
  assert.equal(tl[tl.length - 1].kind, 'end');
  assert.equal(tl[0].time, m.driverDeparture);
  assert.equal(tl[tl.length - 1].time, m.driverArrival);
  for (let i = 1; i < tl.length; i++) assert.ok(clock(tl[i].time) >= clock(tl[i - 1].time), 'linha do tempo fora de ordem');
  const mine = tl.filter((s) => s.me);
  assert.deepEqual(mine.map((s) => s.kind), ['pickup', 'dropoff'], 'um embarque e um desembarque meus, nessa ordem');
  assert.equal(mine[0].time, m.pickup.time);
  assert.equal(mine[1].time, m.dropoff.time);
  const others = tl.filter((s) => !s.me && (s.kind === 'pickup' || s.kind === 'dropoff'));
  assert.equal(others.length, 2 * (m.price.passengers - 1), 'paradas dos outros = 2 × passageiros que já estão');

  // Dias, vagas, desvio
  assert.ok(m.commonDays.length >= 1);
  for (const d of m.commonDays) assert.ok(r.days.includes(d), `dia em comum ${d} fora da rotina`);
  assert.ok(Number.isInteger(m.seatsLeft) && m.seatsLeft >= 0, `vagas restantes negativas: ${m.seatsLeft}`);
  assert.ok(m.seatsLeft < m.seatsTotal);
  assert.equal(m.seatsTotal - m.seatsLeft, m.price.passengers, 'vagas usadas (com você) = passageiros do rateio');
  assert.ok(m.detourMinutes >= 0 && m.detourMinutes <= 15, `desvio ${m.detourMinutes} fora de 0..15 min`);
  assert.ok(m.addedMinutes >= -0.1 && m.addedMinutes <= m.detourMinutes + 0.1, 'minutos a mais no grupo ≤ desvio total');

  // Prévia da rota
  assert.ok(Array.isArray(m.routePreview));
  assert.ok(m.routePreview.length === 0 || (m.routePreview.length >= 2 && m.routePreview.length <= 60));

  checkPrice(m);
}
