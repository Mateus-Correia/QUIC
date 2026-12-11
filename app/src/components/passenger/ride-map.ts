/**
 * Monta pinos e linhas do mapa do passageiro a partir da rotina e das caronas.
 * Só usa dados que o próprio passageiro pode ver: os pontos dele e a prévia da
 * rota do motorista já sem as pontas (o servidor corta ~500 m de cada lado).
 */
import type { MapMarker, MapRoute } from '@/components/map/types';
import type { Group, Routine } from '@/data/types';

export function idleMap(routine: Routine): { markers: MapMarker[]; routes: MapRoute[] } {
  const markers: MapMarker[] = [];
  if (routine.originPoint) markers.push({ id: 'origin', point: routine.originPoint, kind: 'origin', label: routine.origin });
  return { markers, routes: [] };
}

export function ridesMap(
  routine: Routine,
  groups: Group[],
  selected: Group | undefined,
): { markers: MapMarker[]; routes: MapRoute[] } {
  const { originPoint: origin, destinationPoint: destination } = routine;
  const markers: MapMarker[] = [];
  const routes: MapRoute[] = [];

  // Rotas das outras caronas primeiro (apagadas); a selecionada por último, em destaque.
  for (const g of groups) {
    if (g.id === selected?.id || !g.routePreview || g.routePreview.length < 2) continue;
    routes.push({ id: `ride-${g.id}`, points: g.routePreview, tone: 'muted' });
  }
  if (selected?.routePreview && selected.routePreview.length >= 2) {
    routes.push({ id: `ride-${selected.id}`, points: selected.routePreview, tone: 'primary' });
  }

  if (origin) markers.push({ id: 'origin', point: origin, kind: 'origin', label: routine.origin });
  if (destination) markers.push({ id: 'destination', point: destination, kind: 'destination', label: routine.destination });

  if (selected) {
    const { pickupPoint, dropoffPoint } = selected;
    // Embarque/desembarque na porta coincidem com origem/destino: sem pino repetido.
    if (pickupPoint && selected.pickup.walkMeters > 0) {
      markers.push({ id: 'pickup', point: pickupPoint, kind: 'pickup', label: `Embarque ${selected.pickup.time}` });
      if (origin) routes.push({ id: 'walk-pickup', points: [origin, pickupPoint], tone: 'walk' });
    }
    if (dropoffPoint && selected.dropoff.walkMeters > 0) {
      markers.push({ id: 'dropoff', point: dropoffPoint, kind: 'dropoff', label: `Desembarque ${selected.dropoff.time}` });
      if (destination) routes.push({ id: 'walk-dropoff', points: [dropoffPoint, destination], tone: 'walk' });
    }
  }
  return { markers, routes };
}
