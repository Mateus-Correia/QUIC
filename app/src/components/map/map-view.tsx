import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import ClickMap from './maplibre-map';
import type { MapInsets, MapMarker, MapPoint, MapRoute } from './types';

export type { MapInsets, MapMarker, MapPoint, MapRoute } from './types';

/** Centro padrão: Florianópolis (ponte Hercílio Luz). */
export const FLORIPA: MapPoint = { lat: -27.5935, lng: -48.5585 };

/**
 * Mapa de fundo das telas no estilo "app de mobilidade": ocupa o espaço do pai
 * e recebe marcadores e rotas. As cores vêm do tema (amarelo queimado).
 */
export function MapView({
  center = FLORIPA,
  zoom,
  markers,
  routes,
  fit = true,
  insets,
  onPress,
  onMarkerPress,
  style,
}: {
  center?: MapPoint;
  zoom?: number;
  markers?: MapMarker[];
  routes?: MapRoute[];
  fit?: boolean;
  insets?: MapInsets;
  onPress?: (point: MapPoint) => void;
  onMarkerPress?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { c, dark } = useTheme();
  // Objeto estável: um `colors` novo a cada render faria o mapa redesenhar e reenquadrar.
  const colors = useMemo(
    () => ({ route: c.mapRoute, routeMuted: c.mapRouteMuted, ink: c.text, surface: c.surface, primary: c.primary }),
    [c],
  );
  return (
    <View style={[StyleSheet.absoluteFill, style]} accessibilityLabel="Mapa">
      <ClickMap
        center={center}
        zoom={zoom}
        markers={markers}
        routes={routes}
        fit={fit}
        insets={insets}
        dark={dark}
        colors={colors}
        onPress={onPress ? async (p) => onPress(p) : undefined}
        onMarkerPress={onMarkerPress ? async (id) => onMarkerPress(id) : undefined}
        dom={{ scrollEnabled: false, contentInsetAdjustmentBehavior: 'never', style: { flex: 1 }, bounces: false }}
      />
    </View>
  );
}
