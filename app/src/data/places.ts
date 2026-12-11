/**
 * Lugares conhecidos da Grande Florianópolis (teste fechado da Fase 1).
 * Enquanto não há busca de endereço (geocodificação), a rotina é montada a
 * partir desta lista: bairros de origem e polos de emprego/estudo.
 */
import type { LatLng } from './types';

export type Place = LatLng & { label: string; kind: 'bairro' | 'polo' };

export const PLACES: Place[] = [
  { label: 'Trindade', lat: -27.5890, lng: -48.5185, kind: 'bairro' },
  { label: 'Carvoeira', lat: -27.6020, lng: -48.5262, kind: 'bairro' },
  { label: 'Pantanal', lat: -27.6030, lng: -48.5150, kind: 'bairro' },
  { label: 'Itacorubi', lat: -27.5850, lng: -48.5060, kind: 'bairro' },
  { label: 'Córrego Grande', lat: -27.5950, lng: -48.5050, kind: 'bairro' },
  { label: 'Saco dos Limões', lat: -27.6115, lng: -48.5375, kind: 'bairro' },
  { label: 'Campeche', lat: -27.6800, lng: -48.5030, kind: 'bairro' },
  { label: 'Rio Tavares', lat: -27.6450, lng: -48.4900, kind: 'bairro' },
  { label: 'Estreito', lat: -27.5900, lng: -48.5800, kind: 'bairro' },
  { label: 'Coqueiros', lat: -27.6070, lng: -48.5720, kind: 'bairro' },
  { label: 'Kobrasol, São José', lat: -27.5900, lng: -48.6160, kind: 'bairro' },
  { label: 'Campinas, São José', lat: -27.5985, lng: -48.6095, kind: 'bairro' },
  { label: 'Canasvieiras', lat: -27.4330, lng: -48.4620, kind: 'bairro' },
  { label: 'Centro — Praça XV', lat: -27.5969, lng: -48.5495, kind: 'polo' },
  { label: 'UFSC — Reitoria', lat: -27.6000, lng: -48.5190, kind: 'polo' },
  { label: 'Hospital Universitário', lat: -27.6010, lng: -48.5230, kind: 'polo' },
  { label: 'Sapiens Parque', lat: -27.4380, lng: -48.4890, kind: 'polo' },
  { label: 'Udesc — Itacorubi', lat: -27.5840, lng: -48.5010, kind: 'polo' },
  { label: 'Shopping Iguatemi', lat: -27.5880, lng: -48.5130, kind: 'polo' },
];

function norm(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Até `limit` lugares cujo nome contém o texto digitado (sem acento, sem caixa). */
export function searchPlaces(text: string, limit = 4): Place[] {
  const q = norm(text);
  if (q.length < 2) return [];
  return PLACES.filter((p) => norm(p.label).includes(q)).slice(0, limit);
}
