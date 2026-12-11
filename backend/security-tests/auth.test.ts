// Supabase Auth: o login do Click é por SMS (OTP). Aqui: dá para criar conta sem provar
// posse do telefone? E a configuração local (config.jsonc) tem limites sensatos contra
// força bruta do código e abuso de SMS?
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { BACKEND, SIGNUP_TEST_PHONE_PREFIX, TEST_EMAIL_DOMAIN, TEST_EMAIL_PREFIX, anonClient, loadEnv, userPool } from './helpers.ts';

const env = await loadEnv();

/** config.jsonc → objeto (remove comentários e vírgulas finais). */
function readConfig(): any {
  const raw = readFileSync(join(BACKEND, 'supabase', 'config.jsonc'), 'utf8');
  let out = '';
  let inStr = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) {
      out += c;
      if (c === '\\') out += raw[++i];
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && raw[i + 1] === '*') {
      i = raw.indexOf('*/', i + 2) + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const isRateLimited = (e: any) => /rate limit|too many|security purposes/i.test(String(e?.message)) || e?.status === 429;

describe('Auth — cadastro sem provar o telefone', { skip: env.skip }, () => {
  const pool = userPool(env);
  after(async () => {
    if (!env.skip) await pool.cleanup();
  });

  test(
    'protegido (VULN-3; era: cadastro por telefone + senha cria conta com telefone "confirmado" sem OTP (pré-sequestro de conta))',
    async (t) => {
      const phone = `+${SIGNUP_TEST_PHONE_PREFIX}${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`;
      const { data, error } = await anonClient(env).auth.signUp({ phone, password: `Teste-${crypto.randomUUID()}` });
      if (data?.user?.id) pool.track(data.user.id);
      if (isRateLimited(error)) return t.skip(`limite do Auth atingido: ${error.message}`);
      assert.ok(!data?.session && !data?.user?.phone_confirmed_at, `conta criada para ${phone} sem SMS (sessão: ${!!data?.session})`);
    },
  );

  test(
    'protegido (VULN-3; era: cadastro por e-mail + senha (sem confirmação) cria conta sem telefone nenhum)',
    async (t) => {
      const email = `${TEST_EMAIL_PREFIX}signup-${crypto.randomUUID().slice(0, 8)}@${TEST_EMAIL_DOMAIN}`;
      const { data, error } = await anonClient(env).auth.signUp({ email, password: `Teste-${crypto.randomUUID()}` });
      if (data?.user?.id) pool.track(data.user.id);
      if (isRateLimited(error)) return t.skip(`limite do Auth atingido: ${error.message}`);
      assert.ok(error || !data?.session, 'conta por e-mail criada e logada sem verificação');
    },
  );

  test('login anônimo do Supabase está desligado', async () => {
    const { data, error } = await anonClient(env).auth.signInAnonymously();
    if (data?.user?.id) pool.track(data.user.id);
    assert.ok(error, 'signInAnonymously funcionou');
  });
});

describe('Auth — configuração local (config.jsonc)', () => {
  const cfg = readConfig();
  const auth = cfg.auth;

  test('limites de verificação de OTP e de envio de SMS são baixos (força bruta de 6 dígitos inviável)', () => {
    assert.ok(auth.rate_limit.token_verifications <= 30, `token_verifications = ${auth.rate_limit.token_verifications}/5 min/IP`);
    assert.ok(auth.rate_limit.sign_in_sign_ups <= 30, `sign_in_sign_ups = ${auth.rate_limit.sign_in_sign_ups}`);
    assert.ok(auth.rate_limit.sms_sent <= 30, `sms_sent = ${auth.rate_limit.sms_sent}/h`);
    const minFreq = Number(String(auth.sms.max_frequency).replace(/s$/, ''));
    assert.ok(minFreq >= 5, `sms.max_frequency = ${auth.sms.max_frequency}`);
  });

  test('números com OTP fixo são só os documentados (5548990000001..4, 5548991111111, 5548992222222)', () => {
    const expected = ['5548990000001', '5548990000002', '5548990000003', '5548990000004', '5548991111111', '5548992222222'];
    assert.deepEqual(Object.keys(auth.sms.test_otp ?? {}).sort(), expected);
  });

  test('sem segredo real de SMS no arquivo (só placeholder local)', () => {
    const tw = auth.sms.twilio ?? {};
    assert.match(String(tw.auth_token ?? ''), /placeholder|^env\(|^$/);
  });

  test('tokens de acesso duram no máximo 1 h e o refresh token é rotativo', () => {
    assert.ok(auth.jwt_expiry <= 3600);
    assert.equal(auth.enable_refresh_token_rotation, true);
  });

  test('login anônimo desligado', () => {
    assert.equal(auth.enable_anonymous_sign_ins, false);
  });

  test('protegido (VULN-3): provedor de e-mail desligado e telefone exige confirmação por OTP', () => {
    assert.ok(auth.email.enabled === false || auth.enable_signup === false, 'auth.email.enabled = true');
    assert.equal(auth.sms.enable_confirmations, true, 'auth.sms.enable_confirmations = false');
  });

  test('VULN: CAPTCHA desligado antes do envio de SMS (T10: SMS pumping/enumeração)', { todo: 'VULN-13' }, () => {
    assert.equal(auth.captcha?.enabled, true, 'auth.captcha ausente/desligado');
  });
});
