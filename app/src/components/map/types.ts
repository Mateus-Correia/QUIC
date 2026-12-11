/** Tipos do mapa compartilhados entre o lado nativo e o componente DOM (precisam ser serializáveis). */

export type MapPoint = { lat: number; lng: number };

/**
 * - origin / destination: ponta da viagem do usuário (casa, trabalho, destino digitado);
 * - pickup / dropoff: embarque e desembarque sugeridos por um match;
 * - stop: parada intermediária de quem publica a carona;
 * - me: posição atual.
 */
export type MapMarkerKind = 'origin' | 'destination' | 'pickup' | 'dropoff' | 'stop' | 'me';

export type MapMarker = { id: string; point: MapPoint; kind: MapMarkerKind; label?: string };

/** primary = rota em destaque; muted = alternativa; walk = trecho a pé (tracejado). */
export type MapRouteTone = 'primary' | 'muted' | 'walk';

export type MapRoute = { id: string; points: MapPoint[]; tone: MapRouteTone };

/** Espaço (px) coberto por barras e painéis sobre o mapa, para o enquadramento não ficar escondido. */
export type MapInsets = { top: number; bottom: number; left: number; right: number };

export type MapColors = {
  route: string;
  routeMuted: string;
  ink: string;
  surface: string;
  primary: string;
};
