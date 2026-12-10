import type { LatLng } from './types.ts';

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Distância em linha reta (grande círculo), metros. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type NearestPoint = { point: LatLng; meters: number; segmentIndex: number; t: number };

/**
 * Ponto mais próximo de `p` no segmento a–b. Usa projeção equiretangular local
 * (erro desprezível nas distâncias urbanas de que tratamos, < 50 km).
 */
export function nearestPointOnSegment(p: LatLng, a: LatLng, b: LatLng): { point: LatLng; meters: number; t: number } {
  const kx = Math.cos(toRad(p.lat));
  const ax = (a.lng - p.lng) * kx;
  const ay = a.lat - p.lat;
  const bx = (b.lng - p.lng) * kx;
  const by = b.lat - p.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const point = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  return { point, meters: haversineMeters(p, point), t };
}

/** Ponto mais próximo de `p` numa polilinha. */
export function nearestPointOnPolyline(p: LatLng, line: LatLng[]): NearestPoint {
  if (line.length === 0) throw new RangeError('Polilinha vazia');
  if (line.length === 1) return { point: line[0], meters: haversineMeters(p, line[0]), segmentIndex: 0, t: 0 };
  let best: NearestPoint | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    const r = nearestPointOnSegment(p, line[i], line[i + 1]);
    if (best === null || r.meters < best.meters) best = { ...r, segmentIndex: i };
  }
  return best as NearestPoint;
}

export function distanceToPolylineMeters(p: LatLng, line: LatLng[]): number {
  return nearestPointOnPolyline(p, line).meters;
}
