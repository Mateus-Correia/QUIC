import { Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { radius, space, useTheme } from '@/theme';

import { Icon, type IconName } from './icon';

/**
 * Linha de lugar (sugestão de busca ou atalho da rotina): ícone num círculo,
 * nome e uma linha de apoio. Alvo de toque com no mínimo 56 px.
 */
export function PlaceRow({
  title,
  subtitle,
  icon = 'pin',
  onPress,
  testID,
  accessibilityLabel,
  trailing = false,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  /** Mostra uma seta à direita (atalhos que já disparam a busca). */
  trailing?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.surfaceAlt }]}>
      <View style={[styles.icon, { backgroundColor: c.surfaceAlt }]}>
        <Icon name={icon} size={18} color={c.text} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <T v="bodyLg" numberOfLines={1} style={{ fontWeight: '700' }}>
          {title}
        </T>
        {subtitle ? (
          <T v="caption" muted numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {trailing && <Icon name="chevron" size={18} color={c.textMuted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    marginHorizontal: -space.sm,
    borderRadius: radius.md,
  },
  icon: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
