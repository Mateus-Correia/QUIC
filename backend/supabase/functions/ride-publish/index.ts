// Edge Function `ride-publish` — o motorista publica (ou edita) a carona dele, ou
// pausa/retoma a carona atual. Lógica pura e validação: ./core.ts. Escrita atômica:
// função SQL `publish_driver_ride` (0004_publish_ride.sql), só service_role.
//
// POST { ride: RideInput }                → publica (substitui a carona atual sem passageiros)
// POST { action: 'pause' | 'resume' }     → pausa/retoma a carona atual
// Resposta: { ride } = linha da view `my_driver_ride` (lida com o token do usuário, via RLS).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { FLORIPA_TRAVEL, HaversineProvider } from '../../../matching/travel.ts';
import { mapDbError, parseAction, publishParams, validateRideInput } from './core.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function fail(status: number, code: string, message: string, extra?: Record<string, unknown>) {
  return json({ error: { code, message, ...extra } }, status);
}

const env = (...names: string[]) => names.map((n) => Deno.env.get(n)).find(Boolean) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const PUBLIC_KEY = env('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST');

  const auth = req.headers.get('Authorization');
  if (!auth) return fail(401, 'unauthorized', 'Sem token');

  const userDb = createClient(SUPABASE_URL, PUBLIC_KEY, { global: { headers: { Authorization: auth } } });
  const { data: userData, error: userErr } = await userDb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (userErr || !userData.user) return fail(401, 'unauthorized', 'Token inválido');
  const userId = userData.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'invalid_input', 'Corpo JSON inválido');
  }
  const action = parseAction(body);
  if (!action) return fail(400, 'invalid_input', 'Ação desconhecida');

  // Escrita com service_role, sempre amarrada ao usuário do token (p_driver = userId).
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  if (action === 'pause' || action === 'resume') {
    const { data, error } = await admin.rpc('set_driver_ride_paused', { p_driver: userId, p_paused: action === 'pause' });
    if (error) {
      const e = mapDbError(error);
      return fail(e.status, e.code, e.message);
    }
    if (!data) return fail(404, 'not_found', 'Você não tem carona publicada.');
  } else {
    const v = validateRideInput(body);
    if (!v.ok) return fail(400, 'invalid_input', v.errors[0].message, { fields: v.errors });
    const { error } = await admin.rpc('publish_driver_ride', publishParams(userId, v.value, new HaversineProvider(FLORIPA_TRAVEL)));
    if (error) {
      const e = mapDbError(error);
      // Só o código: a mensagem do banco pode trazer valores do usuário (ex.: placa).
      if (e.status === 500) console.error('publish_driver_ride', error.code);
      return fail(e.status, e.code, e.message);
    }
  }

  // Devolve a carona como o app a lê (mesma view do loadMyRide), pelo token do usuário.
  const { data: ride, error: readErr } = await userDb.from('my_driver_ride').select('*').maybeSingle();
  if (readErr) {
    console.error('my_driver_ride', readErr.code);
    return fail(500, 'internal', 'Não foi possível carregar sua carona agora. Tente de novo.');
  }
  return json({ ride });
});
