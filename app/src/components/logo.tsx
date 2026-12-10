import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { fonts, useTheme } from '@/theme';

import { T } from './ui';

/** "A rota que se fecha": arco de 270° (a rota do motorista) + ponto âmbar (o passageiro que encaixa). Ver brand/README.md. */
export function LogoSymbol({ size = 48, color, accent }: { size?: number; color?: string; accent?: string }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Click">
      <Path d="M 80 50 A 30 30 0 1 1 50 20" fill="none" stroke={color ?? c.primary} strokeWidth={14} strokeLinecap="round" />
      <Circle cx={71.21} cy={28.79} r={9} fill={accent ?? c.accent} />
    </Svg>
  );
}

export function Logo({ size = 40 }: { size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.25 }}>
      <LogoSymbol size={size} />
      <T v="h1" style={{ fontFamily: fonts.bold, fontSize: size * 0.9, color: c.text, letterSpacing: -1 }}>
        click
      </T>
    </View>
  );
}
