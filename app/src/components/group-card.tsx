import { View } from 'react-native';

import type { Group } from '@/data/types';
import { brl } from '@/lib/format';
import { space, useTheme } from '@/theme';

import { Avatar, Card, Pill, Row, T } from './ui';

export function GroupCard({ group, onPress, testID }: { group: Group; onPress?: () => void; testID?: string }) {
  const { c } = useTheme();
  const free = group.seatsTotal - group.seatsTaken;
  const full = free <= 0;
  return (
    <Card
      testID={testID}
      onPress={onPress}
      accessibilityLabel={`Grupo de ${group.driver.name}, passa às ${group.pickup.time}, ${brl(group.priceMonth)} por mês`}
      style={full && { opacity: 0.6 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Row gap={space.sm}>
          <Avatar name={group.driver.name} />
          <View style={{ gap: 2 }}>
            <T v="bodyLg" style={{ fontWeight: '700' }}>
              {group.driver.name}
            </T>
            <T v="caption" muted>
              ★ {group.driver.rating.toFixed(1)} · {group.driver.car}
            </T>
          </View>
        </Row>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="title">{brl(group.priceMonth)}</T>
          <T v="caption" muted>
            por mês
          </T>
        </View>
      </Row>

      <Row gap={space.lg} style={{ marginTop: space.xs }}>
        <View style={{ gap: 2 }}>
          <T v="caption" muted>
            Passa às
          </T>
          <T v="title" color={c.primaryInk}>
            {group.pickup.time}
          </T>
        </View>
        <View style={{ gap: 2 }}>
          <T v="caption" muted>
            Chega às
          </T>
          <T v="title">{group.dropoff.time}</T>
        </View>
        <View style={{ gap: 2, flex: 1 }}>
          <T v="caption" muted>
            {group.pickup.walkMeters === 0 ? 'Embarque' : 'Até o ponto'}
          </T>
          <T v="title">
            {group.pickup.walkMeters === 0 ? 'na porta' : `${Math.max(1, Math.round(group.pickup.walkMeters / 80))} min`}
          </T>
        </View>
      </Row>

      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {full ? <Pill label="Lotado" tone="warning" /> : <Pill label={`${free} ${free === 1 ? 'vaga' : 'vagas'}`} tone="primary" />}
        <Pill label={`+${group.detourMin} min de desvio`} />
        {group.driver.verified && <Pill label="Verificado" tone="success" />}
      </Row>
    </Card>
  );
}
