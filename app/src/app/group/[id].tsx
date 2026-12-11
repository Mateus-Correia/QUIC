import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { RouteTimeline } from '@/components/route-timeline';
import { Avatar, Button, Card, Divider, Pill, Row, Screen, T } from '@/components/ui';
import { compareMonthly } from '@/data/mock';
import { daysShort } from '@/data/types';
import { brl, walk } from '@/lib/format';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { subscription, groupById } = useApp();
  const group = groupById(id);
  const { c } = useTheme();

  if (!group) {
    return (
      <Screen>
        <T v="h2">Grupo não encontrado</T>
        <Button title="Voltar" kind="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const free = group.seatsTotal - group.seatsTaken;
  const mine = subscription?.groupId === group.id;
  const cmp = compareMonthly(group);
  const savingVsUber = cmp.uber - cmp.click;

  return (
    <Screen
      edges={['bottom']}
      footer={
        mine ? (
          <Button title="Ver meu Click de hoje" onPress={() => router.replace('/today')} />
        ) : (
          <Button
            testID="group-subscribe"
            title={free > 0 ? `Assinar por ${brl(group.priceMonth)}/mês` : 'Entrar na fila de espera'}
            onPress={() => router.push({ pathname: '/subscribe', params: { id: group.id } })}
            disabled={free <= 0 && !!subscription}
          />
        )
      }>
      <Row gap={space.md}>
        <Avatar name={group.driver.name} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h2">{group.driver.name}</T>
          <T muted>
            ★ {group.driver.rating.toFixed(1)} · {group.driver.trips} viagens
          </T>
        </View>
      </Row>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {group.driver.verified && <Pill label="Identidade e CNH verificadas" tone="success" />}
        <Pill label={group.driver.plate ? `${group.driver.car} · ${group.driver.plate.slice(0, 3)}-•••` : group.driver.car} />
      </Row>

      <Card>
        <T v="label" muted>
          Trajeto
        </T>
        <RouteTimeline stops={group.stops} />
        <Divider />
        <Row gap={space.lg}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="caption" muted>
              Embarque
            </T>
            <T v="body">{walk(group.pickup.walkMeters)}</T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="caption" muted>
              Dias
            </T>
            <T v="body">{daysShort(group.days)}</T>
          </View>
        </Row>
      </Card>

      <Card>
        <T v="label" muted>
          Quem vai junto
        </T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {group.members.map((m) => (
            <Row key={m} gap={6}>
              <Avatar name={m} size={32} />
              <T>{m}</T>
            </Row>
          ))}
          {group.members.length === 0 && group.seatsTaken > 0 && (
            <T muted>
              {group.seatsTaken} {group.seatsTaken === 1 ? 'passageiro' : 'passageiros'} (os nomes aparecem depois que você assina)
            </T>
          )}
          {free > 0 && (
            <T muted>
              + {free} {free === 1 ? 'vaga livre' : 'vagas livres'}
            </T>
          )}
        </Row>
      </Card>

      <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
        <T v="label" color={c.primaryInk}>
          Quanto custa o mês
        </T>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="bodyLg" style={{ fontWeight: '700' }}>
            Click
          </T>
          <T v="title" color={c.primaryInk}>
            {brl(cmp.click)}
          </T>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Corrida por app (ida)</T>
          <T muted>~{brl(cmp.uber)}</T>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Ônibus (ida)</T>
          <T muted>~{brl(cmp.bus)}</T>
        </Row>
        {savingVsUber > 0 && (
          <T v="caption" color={c.primaryInk}>
            Você economiza cerca de {brl(savingVsUber)} por mês em relação à corrida por app.
          </T>
        )}
      </Card>

      <T v="caption" muted>
        O valor é um rateio dos custos do trajeto (combustível e desgaste) mais a taxa do Click. Fica retido e é repassado
        ao motorista conforme as viagens acontecem.
      </T>
    </Screen>
  );
}
