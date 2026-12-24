import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Children, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { Enter, motion } from './motion';

import { cardShadow, fonts, fontSize, radius, space, useTheme } from '@/theme';

/* ---------- Texto ---------- */

type Variant = 'display' | 'h1' | 'h2' | 'title' | 'bodyLg' | 'body' | 'caption' | 'label';

const variantStyle: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.bold, fontSize: fontSize.display, lineHeight: fontSize.display * 1.1, letterSpacing: -1 },
  h1: { fontFamily: fonts.bold, fontSize: fontSize.h1, lineHeight: fontSize.h1 * 1.15, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.bold, fontSize: fontSize.h2, lineHeight: fontSize.h2 * 1.2, letterSpacing: -0.3 },
  title: { fontFamily: fonts.bold, fontSize: fontSize.title, lineHeight: fontSize.title * 1.25 },
  bodyLg: { fontFamily: fonts.regular, fontSize: fontSize.bodyLg, lineHeight: fontSize.bodyLg * 1.45 },
  body: { fontFamily: fonts.regular, fontSize: fontSize.body, lineHeight: fontSize.body * 1.45 },
  caption: { fontFamily: fonts.regular, fontSize: fontSize.caption, lineHeight: fontSize.caption * 1.4 },
  label: { fontFamily: fonts.medium, fontSize: fontSize.caption, letterSpacing: 0.6, textTransform: 'uppercase' },
};

export function T({
  v = 'body',
  muted,
  color,
  center,
  style,
  children,
  ...rest
}: {
  v?: Variant;
  muted?: boolean;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  testID?: string;
  selectable?: boolean;
  onPress?: () => void;
  accessibilityRole?: TextProps['accessibilityRole'];
  accessibilityLiveRegion?: TextProps['accessibilityLiveRegion'];
}) {
  const { c } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        variantStyle[v],
        { color: color ?? (muted ? c.textMuted : c.text) },
        center && { textAlign: 'center' },
        style,
      ]}>
      {children}
    </Text>
  );
}

/* ---------- Tela ---------- */

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  footer,
  contentStyle,
  tabs,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** Tela dentro das abas: na web a barra de abas fica no topo e precisa de espaço. */
  tabs?: boolean;
}) {
  const { c } = useTheme();
  const webTabs = tabs && Platform.OS === 'web' ? { paddingTop: 80 } : null;
  // Cada bloco da tela entra em sequência (o key do React mantém quem já entrou;
  // um erro que aparece depois entra sozinho).
  const staggered = Children.toArray(children).map((child, i) => (
    <Enter key={(child as { key?: string }).key ?? i} index={i} style={styles.stagger}>
      {child}
    </Enter>
  ));
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.screenContent, webTabs, contentStyle]}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic">
      {staggered}
    </ScrollView>
  ) : (
    <Enter distance={0} style={[styles.screenContent, { flex: 1 }, webTabs, contentStyle]}>
      {children}
    </Enter>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {body}
      {footer ? (
        <Enter delay={motion.stagger * 3} distance={18} style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.bg }]}>
          {footer}
        </Enter>
      ) : null}
    </SafeAreaView>
  );
}

/* ---------- Botão ---------- */

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  testID,
  icon,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  icon?: ReactNode;
}) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: c.surfaceAlt, ghost: 'transparent', danger: c.danger }[kind];
  const pressedBg = { primary: c.primaryPressed, secondary: c.border, ghost: c.surfaceAlt, danger: c.danger }[kind];
  const fg = { primary: c.onPrimary, secondary: c.text, ghost: c.primaryInk, danger: '#FFFFFF' }[kind];
  const off = disabled || loading;
  // Toque: o botão afunda um pouco e volta com mola.
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const spring = (to: number) => {
    scale.set(withSpring(to, { damping: 18, stiffness: 420, mass: 0.6, reduceMotion: ReduceMotion.System }));
  };
  return (
    <Animated.View style={pressStyle}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ disabled: !!off, busy: !!loading }}
        disabled={off}
        onPressIn={() => spring(0.97)}
        onPressOut={() => spring(1)}
        onPress={() => {
          if (Platform.OS !== 'web') Haptics.selectionAsync();
          onPress?.();
        }}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? pressedBg : bg, opacity: off ? 0.45 : 1 },
        ]}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <View style={styles.row}>
            {icon}
            <Text style={[variantStyle.bodyLg, { fontFamily: fonts.bold, color: fg }]}>{title}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/* ---------- Card ---------- */

export function Card({
  children,
  onPress,
  style,
  testID,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  const base = [styles.card, cardShadow(c), { borderColor: c.border }, style];
  if (!onPress)
    return (
      <View testID={testID} style={base}>
        {children}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { transform: [{ scale: 0.985 }], opacity: 0.92 }]}>
      {children}
    </Pressable>
  );
}

/* ---------- Chip / Pill ---------- */

export function Chip({
  label,
  selected,
  onPress,
  testID,
  accessibilityLabel,
  grow,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  grow?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={[
        styles.chip,
        grow && { flex: 1, minWidth: 0, paddingHorizontal: 0 },
        {
          backgroundColor: selected ? c.primary : c.surface,
          borderColor: selected ? c.primary : c.border,
        },
      ]}>
      <Text style={[variantStyle.body, { fontFamily: fonts.bold, color: selected ? c.onPrimary : c.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'primary' | 'warning' | 'success' }) {
  const { c } = useTheme();
  const map = {
    neutral: { bg: c.surfaceAlt, fg: c.textMuted },
    primary: { bg: c.primarySoft, fg: c.primaryInk },
    warning: { bg: c.surfaceAlt, fg: c.warning },
    success: { bg: c.primarySoft, fg: c.success },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg }]}>
      <Text style={[variantStyle.caption, { fontFamily: fonts.bold, color: map.fg }]}>{label}</Text>
    </View>
  );
}

/* ---------- Campo ---------- */

export function Field({ label, icon, ...props }: TextInputProps & { label: string; icon?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <T v="label" muted>
        {label}
      </T>
      <View style={[styles.field, { backgroundColor: c.surface, borderColor: c.border }]}>
        {icon}
        <TextInput
          placeholderTextColor={c.textMuted}
          accessibilityLabel={label}
          {...props}
          style={[
            variantStyle.bodyLg,
            { flex: 1, color: c.text, paddingVertical: 0 },
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle),
          ]}
        />
      </View>
    </View>
  );
}

/* ---------- Diversos ---------- */

export function Avatar({ name, size = 44, uri }: { name: string; size?: number; uri?: string | null }) {
  const { c } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[box, { backgroundColor: c.primarySoft }]}
        contentFit="cover"
        transition={150}
        accessibilityLabel={`Foto de ${name}`}
      />
    );
  }
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View style={[box, { backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.38, color: c.primaryInk }}>{initials}</Text>
    </View>
  );
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: space.sm }} />;
}

export function Row({ children, gap = space.sm, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, { gap }, style]}>{children}</View>;
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="title">{value}</T>
      <T v="caption" muted>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  stagger: { gap: space.md },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, borderTopWidth: StyleSheet.hairlineWidth, gap: space.sm },
  button: { minHeight: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { borderRadius: radius.lg, padding: space.md, gap: space.sm, borderWidth: StyleSheet.hairlineWidth },
  chip: { minWidth: 44, height: 44, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 54, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.md },
});
