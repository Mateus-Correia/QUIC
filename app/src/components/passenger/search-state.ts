/**
 * Estado da busca do passageiro compartilhado entre a tela /search e o mapa do
 * Início. O store guarda só `matches`; aqui ficam o "buscando", o erro e o motivo
 * da lista vazia, que o Início precisa mostrar depois que o modal fecha.
 */
import { useSyncExternalStore } from 'react';

import type { Group } from '@/data/types';
import type { EmptyReason } from '@/lib/api';
import { friendlyError } from '@/store/app-store';

export type SearchStatus = { loading: boolean; error: string | null; empty: EmptyReason | null };

const IDLE: SearchStatus = { loading: false, error: null, empty: null };
let current: SearchStatus = IDLE;
const listeners = new Set<() => void>();

function set(next: SearchStatus) {
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export const getSearchStatus = () => current;

export function useSearchStatus() {
  return useSyncExternalStore(subscribe, getSearchStatus, getSearchStatus);
}

export function resetSearchStatus() {
  set(IDLE);
}

/** Roda a busca (searchMatches do store) guardando o estado. Devolve false se deu erro. */
export async function runSearch(search: () => Promise<{ groups: Group[]; empty: EmptyReason | null }>) {
  set({ loading: true, error: null, empty: null });
  try {
    const r = await search();
    set({ loading: false, error: null, empty: r.empty });
    return true;
  } catch (e) {
    set({ loading: false, error: friendlyError(e), empty: null });
    return false;
  }
}

/** Por que ninguém apareceu, na língua do usuário (mesmos textos de matches.tsx). */
export const EMPTY_TEXT: Record<EmptyReason, string> = {
  no_drivers: 'Ainda não tem motorista fazendo esse trajeto.',
  out_of_corridor: 'Nenhum motorista passa perto o bastante da sua origem e do seu destino.',
  no_common_days: 'Os motoristas desse caminho não vão nos dias que você escolheu.',
  car_full: 'Os carros desse caminho estão lotados no momento.',
  detour_too_long: 'Te buscar faria o motorista desviar demais do caminho dele.',
  passenger_delay: 'Te buscar atrasaria demais quem já está no grupo.',
  time_window: 'Os horários dos motoristas não batem com a sua chegada.',
  already_in_group: 'Você já está no grupo que faz esse caminho. Veja em Grupos.',
};

/** Texto do motivo; um motivo novo do servidor (app desatualizado) cai no texto genérico. */
export function emptyText(reason: string | null | undefined): string {
  return EMPTY_TEXT[reason as EmptyReason] ?? 'Ninguém fazendo esse trajeto agora.';
}
