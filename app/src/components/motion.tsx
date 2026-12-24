// Movimento do app num lugar só: entradas de tela, escalonamento e toque.
//
// As entradas usam valores animados (opacidade + deslocamento), e não as "layout
// animations" prontas do Reanimated: na web, dentro de uma área com rolagem, elas
// deixam cada bloco com position: absolute e a tela se sobrepõe.
// Com "reduzir movimento" ligado no sistema, tudo aparece direto no lugar.
import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

export const motion = {
  /** Feedback de toque. */
  fast: 120,
  /** Entrada de elementos. */
  base: 320,
  /** Intervalo entre itens que entram em sequência. */
  stagger: 45,
  /** Itens além deste entram juntos, para a tela não demorar a "assentar". */
  maxStaggered: 7,
} as const;

/** easeOutCubic: começa rápido e assenta devagar. */
export const ease = Easing.bezier(0.215, 0.61, 0.355, 1);

/**
 * Bloco que entra subindo `distance` px e aparecendo. `index` escalona a entrada
 * em relação aos irmãos.
 */
export function Enter({
  index = 0,
  delay = 0,
  distance = 14,
  style,
  children,
}: {
  index?: number;
  delay?: number;
  /** Positivo sobe (vem de baixo); 0 só esmaece. */
  distance?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) return;
    const wait = delay + Math.min(index, motion.maxStaggered) * motion.stagger;
    p.value = withDelay(wait, withTiming(1, { duration: motion.base, easing: ease }));
  }, [p, reduce, index, delay]);

  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * distance }],
  }));

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}
