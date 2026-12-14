import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Screen, T } from '@/components/ui';
import { LEGAL, type LegalDoc } from '@/data/legal';
import { space } from '@/theme';

/** Termos de Uso ou Política de Privacidade (abre por cima do cadastro e da conta). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const text = LEGAL[(doc === 'privacy' ? 'privacy' : 'terms') as LegalDoc];

  return (
    <Screen edges={['bottom']}>
      <T v="h1">{text.title}</T>
      <T v="caption" muted>
        Atualizado em {text.updated}
      </T>
      {text.sections.map((s) => (
        <View key={s.heading} style={{ gap: space.xs }}>
          <T v="title" accessibilityRole="header">
            {s.heading}
          </T>
          {s.body.map((p) => (
            <T key={p} selectable>
              {p}
            </T>
          ))}
        </View>
      ))}
    </Screen>
  );
}
