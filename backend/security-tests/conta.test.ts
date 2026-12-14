// Conta do usuário (migração 0006): aceite dos termos, nome, foto, e-mail e contato
// de confiança — atacando como usuário autenticado comum.
//
//   A  dono dos dados
//   B  outro usuário, sem relação com A (não divide grupo)
// Cada bloqueio tem um caso positivo ao lado, para provar que o "não" vem da regra.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { API_URL, adminClient, anonClient, loadEnv, readRows, userPool, writeBlocked, type TestUser } from './helpers.ts';

const env = await loadEnv();
const MAILPIT = 'http://127.0.0.1:54324';
const VERSION = '2026-12-14';

// Conteúdo qualquer: o bucket confere o content-type declarado, não decodifica a imagem.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const rand = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');

describe('Conta — termos, nome, foto, e-mail e contato (usuário autenticado)', { skip: env.skip }, () => {
  const pool = userPool(env);
  const admin = env.skip ? null : adminClient(env);
  let A: TestUser, B: TestUser;
  const uploaded: string[] = [];

  before(async () => {
    [A, B] = await Promise.all([pool.create('contaA', 'Novo usuário'), pool.create('contaB', 'Novo usuário')]);
  });
  after(async () => {
    if (uploaded.length) await admin.storage.from('avatars').remove(uploaded);
    await pool.cleanup();
  });

  describe('aceite dos termos (consents)', () => {
    test('o titular registra o aceite e lê o próprio', async () => {
      const { error } = await A.db.from('consents').insert({ document: 'terms', version: VERSION });
      assert.equal(error, null, error?.message);
      const { rows } = await readRows(A.db.from('consents').select('user_id, document, version, accepted_at'));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].user_id, A.id);
      assert.ok(Date.now() - Date.parse(rows[0].accepted_at) < 120_000, 'accepted_at deveria ser agora');
    });
    test('não registra aceite em nome de outra pessoa', async () => {
      const r = await writeBlocked(B.db.from('consents').insert({ user_id: A.id, document: 'privacy', version: VERSION }).select());
      assert.ok(r.blocked, r.detail);
    });
    test('não escolhe a data do aceite (accepted_at vem do servidor)', async () => {
      const r = await writeBlocked(
        A.db.from('consents').insert({ document: 'privacy', version: VERSION, accepted_at: '2020-01-01T00:00:00Z' }).select(),
      );
      assert.ok(r.blocked, r.detail);
    });
    test('aceite não se altera nem se apaga', async () => {
      assert.ok((await writeBlocked(A.db.from('consents').update({ version: '2000-01-01' }).eq('user_id', A.id).select())).blocked);
      await A.db.from('consents').delete().eq('user_id', A.id);
      const { data } = await admin.from('consents').select('document').eq('user_id', A.id);
      assert.equal(data.length, 1, 'o aceite sumiu');
    });
    test('outro usuário e o anônimo não leem o aceite de ninguém', async () => {
      assert.equal((await readRows(B.db.from('consents').select('*').eq('user_id', A.id))).rows.length, 0);
      assert.equal((await readRows(anonClient(env).from('consents').select('*'))).rows.length, 0);
    });
    test('documento e versão fora do formato são recusados', async () => {
      assert.ok((await writeBlocked(A.db.from('consents').insert({ document: 'marketing', version: VERSION }).select())).blocked);
      assert.ok((await writeBlocked(A.db.from('consents').insert({ document: 'terms', version: 'v1' }).select())).blocked);
    });
  });

  describe('nome', () => {
    test('nome completo gera o nome público "primeiro nome + inicial"', async () => {
      const { error } = await A.db.from('profile_private').insert({ user_id: A.id, full_name: 'Ana Ribeiro Souza' });
      assert.equal(error, null, error?.message);
      const { data } = await A.db.from('profiles').select('display_name').eq('id', A.id).single();
      assert.equal(data.display_name, 'Ana S.');
    });
    test('o app não escreve o nome público direto (VULN-11: "Suporte Click")', async () => {
      const r = await writeBlocked(A.db.from('profiles').update({ display_name: 'Suporte Click' }).eq('id', A.id).select());
      assert.ok(r.blocked, r.detail);
    });
    for (const bad of ['Suporte Click', 'Equipe Oficial', 'Ana', 'Ana <script>x</script>', 'Ana 123', `${'A'.repeat(31)} Silva`]) {
      test(`nome completo recusado: ${JSON.stringify(bad.slice(0, 30))}`, async () => {
        const r = await writeBlocked(A.db.from('profile_private').update({ full_name: bad }).eq('user_id', A.id).select());
        assert.ok(r.blocked, r.detail);
      });
    }
    test('nome com acento, hífen e apóstrofo é aceito', async () => {
      const { error } = await A.db.from('profile_private').update({ full_name: "Élodie D'Ávila-Prado" }).eq('user_id', A.id);
      assert.equal(error, null, error?.message);
      const { data } = await A.db.from('profiles').select('display_name').eq('id', A.id).single();
      assert.equal(data.display_name, 'Élodie D.');
    });
    test('outro usuário não lê nem muda o nome completo', async () => {
      assert.equal((await readRows(B.db.from('profile_private').select('full_name').eq('user_id', A.id))).rows.length, 0);
      assert.ok((await writeBlocked(B.db.from('profile_private').update({ full_name: 'Hacker Silva' }).eq('user_id', A.id).select())).blocked);
    });
  });

  describe('contato de confiança', () => {
    test('celular no formato +55DDNNNNNNNNN é aceito', async () => {
      const { error } = await A.db.from('profile_private').update({ emergency_name: 'Mãe', emergency_phone: '+5548991234567' }).eq('user_id', A.id);
      assert.equal(error, null, error?.message);
    });
    for (const bad of ['48991234567', '5548991234567', 'javascript:alert(1)', '+5500991234567']) {
      test(`celular recusado: ${bad}`, async () => {
        const r = await writeBlocked(A.db.from('profile_private').update({ emergency_phone: bad }).eq('user_id', A.id).select());
        assert.ok(r.blocked, r.detail);
      });
    }
  });

  describe('foto (bucket avatars + profiles.avatar_path)', () => {
    let pathA = '';
    test('o dono envia para a própria pasta e aponta o perfil para o arquivo', async () => {
      pathA = `${A.id}/${rand()}.jpg`;
      const up = await A.db.storage.from('avatars').upload(pathA, JPEG, { contentType: 'image/jpeg' });
      assert.equal(up.error, null, up.error?.message);
      uploaded.push(pathA);
      const { error } = await A.db.from('profiles').update({ avatar_path: pathA }).eq('id', A.id);
      assert.equal(error, null, error?.message);
      const res = await fetch(`${API_URL}/storage/v1/object/public/avatars/${pathA}`);
      assert.equal(res.status, 200);
    });
    test('não envia para a pasta de outra pessoa', async () => {
      const p = `${B.id}/${rand()}.jpg`;
      const up = await A.db.storage.from('avatars').upload(p, JPEG, { contentType: 'image/jpeg' });
      if (!up.error) uploaded.push(p);
      assert.ok(up.error, 'upload na pasta alheia aceito');
    });
    for (const [label, name, type] of [
      ['página HTML', 'x0000000.html', 'text/html'],
      ['SVG (pode ter script)', 'x0000000.svg', 'image/svg+xml'],
      ['JPEG com nome fora do padrão', 'a b.jpg', 'image/jpeg'],
    ] as const) {
      test(`recusa arquivo: ${label}`, async () => {
        const p = `${A.id}/${name}`;
        const up = await A.db.storage.from('avatars').upload(p, JPEG, { contentType: type });
        if (!up.error) uploaded.push(p);
        assert.ok(up.error, `${label} aceito`);
      });
    }
    test('recusa arquivo acima de 2 MB', async () => {
      const p = `${A.id}/${rand()}.jpg`;
      const up = await A.db.storage.from('avatars').upload(p, Buffer.alloc(2 * 1024 * 1024 + 10, 1), { contentType: 'image/jpeg' });
      if (!up.error) uploaded.push(p);
      assert.ok(up.error, 'arquivo grande aceito');
    });
    for (const bad of ['javascript:alert(1)', 'https://rastreador.example/pixel.gif', 'OUTRO/../x.jpg']) {
      test(`avatar_path recusado: ${bad.slice(0, 40)}`, async () => {
        const r = await writeBlocked(A.db.from('profiles').update({ avatar_path: bad }).eq('id', A.id).select());
        assert.ok(r.blocked, r.detail);
      });
    }
    test('não aponta o perfil para a foto de outra pessoa', async () => {
      const r = await writeBlocked(B.db.from('profiles').update({ avatar_path: pathA }).eq('id', B.id).select());
      assert.ok(r.blocked, r.detail);
    });
    test('outro usuário não lista nem apaga a foto alheia', async () => {
      const list = await B.db.storage.from('avatars').list(A.id);
      assert.equal((list.data ?? []).length, 0, 'listou a pasta alheia');
      await B.db.storage.from('avatars').remove([pathA]);
      const { data } = await admin.storage.from('avatars').list(A.id);
      assert.ok((data ?? []).some((o: { name: string }) => pathA.endsWith(o.name)), 'a foto de A foi apagada por B');
    });
  });

  describe('e-mail (Auth: inclusão confirmada por código; login continua só por SMS)', () => {
    const email = `conta-${rand()}@click.test`;
    test('o e-mail só passa a valer depois do código', async () => {
      const { error } = await A.db.auth.updateUser({ email });
      assert.equal(error, null, error?.message);
      const { data } = await A.db.auth.getUser();
      assert.ok(!data.user.email, `e-mail aplicado sem código: ${data.user.email}`);
      assert.equal(data.user.new_email, email);
    });
    test('código errado não confirma', async () => {
      const { error } = await A.db.auth.verifyOtp({ email, token: '000000', type: 'email_change' });
      assert.ok(error, 'código errado aceito');
    });
    test('código certo (lido do Mailpit local) confirma', async (t) => {
      const list = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
        .then((r) => r.json())
        .catch(() => null);
      const id = list?.messages?.[0]?.ID;
      if (!id) return t.skip('Mailpit local indisponível');
      const msg = await fetch(`${MAILPIT}/api/v1/message/${id}`).then((r) => r.json());
      const code = String(msg.Text).match(/\b\d{6}\b/)?.[0];
      const { error } = await A.db.auth.verifyOtp({ email, token: code, type: 'email_change' });
      assert.equal(error, null, error?.message);
      const { data } = await A.db.auth.getUser();
      assert.equal(data.user.email, email);
      assert.ok(data.user.email_confirmed_at);
    });
    test('mesmo com e-mail confirmado, não dá para entrar por e-mail', async () => {
      const { error } = await anonClient(env).auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      assert.ok(error, 'login por e-mail aceito');
    });
    test('outro usuário não toma um e-mail já confirmado', async (t) => {
      const { data } = await A.db.auth.getUser();
      if (data.user.email !== email) return t.skip('e-mail de A não confirmado neste ambiente');
      const { error } = await B.db.auth.updateUser({ email });
      assert.ok(error, 'e-mail de outra conta aceito');
    });
  });
});
