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
};

/** Estimativa offline: distância haversine × sinuosidade ÷ velocidade média. */
export class HaversineProvider implements TravelTimeProvider {
  readonly sinuosity: number;
  readonly speedKmh: number;

  constructor(options: HaversineOptions = {}) {
    this.sinuosity = options.sinuosity ?? 1.3;
    this.speedKmh = options.speedKmh ?? 30;
    if (this.sinuosity < 1) throw new RangeError('sinuosity deve ser ≥ 1');
    if (this.speedKmh <= 0) throw new RangeError('speedKmh deve ser > 0');
  }

  km(a: LatLng, b: LatLng): number {
    return (haversineMeters(a, b) / 1000) * this.sinuosity;
  }

  minutes(a: LatLng, b: LatLng): number {
    return (this.km(a, b) / this.speedKmh) * 60;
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
