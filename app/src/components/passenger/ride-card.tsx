import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Row, T } from '@/components/ui';
import type { Group } from '@/data/types';
import { brl } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

import { Icon } from './icon';

const walkMin = (m: number) => Math.max(1, Math.round(m / 80));

/**
 * Carona (Grupo Click) na lista do painel do Início. Tocar seleciona (a rota
 * dela fica em destaque no mapa); tocar de novo numa já selecionada abre o detalhe.
 */
export function RideCard({
  group,
  selected,
  onPress,
  testID,
}: {
  group: Group;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  const free = group.seatsTotal - group.seatsTaken;
  const full = free <= 0;
  const walkMeters = group.pickup.walkMeters;
  const walkText = walkMeters === 0 ? 'na porta' : `${walkMin(walkMeters)} min a pé`;
  const seatsText = full ? 'lotado' : `${free} ${free === 1 ? 'vaga' : 'vagas'}`;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={
        `Carona de ${group.driver.name}, nota ${group.driver.rating.toFixed(1)}, ${group.driver.car}. ` +
        `Passa às ${group.pickup.time}, chega às ${group.dropoff.time}, embarque ${walkText}, ${seatsText}, ` +
        `${brl(group.priceMonth)} por mês`
      }
      accessibilityHint={selected ? 'Toque para ver os detalhes' : 'Toque para ver a rota no mapa'}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: selected ? c.primarySoft : c.surface,
          borderColor: selected ? c.primary : c.border,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
          opacity: full ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Avatar name={group.driver.name} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyLg" numberOfLines={1} style={{ fontWeight: '700' }}>
            {group.driver.name}
          </T>
          <Row gap={4}>
            <Icon name="star" size={13} color={c.primaryInk} />
            <T v="caption" muted numberOfLines={1} style={{ flexShrink: 1 }}>
              {group.driver.rating.toFixed(1)} · {group.driver.car}
            </T>
          </Row>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="h2">{brl(group.priceMonth)}</T>
          <T v="caption" muted>
            por mês
          </T>
        </View>
      </Row>

      <T v="body">
        Passa às{' '}
        <T v="body" color={c.primaryInk} style={{ fontWeight: '700' }}>
          {group.pickup.time}
        </T>{' '}
        · chega {group.dropoff.time}
      </T>

      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        <Row gap={4}>
          <Icon name={walkMeters === 0 ? 'door' : 'walk'} size={16} color={c.textMuted} />
          <T v="caption" muted>
            {walkText}
          </T>
        </Row>
        <Row gap={4}>
          <Icon name="seat" size={16} color={full ? c.warning : c.textMuted} />
          <T v="caption" color={full ? c.warning : c.textMuted}>
            {seatsText}
          </T>
        </Row>
        {group.detourMin > 0 && (
          <Row gap={4}>
            <Icon name="clock" size={16} color={c.textMuted} />
            <T v="caption" muted>
              +{group.detourMin} min de desvio
            </T>
          </Row>
        )}
      </Row>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.md, padding: space.md, gap: space.sm, minHeight: 44 },
});
