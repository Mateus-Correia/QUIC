import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Logo } from '@/components/logo';
import { Button, Row, Screen, T } from '@/components/ui';
import { space, useTheme } from '@/theme';

const POINTS = [
  { n: '1', t: 'Diga seu trajeto de todo dia', d: 'Casa, trabalho e o horário que você quer chegar.' },
  { n: '2', t: 'Entre num Grupo Click', d: 'Gente que já faz o mesmo caminho, com desvio mínimo.' },
  { n: '3', t: 'Pague o mês e pronto', d: 'Preço fixo, sem surpresa. Menos carros na rua.' },
];

export default function Welcome() {
  const { c } = useTheme();
  return (
    <Screen
      footer={
        <>
          <Button testID="welcome-start" title="Começar" onPress={() => router.push('/phone')} />
          <T v="caption" muted center>
            Ao continuar você aceita os Termos e a Política de Privacidade.
          </T>
        </>
      }>
      <View style={{ marginTop: space.xl }}>
        <Logo size={36} />
      </View>
      <T v="display" style={{ marginTop: space.lg }}>
        Seu trajeto de todo dia, dividido.
      </T>
      <T v="bodyLg" muted>
        Carona fixa por mês, com quem já vai pelo mesmo caminho. Mais barato que corrida, mais rápido que ônibus.
      </T>
      <View style={{ gap: space.md, marginTop: space.lg }}>
        {POINTS.map((p) => (
          <Row key={p.n} gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={[styles.num, { backgroundColor: c.primarySoft }]}>
              <T v="body" color={c.primaryInk} style={{ fontWeight: '700' }}>
                {p.n}
              </T>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="bodyLg" style={{ fontWeight: '700' }}>
                {p.t}
              </T>
              <T muted>{p.d}</T>
            </View>
          </Row>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  num: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
