import { router } from 'expo-router';
import { Alert, Linking, Platform, Share, View } from 'react-native';

import { RouteTimeline } from '@/components/route-timeline';
import { Avatar, Button, Card, Pill, Row, Screen, T } from '@/components/ui';
import { GROUPS } from '@/data/mock';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

function confirmEmergency() {
  const call = () => Linking.openURL('tel:190');
  if (Platform.OS === 'web') return call();
  Alert.alert('Emergência', 'Ligar para a polícia (190) e avisar seu contato de confiança com a sua localização?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Ligar 190', style: 'destructive', onPress: call },
  ]);
}

export default function Today() {
  const { subscription, role, groupById } = useApp();
  const { c } = useTheme();

  if (role === 'driver') return <DriverToday />;

  const group = groupById(subscription?.groupId);
  if (!subscription || !group) {
    return (
      <Screen tabs>
        <T v="h1">Hoje</T>
        <Card>
          <T v="title">Você ainda não tem um Click</T>
          <T muted>Encontre um grupo que já passa perto da sua casa e garanta sua vaga do mês.</T>
          <Button title="Encontrar meu Click" onPress={() => router.push('/matches')} />
        </Card>
      </Screen>
    );
  }

  const share = () =>
    Share.share({
      message: `Estou indo no Click com ${group.driver.name} (${group.driver.car}, ${group.driver.plate}). Embarque ${group.pickup.time} em ${group.pickup.label}, chegada prevista ${group.dropoff.time}.`,
    });

  return (
    <Screen tabs>
      <View style={{ gap: 2 }}>
        <T v="label" muted>
          Hoje
        </T>
        <T v="h1">Seu Click passa às {group.pickup.time}</T>
      </View>

      <Card style={{ backgroundColor: c.primary, borderColor: c.primary }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            <T v="caption" color={c.onPrimary}>
              Código de embarque
            </T>
            <T v="display" color={c.onPrimary} testID="today-pin" selectable style={{ letterSpacing: 6 }}>
              {subscription.pin}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <T v="caption" color={c.onPrimary}>
              Chega em
            </T>
            <T v="h2" color={c.onPrimary}>
              12 min
            </T>
          </View>
        </Row>
        <T v="caption" color={c.onPrimary}>
          Fale o código ao entrar no carro. Só embarque se o motorista e a placa forem os do app.
        </T>
      </Card>

      <Card>
        <Row gap={space.md}>
          <Avatar name={group.driver.name} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="bodyLg" style={{ fontWeight: '700' }}>
              {group.driver.name}
            </T>
            <T v="caption" muted>
              {group.driver.car}
            </T>
          </View>
          <Pill label={group.driver.plate} tone="primary" />
        </Row>
      </Card>

      <Card>
        <T v="label" muted>
          Trajeto de hoje
        </T>
        <RouteTimeline stops={group.stops} />
      </Card>

      <Row gap={space.sm}>
        <View style={{ flex: 1 }}>
          <Button testID="today-share" title="Compartilhar" kind="secondary" onPress={share} />
        </View>
        <View style={{ flex: 1 }}>
          <Button testID="today-emergency" title="Emergência" kind="danger" onPress={confirmEmergency} />
        </View>
      </Row>
      <Button title="Não vou hoje" kind="ghost" onPress={() => Alert.alert('Avisado', 'O grupo foi avisado. O dia fica como crédito.')} />
    </Screen>
  );
}

function DriverToday() {
  const { routine } = useApp();
  const { c } = useTheme();
  const g = GROUPS[0];
  return (
    <Screen tabs>
      <View style={{ gap: 2 }}>
        <T v="label" muted>
          Hoje · motorista
        </T>
        <T v="h1">Saída às {g.stops[0].time}</T>
        <T muted>
          {routine.origin || 'Sua casa'} → {routine.destination || 'seu destino'}
        </T>
      </View>
      <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
        <Row gap={space.lg}>
          <View style={{ flex: 1 }}>
            <T v="h2" color={c.primaryInk}>
              {g.seatsTaken}
            </T>
            <T v="caption" muted>
              passageiros
            </T>
          </View>
          <View style={{ flex: 1 }}>
            <T v="h2" color={c.primaryInk}>
              +{g.detourMin} min
            </T>
            <T v="caption" muted>
              de desvio
            </T>
          </View>
          <View style={{ flex: 1 }}>
            <T v="h2" color={c.primaryInk}>
              R$ {Math.round((g.priceMonth / 1.15) * g.seatsTaken)}
            </T>
            <T v="caption" muted>
              rateio do mês
            </T>
          </View>
        </Row>
      </Card>
      <Card>
        <T v="label" muted>
          Paradas
        </T>
        <RouteTimeline stops={g.stops.map((s) => ({ ...s, me: false }))} />
      </Card>
      <Button title="Iniciar trajeto" onPress={() => Alert.alert('Boa viagem', 'Os passageiros foram avisados de que você saiu.')} />
      <T v="caption" muted center>
        Confirme o código de cada passageiro no embarque.
      </T>
    </Screen>
  );
}
