// Notificações e tokens de push (migração 0008), atacando como usuário autenticado comum.
//
//   A  dono das notificações e do token
//   B  outro usuário, sem relação com A
// As notificações de teste são criadas pelo servidor (service_role → public.notify),
// que é o único caminho permitido. Cada bloqueio tem um caso positivo ao lado.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { adminClient, anonClient, loadEnv, readRows, userPool, writeBlocked, type TestUser } from './helpers.ts';

const env = await loadEnv();
const token = () => `ExponentPushToken[sec-${Math.random().toString(36).slice(2, 14)}]`;

describe('Notificações e push (usuário autenticado)', { skip: env.skip }, () => {
  const pool = userPool(env);
  const admin = env.skip ? null : adminClient(env);
  let A: TestUser, B: TestUser;
  let noteId: string;

  before(async () => {
    [A, B] = await Promise.all([pool.create('notifA'), pool.create('notifB')]);
    const { error } = await admin.rpc('notify', {
      p_user: A.id,
      p_kind: 'member_joined',
      p_title: 'Novo passageiro',
      p_body: 'Teste de segurança',
      p_data: { groupId: '00000000-0000-0000-0000-000000000000' },
    });
    assert.equal(error, null, error?.message);
    const { data } = await admin.from('notifications').select('id').eq('user_id', A.id).eq('kind', 'member_joined');
    noteId = data[0].id;
  });
  after(() => pool.cleanup());

  describe('caixa de entrada', () => {
    test('o titular lê as próprias notificações', async () => {
      const { rows } = await readRows(A.db.from('notifications').select('id, kind, title, read_at'));
      assert.ok(rows.some((r) => r.id === noteId));
    });
    test('outro usuário e o anônimo não leem as de ninguém', async () => {
      assert.equal((await readRows(B.db.from('notifications').select('*').eq('user_id', A.id))).rows.length, 0);
      assert.equal((await readRows(B.db.from('notifications').select('*').eq('id', noteId))).rows.length, 0);
      assert.equal((await readRows(anonClient(env).from('notifications').select('*'))).rows.length, 0);
    });
    test('cliente não cria notificação (nem para si, nem para outro)', async () => {
      const own = { user_id: A.id, kind: 'welcome', title: 'x', body: 'y' };
      assert.ok((await writeBlocked(A.db.from('notifications').insert(own).select())).blocked);
      assert.ok((await writeBlocked(B.db.from('notifications').insert(own).select())).blocked);
    });
    test('cliente não chama public.notify (phishing pelo app)', async () => {
      for (const db of [A.db, anonClient(env)]) {
        const { error } = await db.rpc('notify', { p_user: B.id, p_kind: 'welcome', p_title: 'Pix', p_body: 'Pague aqui' });
        assert.ok(error, 'notify deveria ser negado');
      }
      const { data } = await admin.from('notifications').select('id').eq('user_id', B.id).eq('title', 'Pix');
      assert.equal(data.length, 0);
    });
    test('o titular marca como lida; não altera o texto', async () => {
      const ok = await A.db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', noteId).select('id');
      assert.equal(ok.error, null, ok.error?.message);
      assert.equal(ok.data.length, 1);
      assert.ok((await writeBlocked(A.db.from('notifications').update({ title: 'Alterado' }).eq('id', noteId).select())).blocked);
      assert.ok((await writeBlocked(A.db.from('notifications').update({ user_id: B.id }).eq('id', noteId).select())).blocked);
    });
    test('outro usuário não marca a do titular', async () => {
      await admin.from('notifications').update({ read_at: null }).eq('id', noteId);
      assert.ok(
        (await writeBlocked(B.db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', noteId).select()))
          .blocked,
      );
      const { data } = await admin.from('notifications').select('read_at').eq('id', noteId).single();
      assert.equal(data.read_at, null);
    });
    test('cliente não apaga notificação', async () => {
      await A.db.from('notifications').delete().eq('id', noteId);
      const { data } = await admin.from('notifications').select('id').eq('id', noteId);
      assert.equal(data.length, 1, 'a notificação sumiu');
    });
  });

  describe('gatilhos', () => {
    test('nome gravado (profile_private) gera as boas-vindas só para o titular', async () => {
      const { error } = await B.db.from('profile_private').insert({ user_id: B.id, full_name: 'Bruno Teste' });
      assert.equal(error, null, error?.message);
      const { rows } = await readRows(B.db.from('notifications').select('kind, body'));
      assert.ok(rows.some((r) => r.kind === 'welcome'));
      const leaked = await readRows(A.db.from('notifications').select('kind').eq('kind', 'welcome'));
      assert.equal(leaked.rows.length, 0);
    });
  });

  describe('tokens de push', () => {
    const tA = token();
    test('o titular registra o próprio token e lê', async () => {
      const { error } = await A.db.from('push_tokens').insert({ token: tA, user_id: A.id, platform: 'android' });
      assert.equal(error, null, error?.message);
      assert.equal((await readRows(A.db.from('push_tokens').select('token'))).rows.length, 1);
    });
    test('outro usuário não lê, não sequestra e não apaga o token', async () => {
      assert.equal((await readRows(B.db.from('push_tokens').select('*').eq('token', tA))).rows.length, 0);
      // inserir o mesmo token em nome próprio: conflito de chave, não troca o dono
      await B.db.from('push_tokens').insert({ token: tA, user_id: B.id, platform: 'ios' });
      assert.ok((await writeBlocked(B.db.from('push_tokens').update({ user_id: B.id }).eq('token', tA).select())).blocked);
      await B.db.from('push_tokens').delete().eq('token', tA);
      const { data } = await admin.from('push_tokens').select('user_id').eq('token', tA).single();
      assert.equal(data.user_id, A.id);
    });
    test('ninguém registra token em nome de outro', async () => {
      assert.ok(
        (await writeBlocked(B.db.from('push_tokens').insert({ token: token(), user_id: A.id, platform: 'ios' }).select())).blocked,
      );
      assert.ok(
        (await writeBlocked(anonClient(env).from('push_tokens').insert({ token: token(), user_id: A.id, platform: 'ios' }).select()))
          .blocked,
      );
    });
    test('o titular não troca o dono do próprio token', async () => {
      assert.ok((await writeBlocked(A.db.from('push_tokens').update({ user_id: B.id }).eq('token', tA).select())).blocked);
    });
  });
});
