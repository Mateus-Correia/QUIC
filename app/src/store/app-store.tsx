import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { DEFAULT_ROUTINE, findGroups, getGroup } from '@/data/mock';
import type { Group, Role, Routine, Subscription } from '@/data/types';
import * as accountApi from '@/lib/account-api';
import * as api from '@/lib/api';
import * as driverApi from '@/lib/driver-api';
import type { MyRide, RideDraft } from '@/lib/driver-api';
import { phoneDigits, publicName } from '@/lib/format';
import { supabase, supabaseEnabled, toE164 } from '@/lib/supabase';

type AppState = {
  /** Sessão já carregada (do armazenamento ou do servidor). */
  ready: boolean;
  /** true = conectado ao Supabase; false = dados simulados da Fase 0. */
  online: boolean;
  userId: string | null;
  phone: string;
  verified: boolean;
  /** Nome público ("Ana R."), derivado do nome completo. */
  name: string;
  /** Nome completo (só o titular vê). null = cadastro ainda sem nome. */
  fullName: string | null;
  /** Nome informado e termos da versão em vigor aceitos. */
  onboarded: boolean;
  avatarPath: string | null;
  /** URL da foto (ou arquivo local, sem Supabase). */
  avatarUri: string | null;
  email: string | null;
  pendingEmail: string | null;
  emergency: { name: string; phone: string } | null;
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
  verifyCode: (code: string) => Promise<NextStep>;
  /** Primeiro acesso: nome completo + aceite dos termos. Devolve para onde segue. */
  completeOnboarding: (fullName: string) => Promise<'/role' | '/home'>;
  saveFullName: (fullName: string) => Promise<void>;
  /** Troca a foto (uri local escolhida na galeria) ou remove (null). */
  setAvatar: (localUri: string | null) => Promise<void>;
  /** Envia o código para o e-mail novo. */
  requestEmail: (email: string) => Promise<void>;
  /** Confere o código do e-mail pendente. */
  confirmEmail: (code: string) => Promise<void>;
  /** Contato de confiança (nome e celular vazios = apagar). */
  saveEmergency: (name: string, phone: string) => Promise<void>;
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
  fullName: null,
  onboarded: false,
  avatarPath: null,
  avatarUri: null,
  email: null,
  pendingEmail: null,
  emergency: null,
  role: null,
  routine: DEFAULT_ROUTINE,
  subscription: null,
  matches: null,
  myRide: null,
};

type NextStep = '/about-you' | '/role' | '/home';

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
    const [profile, account] = await Promise.all([api.loadProfile(userId), accountApi.loadAccount(userId)]);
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
      ...accountState(account),
      // Sem rotina = cadastro incompleto: volta para a escolha de papel.
      role: routine ? profile.role : null,
      routine: routine ?? DEFAULT_ROUTINE,
      myRide,
    }));
    return { routine, onboarded: !!account.fullName && account.consentOk };
  }

  /** Recarrega os dados da conta (depois de mudar e-mail, foto…). */
  async function refreshAccount(userId: string) {
    const account = await accountApi.loadAccount(userId);
    setState((s) => ({ ...s, ...accountState(account) }));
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
          return '/about-you';
        }
        const { data, error } = await supabase.auth.verifyOtp({ phone: toE164(state.phone), token: code, type: 'sms' });
        if (error) throw error;
        if (!data.user) throw new Error('Sessão não criada');
        const { routine, onboarded } = await hydrate(data.user.id, state.phone);
        if (!onboarded) return '/about-you';
        return routine ? '/home' : '/role';
      },

      completeOnboarding: async (fullName) => {
        if (state.userId) {
          await accountApi.saveFullName(state.userId, fullName);
          await accountApi.acceptLegal();
        }
        setState((s) => ({ ...s, fullName: fullName.trim(), name: publicName(fullName), onboarded: true }));
        return state.role ? '/home' : '/role';
      },

      saveFullName: async (fullName) => {
        if (state.userId) await accountApi.saveFullName(state.userId, fullName);
        setState((s) => ({ ...s, fullName: fullName.trim().replace(/\s+/g, ' '), name: publicName(fullName) }));
      },

      setAvatar: async (localUri) => {
        if (!state.userId) {
          setState((s) => ({ ...s, avatarUri: localUri }));
          return;
        }
        const path = localUri
          ? await accountApi.uploadAvatar(state.userId, localUri, state.avatarPath)
          : (await accountApi.removeAvatar(state.userId, state.avatarPath), null);
        setState((s) => ({ ...s, avatarPath: path, avatarUri: accountApi.avatarUrl(path) }));
      },

      requestEmail: async (email) => {
        if (state.userId) {
          await accountApi.requestEmail(email);
          await refreshAccount(state.userId);
        } else {
          setState((s) => ({ ...s, pendingEmail: email.trim().toLowerCase() }));
        }
      },

      confirmEmail: async (code) => {
        if (!state.pendingEmail) return;
        if (state.userId) {
          await accountApi.confirmEmail(state.pendingEmail, code);
          await refreshAccount(state.userId);
        } else {
          setState((s) => ({ ...s, email: s.pendingEmail, pendingEmail: null }));
        }
      },

      saveEmergency: async (name, phone) => {
        if (state.userId) await accountApi.saveEmergency(state.userId, name, phone);
        const digits = phoneDigits(phone);
        setState((s) => ({ ...s, emergency: name.trim() && digits ? { name: name.trim(), phone: digits } : null }));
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

function accountState(a: accountApi.Account) {
  return {
    fullName: a.fullName,
    onboarded: !!a.fullName && a.consentOk,
    avatarPath: a.avatarPath,
    avatarUri: accountApi.avatarUrl(a.avatarPath),
    email: a.email,
    pendingEmail: a.pendingEmail,
    emergency: a.emergencyName && a.emergencyPhone ? { name: a.emergencyName, phone: a.emergencyPhone } : null,
  };
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fora do AppProvider');
  return v;
}

/** Mensagem amigável para erros do Supabase Auth / rede. */
export function friendlyError(e: unknown): string {
  // Erros do Auth são Error; os do PostgREST/Storage podem vir como objeto { code, message }.
  const err = (e ?? {}) as { message?: string; code?: string };
  const msg = `${err.code ?? ''} ${err.message ?? String(e)}`;
  if (/expired|invalid/i.test(msg) && /otp|token/i.test(msg)) return 'Código inválido ou vencido. Confira e tente de novo.';
  if (/rate|too many|security purposes/i.test(msg)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  if (/email_exists|already been registered|already registered/i.test(msg)) return 'Esse e-mail já está em outra conta.';
  if (/email.*invalid|invalid.*email/i.test(msg)) return 'E-mail inválido. Confira e tente de novo.';
  if (/profile_private_full_name_format/i.test(msg)) return 'Esse nome não pode ser usado. Digite seu nome e sobrenome.';
  if (/exceeded|payload too large|maximum allowed size/i.test(msg)) return 'Foto grande demais. Escolha outra.';
  if (/network|fetch/i.test(msg)) return 'Sem conexão. Verifique a internet e tente de novo.';
  return 'Algo deu errado. Tente de novo em instantes.';
}
