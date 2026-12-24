import type { LatLng } from './types.ts';
import { haversineMeters } from './geo.ts';

/**
 * Fonte de tempos de viagem entre dois pontos. Hoje: haversine. Fase 1: OSRM
 * (tabela /table pré-carregada para os pontos do lote, ver docs/backend/arquitetura.md).
 */
export interface TravelTimeProvider {
  /** Minutos de carro de a até b. */
  minutes(a: LatLng, b: LatLng): number;
  /** Km de carro de a até b (opcional; usado no preço). */
  km?(a: LatLng, b: LatLng): number;
}

export type HaversineOptions = {
  /** Fator de sinuosidade da malha viária sobre a linha reta. Padrão 1,3. */
  sinuosity?: number;
  /** Velocidade média urbana em km/h, já considerando semáforos e trânsito de pico. Padrão 30. */
  speedKmh?: number;
  /**
   * Minutos fixos por trecho com deslocamento (parar e embarcar alguém). Padrão 0.
   * Sem isso, trechos curtos saem rápidos demais e longos, lentos demais. Cuidado:
   * cada passageiro encaixado cria trechos novos, então isso entra no desvio.
   */
  stopMinutes?: number;
};

/**
 * Calibração para Florianópolis (dez/2026). Trindade (UFSC) → Sapiens Parque: Google Maps
 * 24,7–25,1 km e 20–35 min no pico das 8h (contrafluxo pela SC-401); a linha reta dá
 * ~17,8 km, então a sinuosidade real é ~1,4 (a malha contorna morros e baías). Com
 * 45 km/h: ~24,9 km e ~33 min, no limite de cima do Google (folga para o pico).
 * Sem minutos fixos por parada: eles entrariam no desvio do motorista e tirariam do
 * grupo até quem está em cima da rota (limite mínimo de desvio do app é 3 min).
 */
export const FLORIPA_TRAVEL: Required<HaversineOptions> = { sinuosity: 1.4, speedKmh: 45, stopMinutes: 0 };

/** Estimativa offline: distância haversine × sinuosidade ÷ velocidade média. */
export class HaversineProvider implements TravelTimeProvider {
  readonly sinuosity: number;
  readonly speedKmh: number;
  readonly stopMinutes: number;

  constructor(options: HaversineOptions = {}) {
    this.sinuosity = options.sinuosity ?? 1.3;
    this.speedKmh = options.speedKmh ?? 30;
    this.stopMinutes = options.stopMinutes ?? 0;
    if (this.sinuosity < 1) throw new RangeError('sinuosity deve ser ≥ 1');
    if (this.speedKmh <= 0) throw new RangeError('speedKmh deve ser > 0');
    if (this.stopMinutes < 0) throw new RangeError('stopMinutes deve ser ≥ 0');
  }

  km(a: LatLng, b: LatLng): number {
    return (haversineMeters(a, b) / 1000) * this.sinuosity;
  }

  minutes(a: LatLng, b: LatLng): number {
    const km = this.km(a, b);
    // Ponto repetido (mesmo lugar) não custa a parada.
    return km < 0.001 ? 0 : this.stopMinutes + (km / this.speedKmh) * 60;
  }
}

/**
 * Memoiza um provider (útil quando o provider real faz I/O ou é caro).
 * Chave com 5 casas decimais (~1 m).
 */
export class CachedProvider implements TravelTimeProvider {
  readonly inner: TravelTimeProvider;
  private readonly minCache = new Map<string, number>();
  private readonly kmCache = new Map<string, number>();

  constructor(inner: TravelTimeProvider) {
    this.inner = inner;
  }

  private key(a: LatLng, b: LatLng): string {
    return `${a.lat.toFixed(5)},${a.lng.toFixed(5)}>${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;
  }

  minutes(a: LatLng, b: LatLng): number {
    const k = this.key(a, b);
    let v = this.minCache.get(k);
    if (v === undefined) {
      v = this.inner.minutes(a, b);
      this.minCache.set(k, v);
    }
    return v;
  }

  km(a: LatLng, b: LatLng): number {
    const k = this.key(a, b);
    let v = this.kmCache.get(k);
    if (v === undefined) {
      v = providerKm(this.inner, a, b);
      this.kmCache.set(k, v);
    }
    return v;
  }

  get size(): number {
    return this.minCache.size;
  }
}

/** Km pelo provider; se ele não informar km, estima pelos minutos a `fallbackSpeedKmh`. */
export function providerKm(provider: TravelTimeProvider, a: LatLng, b: LatLng, fallbackSpeedKmh = 30): number {
  if (typeof provider.km === 'function') return provider.km(a, b);
  return (provider.minutes(a, b) / 60) * fallbackSpeedKmh;
}
