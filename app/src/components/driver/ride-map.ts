/**
 * Pinos e linha do mapa do motorista: partida, paradas intermediárias, destino e a
 * rota base (do servidor, ou reta entre os pontos enquanto ele preenche /publish).
 */
import type { MapMarker, MapPoint, MapRoute } from '@/components/map/types';
import type { RidePlace } from '@/lib/driver-api';

export function rideMap({
  origin,
  destination,
  stops,
  routeLine,
}: {
  origin: RidePlace | null;
  destination: RidePlace | null;
  stops: (RidePlace | null)[];
  routeLine?: MapPoint[];
}): { markers: MapMarker[]; routes: MapRoute[] } {
  const markers: MapMarker[] = [];
  const pt = (p: RidePlace): MapPoint => ({ lat: p.lat, lng: p.lng });
  if (origin) markers.push({ id: 'origin', point: pt(origin), kind: 'origin', label: origin.label });
  stops.forEach((s, i) => {
    if (s) markers.push({ id: `stop-${i}`, point: pt(s), kind: 'stop', label: s.label });
  });
  if (destination) markers.push({ id: 'destination', point: pt(destination), kind: 'destination', label: destination.label });

  const routes: MapRoute[] = [];
  const line =
    routeLine && routeLine.length >= 2
      ? routeLine
      : origin && destination
        ? [origin, ...stops.filter((s): s is RidePlace => !!s), destination].map(pt)
        : null;
  if (line) routes.push({ id: 'ride', points: line, tone: 'primary' });
  return { markers, routes };
}
