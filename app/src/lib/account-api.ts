/**
 * Conta do usuário: nome, aceite dos termos, foto, e-mail e contato de confiança.
 * Tudo direto no Supabase (Auth, PostgREST e Storage), protegido pela RLS e pelas
 * regras da migração 0006 (docs/backend/api.md, seção 0).
 */
import { randomUUID } from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { phoneDigits } from './format';
import { supabase } from './supabase';

/** Versão em vigor dos Termos de Uso e da Política de Privacidade (data da publicação). */
export const LEGAL_VERSION = '2026-12-14';

const AVATAR_BUCKET = 'avatars';

function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

export type Account = {
  /** Nome completo (só o titular vê). null = ainda não completou o cadastro. */
  fullName: string | null;
  avatarPath: string | null;
  /** E-mail confirmado. */
  email: string | null;
  /** E-mail esperando o código de confirmação. */
  pendingEmail: string | null;
  emergencyName: string | null;
  /** 11 dígitos (DDD + número). */
  emergencyPhone: string | null;
  /** Aceitou a versão em vigor dos termos e da política de privacidade. */
  consentOk: boolean;
};

export async function loadAccount(userId: string): Promise<Account> {
  const client = db();
  const [priv, prof, consents, auth] = await Promise.all([
    client.from('profile_private').select('full_name, emergency_name, emergency_phone').eq('user_id', userId).maybeSingle(),
    client.from('profiles').select('avatar_path').eq('id', userId).single(),
    client.from('consents').select('document').eq('version', LEGAL_VERSION),
    client.auth.getUser(),
  ]);
  if (priv.error) throw priv.error;
  if (prof.error) throw prof.error;
  if (consents.error) throw consents.error;
  const docs = new Set((consents.data ?? []).map((r) => r.document as string));
  const user = auth.data.user;
  return {
    fullName: priv.data?.full_name ?? null,
    avatarPath: prof.data.avatar_path ?? null,
    email: user?.email && user.email_confirmed_at ? user.email : null,
    pendingEmail: user?.new_email ?? null,
    emergencyName: priv.data?.emergency_name ?? null,
    emergencyPhone: priv.data?.emergency_phone ? phoneDigits(priv.data.emergency_phone) : null,
    consentOk: docs.has('terms') && docs.has('privacy'),
  };
}

/** Grava o nome completo. O banco deriva o nome público ("Ana R.") a partir dele. */
export async function saveFullName(userId: string, fullName: string) {
  const name = fullName.trim().replace(/\s+/g, ' ');
  const client = db();
  const current = await client.from('profile_private').select('user_id').eq('user_id', userId).maybeSingle();
  if (current.error) throw current.error;
  const { error } = current.data
    ? await client.from('profile_private').update({ full_name: name }).eq('user_id', userId)
    : await client.from('profile_private').insert({ user_id: userId, full_name: name });
  if (error) throw error;
}

/** Registra o aceite da versão em vigor. Aceitar de novo a mesma versão não muda nada. */
export async function acceptLegal() {
  const { error } = await db()
    .from('consents')
    .insert([
      { document: 'terms', version: LEGAL_VERSION },
      { document: 'privacy', version: LEGAL_VERSION },
    ]);
  if (error && error.code !== '23505') throw error; // 23505 = já aceito
}

/** URL pública da foto (bucket "avatars" do próprio Supabase). */
export function avatarUrl(path: string | null) {
  if (!path || !supabase) return null;
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Reduz a foto para 512 px (JPEG), envia para a pasta do usuário com nome aleatório
 * e troca no perfil. A foto anterior é apagada. Devolve o novo caminho.
 */
export async function uploadAvatar(userId: string, localUri: string, previous: string | null) {
  const client = db();
  // Quadrado central de 512 px. No celular o seletor já recorta; na web, não.
  // (Medidas explícitas: na web o resize não calcula o outro lado sozinho.)
  const original = await ImageManipulator.manipulate(localUri, { maxWidth: 2048, maxHeight: 2048 }).renderAsync();
  const side = Math.min(original.width, original.height);
  const rendered = await ImageManipulator.manipulate(original)
    .crop({
      originX: Math.floor((original.width - side) / 2),
      originY: Math.floor((original.height - side) / 2),
      width: side,
      height: side,
    })
    .resize({ width: 512, height: 512 })
    .renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const body = await (await fetch(saved.uri)).arrayBuffer();

  const path = `${userId}/${randomUUID().replace(/-/g, '')}.jpg`;
  const up = await client.storage.from(AVATAR_BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;

  const { error } = await client.from('profiles').update({ avatar_path: path }).eq('id', userId);
  if (error) {
    await client.storage.from(AVATAR_BUCKET).remove([path]);
    throw error;
  }
  if (previous) await client.storage.from(AVATAR_BUCKET).remove([previous]);
  return path;
}

export async function removeAvatar(userId: string, previous: string | null) {
  const client = db();
  const { error } = await client.from('profiles').update({ avatar_path: null }).eq('id', userId);
  if (error) throw error;
  if (previous) await client.storage.from(AVATAR_BUCKET).remove([previous]);
}

/** Pede a inclusão/troca do e-mail: chega um código de 6 dígitos no endereço novo. */
export async function requestEmail(email: string) {
  const { error } = await db().auth.updateUser({ email: email.trim().toLowerCase() });
  if (error) throw error;
}

/** Confere o código. Só depois disso o e-mail passa a valer. */
export async function confirmEmail(email: string, code: string) {
  const { error } = await db().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email_change' });
  if (error) throw error;
}

/** Contato de confiança. `phone` = 11 dígitos; vazio apaga o contato. */
export async function saveEmergency(userId: string, name: string, phone: string) {
  const digits = phoneDigits(phone);
  const { error } = await db()
    .from('profile_private')
    .update({
      emergency_name: name.trim() || null,
      emergency_phone: digits ? `+55${digits}` : null,
    })
    .eq('user_id', userId);
  if (error) throw error;
}
