import { useColorScheme } from 'react-native';

import tokens from './tokens.json';

export type Palette = typeof tokens.color;

export const radius = tokens.radius;
export const space = tokens.space;
export const fontSize = tokens.font.size;
export const fonts = {
  regular: 'Click-Regular',
  medium: 'Click-Medium',
  bold: 'Click-Bold',
};

export function cardShadow(c: Palette) {
  const s = tokens.shadow.card;
  return {
    shadowColor: s.color,
    shadowOpacity: s.opacity,
    shadowRadius: s.radius,
    shadowOffset: { width: 0, height: s.offsetY },
    elevation: s.elevation,
    backgroundColor: c.surface,
  };
}

export function useTheme() {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  return { c: (dark ? tokens.colorDark : tokens.color) as Palette, dark };
}
