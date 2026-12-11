import 'react-native-url-polyfill/auto';

import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { authStorage } from './secure-session-storage';

/**
 * Cliente Supabase. Lê a URL e a chave pública de `app/.env.local`
 * (veja `app/.env.example`). Sem essas variáveis o app roda com os dados
 * simulados da Fase 0 — útil para demo e para o design.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseEnabled = Boolean(url && key);

export const supabase: SupabaseClient | null = supabaseEnabled
  ? createClient(url!, key!, {
      auth: {
        // Celular: sessão cifrada com AES-GCM, chave no Keychain/Keystore (veja secure-session-storage.ts).
        storage: authStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        lock: processLock,
      },
    })
  : null;

// No celular, o token só é renovado com o app em primeiro plano.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Número brasileiro com DDD (11 dígitos) → formato E.164 que o Supabase Auth espera. */
export function toE164(digits: string) {
  return `+55${digits.replace(/\D/g, '')}`;
}
