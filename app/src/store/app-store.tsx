import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { DEFAULT_ROUTINE, findGroups, getGroup } from '@/data/mock';
import type { Group, Role, Routine, Subscription } from '@/data/types';
import * as api from '@/lib/api';
import * as driverApi from '@/lib/driver-api';
import type { MyRide, RideDraft } from '@/lib/driver-api';
import { supabase, supabaseEnabled, toE164 } from '@/lib/supabase';

type AppState = {
  /** Sessão já carregada (do armazenamento ou do servidor). */
  ready: boolean;
  /** true = conectado ao Supabase; false = dados simulados da Fase 0. */
  online: boolean;
  userId: string | null;
  phone: string;
  verified: boolean;
  name: string;
  role: Role | null;
  routine: Routine;
  subscription: Subscription | null;
  /** Resultado da última busca (null = ainda não buscou). */
  matches: Group[] | null;
  /** Carona publicada pelo motorista (null = ainda não publicou). */
  myRide: MyRide | null;
};

type AppActions = {
  /** Envia o SMS com o código. `digits` = DDD + número (11 dígitos). */
  requestCode: (digits: string) => Promise<void>;
  /** Confere o código. Devolve para onde o usuário segue. */
  verifyCode: (code: string) => Promise<'/role' | '/home'>;
  setRole: (role: Role) => Promise<void>;
  setRoutine: (routine: Routine) => Promise<void>;
  /** Busca grupos para a rotina atual (Edge Function match-search ou dados simulados). */
  searchMatches: () => Promise<{ groups: Group[]; empty: api.EmptyReason | null }>;
  /** Grupo da última busca (ou dos dados simulados, sem Supabase). */
  groupById: (id: string | undefined) => Group | undefined;
  subscribe: (groupId: string) => void;
  cancelSubscription: () => void;
  signOut: () => Promise<void>;
  /** Motorista publica (ou edita) a carona: Edge Function ride-publish, ou local sem Supabase. */
  publishRide: (draft: RideDraft) => Promise<MyRide>;
  /** Pausa/retoma a carona publicada (pausada não aparece para novos passageiros). */
  setRidePaused: (paused: boolean) => Promise<void>;
};

const initial: AppState = {
  ready: !supabaseEnabled,
  online: supabaseEnabled,
  userId: null,
  phone: '',
  verified: false,
  name: 'Você',
  role: null,
  routine: DEFAULT_ROUTINE,
  subscription: null,
  matches: null,
  myRide: null,
};

const Ctx = createContext<(AppState & AppActions) | null>(null);

function makePin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** Telefone do Supabase ("5548999999999") → 11 dígitos usados nas telas. */
const localPhone = (p: string | undefined) => (p ?? '').replace(/\D/g, '').replace(/^55/, '');

/**
 * Estado do app. Com Supabase configurado, a sessão vem do Supabase Auth (SMS)
 * e perfil/rotina do banco. Sem ele, tudo fica em memória (Fase 0).
 * Assinatura e PIN ainda são locais: entram com as Edge Functions da Fase 1/2.
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initial);

  // Carrega perfil e rotina do usuário logado.
  async function hydrate(userId: string, phone: string) {
    const profile = await api.loadProfile(userId);
    const routine = await api.loadRoutine(profile.role);
    // Motorista: a carona publicada (falha aqui não impede de entrar no app).
    const myRide =
      profile.role === 'driver' || profile.role === 'both' ? await driverApi.loadMyRide().catch(() => null) : null;
    setState((s) => ({
      ...s,
      ready: true,
      userId,
      phone,
      verified: true,
      name: profile.displayName,
      // Sem rotina = cadastro incompleto: volta para a escolha de papel.
      role: routine ? profile.role : null,
      routine: routine ?? DEFAULT_ROUTINE,
      myRide,
    }));
    return routine;
  }

  useEffect(() => {
    if (!supabase) return;
    let alive = true;

    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!alive) return;
      if (!user) return setState((s) => ({ ...s, ready: true }));
      try {
        await hydrate(user.id, localPhone(user.phone));
      } catch {
        setState((s) => ({ ...s, ready: true }));
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setState({ ...initial, ready: true });
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AppState & AppActions>(
    () => ({
      ...state,

      requestCode: async (digits) => {
        if (supabase) {
          const { error } = await supabase.auth.signInWithOtp({ phone: toE164(digits) });
          if (error) throw error;
        }
        setState((s) => ({ ...s, phone: digits }));
      },

      verifyCode: async (code) => {
        if (!supabase) {
          setState((s) => ({ ...s, verified: true }));
          return '/role';
        }
        const { data, error } = await supabase.auth.verifyOtp({ phone: toE164(state.phone), token: code, type: 'sms' });
        if (error) throw error;
        if (!data.user) throw new Error('Sessão não criada');
        const routine = await hydrate(data.user.id, state.phone);
        return routine ? '/home' : '/role';
      },

      setRole: async (role) => {
        if (state.userId) await api.saveRole(state.userId, role);
        setState((s) => ({ ...s, role }));
      },

      setRoutine: async (routine) => {
        let id = routine.id;
        if (state.userId) id = await api.saveRoutine(state.userId, state.role, routine);
        setState((s) => ({ ...s, routine: { ...routine, id }, matches: null }));
      },

      searchMatches: async () => {
        const result = state.online
          ? await api.fetchMatches()
          : (() => {
              const groups = findGroups(state.routine);
              return { groups, empty: groups.length ? null : ('no_drivers' as const) };
            })();
        setState((s) => ({ ...s, matches: result.groups }));
        return result;
      },

      groupById: (id) => {
        if (!id) return undefined;
        return state.matches?.find((g) => g.id === id) ?? (state.online ? undefined : getGroup(id));
      },

      subscribe: (groupId) =>
        setState((s) => ({
          ...s,
          subscription: { groupId, startedAt: new Date().toISOString(), pin: makePin() },
        })),
      cancelSubscription: () => setState((s) => ({ ...s, subscription: null })),

      publishRide: async (draft) => {
        const ride = state.online ? await driverApi.publishRide(draft) : driverApi.localRide(draft, state.myRide);
        setState((s) => ({
          ...s,
          // O servidor promove 'passenger' a 'driver' e mantém 'both'.
          role: s.role === 'both' ? 'both' : 'driver',
          myRide: ride,
          // Para quem é só motorista, a rotina é o trajeto da carona (hydrate faz o mesmo).
          routine:
            s.role === 'both'
              ? s.routine
              : {
                  origin: ride.origin.label,
                  destination: ride.destination.label,
                  originPoint: { lat: ride.origin.lat, lng: ride.origin.lng },
                  destinationPoint: { lat: ride.destination.lat, lng: ride.destination.lng },
                  days: ride.days,
                  arrival: ride.arrival,
                },
          matches: s.role === 'both' ? s.matches : null,
        }));
        return ride;
      },

      setRidePaused: async (paused) => {
        if (!state.myRide) return;
        const ride = state.online
          ? await driverApi.setRidePaused(paused)
          : { ...state.myRide, status: paused ? ('paused' as const) : ('open' as const) };
        setState((s) => ({ ...s, myRide: ride }));
      },

      signOut: async () => {
        if (supabase) await supabase.auth.signOut();
        setState({ ...initial, ready: true });
      },
    }),
    [state],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fora do AppProvider');
  return v;
}

/** Mensagem amigável para erros do Supabase Auth / rede. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/expired|invalid/i.test(msg) && /otp|token/i.test(msg)) return 'Código inválido ou vencido. Confira e tente de novo.';
  if (/rate|too many|security purposes/i.test(msg)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  if (/network|fetch/i.test(msg)) return 'Sem conexão. Verifique a internet e tente de novo.';
  return 'Algo deu errado. Tente de novo em instantes.';
}
