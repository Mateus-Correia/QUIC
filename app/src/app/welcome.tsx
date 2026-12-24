import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { Logo } from '@/components/logo';
import { Enter } from '@/components/motion';
import { Button, Screen, T } from '@/components/ui';
import { radius, space, useTheme } from '@/theme';

/**
 * Tela inicial: uma ideia, uma imagem e duas portas (criar conta / entrar).
 * O "como funciona" fica para depois do cadastro, quando faz sentido.
 */
export default function Welcome() {
  return (
    <Screen
      scroll={false}
      footer={
        <>
          <Button testID="welcome-signup" title="Criar conta" onPress={() => router.push({ pathname: '/phone', params: { mode: 'signup' } })} />
          <Button
            testID="welcome-login"
            title="Entrar"
            kind="secondary"
            onPress={() => router.push({ pathname: '/phone', params: { mode: 'login' } })}
          />
          <T v="caption" muted center>
            Sem senha: você entra com um código por SMS.
          </T>
        </>
      }>
      <Enter index={0} style={{ marginTop: space.lg }}>
        <Logo size={32} />
      </Enter>
      <Enter index={1} style={styles.heroWrap}>
        <RouteHero />
      </Enter>
      <Enter index={2} style={{ gap: space.sm }}>
        <T v="display">Seu trajeto, dividido.</T>
        <T v="bodyLg" muted>
          Carona com quem já faz o seu caminho todo dia. Você escolhe por quanto tempo reservar.
        </T>
      </Enter>
    </Screen>
  );
}

/** Ilustração: a rota do motorista passando pela casa de dois passageiros até o destino. */
function RouteHero() {
  const { c } = useTheme();
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withDelay(
      600,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
        false,
        undefined,
        ReduceMotion.System,
      ),
    );
  }, [pulse]);

  // Onda que sai do destino: mostra que o trajeto "chega" lá, sem distrair.
  const ring = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.value),
    transform: [{ scale: 0.6 + pulse.value * 1.2 }],
  }));

  return (
    <View
      style={[styles.hero, { backgroundColor: c.primarySoft }]}
      accessible
      accessibilityLabel="Ilustração de uma rota de carro passando por dois passageiros até o destino">
      <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid meet">
        {/* quarteirões ao fundo */}
        {[
          [24, 22, 54, 34],
          [96, 14, 70, 30],
          [190, 26, 46, 40],
          [252, 12, 48, 52],
          [18, 132, 60, 44],
          [214, 140, 82, 40],
        ].map(([x, y, w, h], i) => (
          <Path key={i} d={`M${x} ${y}h${w}v${h}h-${w}z`} fill={c.surface} opacity={0.55} />
        ))}
        {/* rota */}
        <Path
          d="M 36 158 C 80 158, 92 104, 138 100 S 210 120, 236 82 S 270 40, 288 40"
          fill="none"
          stroke={c.primary}
          strokeWidth={7}
          strokeLinecap="round"
        />
        {/* partida do motorista */}
        <Circle cx={36} cy={158} r={9} fill={c.surface} stroke={c.text} strokeWidth={4} />
        {/* passageiros no caminho */}
        <Circle cx={138} cy={100} r={9} fill={c.text} />
        <Circle cx={236} cy={82} r={9} fill={c.text} />
        {/* destino */}
        <Circle cx={288} cy={40} r={11} fill={c.primary} stroke={c.surface} strokeWidth={4} />
      </Svg>
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: c.primary }, ring]} />
    </View>
  );
}

const HERO_H = 200;

const styles = StyleSheet.create({
  heroWrap: { flex: 1, justifyContent: 'center', minHeight: HERO_H },
  hero: { height: HERO_H, borderRadius: radius.lg, overflow: 'hidden' },
  // Centro do anel = destino (288, 40) no viewBox 320×200, que ocupa a caixa inteira em altura.
  ring: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    left: '90%',
    top: '20%',
    marginLeft: -22,
    marginTop: -22,
  },
});
