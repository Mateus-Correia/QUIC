import { Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { radius, space, useTheme } from '@/theme';

import { Icon } from './icon';

/** Seletor numérico − valor + (botões de 48 px). `label` vai para a acessibilidade. */
export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  format = (v) => String(v),
  testID,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
  testID?: string;
}) {
  const { c } = useTheme();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  const button = (dir: -1 | 1) => {
    const off = dir < 0 ? value <= min : value >= max;
    return (
      <Pressable
        testID={testID ? `${testID}-${dir < 0 ? 'minus' : 'plus'}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${dir < 0 ? 'Diminuir' : 'Aumentar'} ${label.toLowerCase()}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => set(value + dir)}
        hitSlop={4}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? c.border : c.surfaceAlt, opacity: off ? 0.4 : 1 },
        ]}>
        <Icon name={dir < 0 ? 'minus' : 'plus'} size={18} color={c.text} />
      </Pressable>
    );
  };
  return (
    <View testID={testID} style={styles.row}>
      {button(-1)}
      <View
        accessible
        accessibilityLabel={`${label}: ${format(value)}`}
        accessibilityLiveRegion="polite"
        style={styles.valueBox}>
        <T v="title" center>
          {format(value)}
        </T>
      </View>
      {button(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  button: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  valueBox: { minWidth: 32 },
});
