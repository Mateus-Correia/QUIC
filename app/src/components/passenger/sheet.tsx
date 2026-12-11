import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useTheme } from '@/theme';
import tokens from '@/theme/tokens.json';

/**
 * Painel fixo na base da tela, por cima do mapa (estilo app de mobilidade):
 * cantos de cima arredondados, "pegador" e sombra suave. Ocupa no máximo
 * `maxRatio` da altura da tela e informa a própria altura para o mapa
 * enquadrar as rotas acima dele.
 */
export function BottomSheet({
  children,
  onHeight,
  maxRatio = 0.6,
  testID,
}: {
  children: ReactNode;
  onHeight?: (height: number) => void;
  maxRatio?: number;
  testID?: string;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Em tela larga (web/tablet) o painel não estica: fica centralizado, com largura de celular grande.
  const side = Math.max(0, (width - MAX_WIDTH) / 2);
  const s = tokens.shadow.sheet;
  return (
    <View
      testID={testID}
      onLayout={(e) => onHeight?.(Math.round(e.nativeEvent.layout.height))}
      style={[
        styles.sheet,
        {
          maxHeight: Math.round(height * maxRatio),
          left: side,
          right: side,
          paddingBottom: insets.bottom + space.md,
          backgroundColor: c.surface,
          borderColor: c.border,
          shadowColor: s.color,
          shadowOpacity: s.opacity,
          shadowRadius: s.radius,
          shadowOffset: { width: 0, height: s.offsetY },
          elevation: s.elevation,
        },
      ]}>
      <View style={[styles.grabber, { backgroundColor: c.border }]} />
      {children}
    </View>
  );
}

const MAX_WIDTH = 640;

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.sm,
    paddingHorizontal: space.md,
    gap: space.md,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.pill, marginBottom: space.xs },
});
