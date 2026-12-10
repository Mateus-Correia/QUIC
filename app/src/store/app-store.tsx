import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { DEFAULT_ROUTINE } from '@/data/mock';
import type { Role, Routine, Subscription } from '@/data/types';

type AppState = {
  phone: string;
  verified: boolean;
  name: string;
  role: Role | null;
  routine: Routine;
  subscription: Subscription | null;
};

type AppActions = {
  setPhone: (phone: string) => void;
  verify: () => void;
  setRole: (role: Role) => void;
  setRoutine: (routine: Routine) => void;
  subscribe: (groupId: string) => void;
  cancelSubscription: () => void;
  signOut: () => void;
};

const initial: AppState = {
  phone: '',
  verified: false,
  name: 'Você',
  role: null,
  routine: DEFAULT_ROUTINE,
  subscription: null,
};

const Ctx = createContext<(AppState & AppActions) | null>(null);

function makePin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Estado do app em memória (Fase 0, dados simulados).
 * Fase 1: sessão via Supabase Auth com token em expo-secure-store.
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initial);

  const value = useMemo(
    () => ({
      ...state,
      setPhone: (phone: string) => setState((s) => ({ ...s, phone })),
      verify: () => setState((s) => ({ ...s, verified: true })),
      setRole: (role: Role) => setState((s) => ({ ...s, role })),
      setRoutine: (routine: Routine) => setState((s) => ({ ...s, routine })),
      subscribe: (groupId: string) =>
        setState((s) => ({
          ...s,
          subscription: { groupId, startedAt: new Date().toISOString(), pin: makePin() },
        })),
      cancelSubscription: () => setState((s) => ({ ...s, subscription: null })),
      signOut: () => setState(initial),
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
