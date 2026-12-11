import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DriverHome } from '@/components/home/driver-home';
import { PassengerHome } from '@/components/home/passenger-home';
import { T } from '@/components/ui';
import { useApp } from '@/store/app-store';
import { cardShadow, radius, useTheme } from '@/theme';

type Mode = 'passenger' | 'driver';

/**
 * Aba inicial: mapa. Passageiro busca carona; motorista publica e acompanha a sua.
 * Quem escolheu "Os dois" alterna entre os modos por um seletor sobre o mapa.
 */
export default function HomeTab() {
  const { role, myRide } = useApp();
  // Até a pessoa escolher, o modo segue a carona publicada (que chega depois do hydrate).
  const [picked, setPicked] = useState<Mode | null>(null);
  const mode: Mode = picked ?? (myRide ? 'driver' : 'passenger');

  if (role === 'driver') return <DriverHome />;
  if (role !== 'both') return <PassengerHome />;
  return (
    <View style={{ flex: 1 }}>
      {mode === 'driver' ? <DriverHome /> : <PassengerHome />}
      <ModeSwitch mode={mode} onChange={setPicked} />
    </View>
  );
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const top = Platform.OS === 'web' ? 80 : insets.top + 8;
  const options: { key: Mode; label: string }[] = [
    { key: 'passenger', label: 'Passageiro' },
    { key: 'driver', label: 'Motorista' },
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={[
        {
          position: 'absolute',
          top,
          right: 16,
          flexDirection: 'row',
          padding: 4,
          gap: 4,
          borderRadius: radius.pill,
          backgroundColor: c.surface,
        },
        cardShadow(c),
      ]}>
      {options.map((o) => {
        const on = o.key === mode;
        return (
          <Pressable
            key={o.key}
            testID={`home-mode-${o.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={{
              minHeight: 36,
              paddingHorizontal: 14,
              justifyContent: 'center',
              borderRadius: radius.pill,
              backgroundColor: on ? c.primary : 'transparent',
            }}>
            <T v="caption" color={on ? c.onPrimary : c.text} style={{ fontWeight: '700' }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
