// Edge Function `match-search` — busca grupos para a rotina do passageiro.
// Contrato: docs/backend/api.md, seção 2. Motor: backend/matching. Lógica: ./core.ts.
//
// Fluxo: rotina do usuário (RLS) → pré-filtro PostGIS (match_candidates) →
// detalhes dos grupos (match_group_details) → motor de inserção → resposta sem
// dados sensíveis de terceiros.
import { createClient } from 'npm:@supabase/supabase-js@2';

import type { PassengerRequest } from '../../../matching/types.ts';
import { buildMatches, ewkt, type GroupDetails } from './core.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function fail(status: number, code: string, message: string) {
  return json({ error: { code, message } }, status);
}
/** Erro interno: o detalhe fica no log do servidor, o app recebe só uma mensagem genérica. */
function internal(where: string, err: { code?: string; message?: string }) {
  console.error(`match-search ${where}:`, err.code ?? '', err.message ?? '');
  return fail(500, 'internal', 'Não foi possível buscar agora. Tente de novo.');
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const env = (...names: string[]) => names.map((n) => Deno.env.get(n)).find(Boolean) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const PUBLIC_KEY = env('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST');

  const auth = req.headers.get('Authorization');
  if (!auth) return fail(401, 'unauthorized', 'Sem token');

  // Cliente com o token do usuário: tudo o que ele lê passa pela RLS.
  const userDb = createClient(SUPABASE_URL, PUBLIC_KEY, { global: { headers: { Authorization: auth } } });
  const { data: userData, error: userErr } = await userDb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (userErr || !userData.user) return fail(401, 'unauthorized', 'Token inválido');
  const userId = userData.user.id;

  let body: { routineId?: unknown; limit?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    // corpo vazio: usa a rotina ativa de passageiro
  }
  if (body === null || typeof body !== 'object') body = {};
  const asked = Number(body.limit ?? 10);
  const limit = Number.isFinite(asked) ? Math.min(Math.max(Math.trunc(asked), 1), 20) : 10;
  if (body.routineId !== undefined && (typeof body.routineId !== 'string' || !UUID_RE.test(body.routineId))) {
    return fail(400, 'invalid_input', 'routineId inválido');
  }

  let q = userDb.from('my_routines').select('*').eq('role', 'passenger');
  if (typeof body.routineId === 'string') q = q.eq('id', body.routineId);
  const { data: routine, error: rErr } = await q.maybeSingle();
  if (rErr) return internal('routine', rErr);
  if (!routine) return fail(404, 'not_found', 'Rotina de passageiro não encontrada');

  const request: PassengerRequest = {
    id: routine.id,
    passengerId: userId,
    origin: { lat: routine.origin_lat, lng: routine.origin_lng },
    destination: { lat: routine.destination_lat, lng: routine.destination_lng },
    days: routine.days,
    arrivalWindow: { earliest: String(routine.arrival_earliest).slice(0, 5), latest: String(routine.arrival_latest).slice(0, 5) },
  };

  // Daqui em diante, service_role: lê grupos de terceiros. Nada disso vai cru para o app.
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const cand = await admin.rpc('match_candidates', {
    p_origin: ewkt(request.origin),
    p_destination: ewkt(request.destination),
    p_days: request.days,
  });
  if (cand.error) return internal('match_candidates', cand.error);
  const groupIds = (cand.data as { group_id: string; driver_id: string }[])
    .filter((c) => c.driver_id !== userId) // não casar com o próprio carro
    .map((c) => c.group_id);

  const searchedAt = new Date().toISOString();
  if (groupIds.length === 0) {
    // O pré-filtro já descarta rota longe E dias sem motorista: não dá para separar os dois aqui.
    return json({ searchedAt, matches: [], empty: { reason: 'no_drivers', waitlist: true } });
  }

  const det = await admin.rpc('match_group_details', { p_groups: groupIds });
  if (det.error) return internal('match_group_details', det.error);
  const { matches, empty } = buildMatches(request, det.data as GroupDetails[], limit);
  return json({ searchedAt, matches, empty });
});
