import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/**
 * Ícones do lado do passageiro: SF Symbols no iOS e Material Symbols no
 * Android/web (os dois vêm do expo-symbols). Nada de emoji como ícone.
 */
const ICONS = {
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  work: { ios: 'briefcase.fill', android: 'work', web: 'work' },
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  walk: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  door: { ios: 'door.left.hand.open', android: 'door_front', web: 'door_front' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
  car: { ios: 'car.fill', android: 'directions_car', web: 'directions_car' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  seat: { ios: 'person.2.fill', android: 'event_seat', web: 'event_seat' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  swap: { ios: 'arrow.up.arrow.down', android: 'swap_vert', web: 'swap_vert' },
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
