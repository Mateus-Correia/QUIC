import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/**
 * Ícones do lado do motorista: SF Symbols no iOS e Material Symbols no
 * Android/web (os dois vêm do expo-symbols). Nada de emoji como ícone.
 */
const ICONS = {
  car: { ios: 'car.fill', android: 'directions_car', web: 'directions_car' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  origin: { ios: 'smallcircle.filled.circle', android: 'trip_origin', web: 'trip_origin' },
  flag: { ios: 'flag.fill', android: 'flag', web: 'flag' },
  map: { ios: 'map', android: 'map', web: 'map' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  seat: { ios: 'person.2.fill', android: 'group', web: 'group' },
  detour: { ios: 'arrow.triangle.branch', android: 'alt_route', web: 'alt_route' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  wallet: { ios: 'creditcard', android: 'payments', web: 'payments' },
} satisfies Record<string, SymbolName>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={color}
      weight="semibold"
      // Sem símbolo na plataforma: um espaço do mesmo tamanho (não quebra o layout).
      fallback={<View style={{ width: size, height: size }} />}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}
