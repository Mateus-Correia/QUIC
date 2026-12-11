import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/driver/icon';
import { rideMap } from '@/components/driver/ride-map';
import { DriverSheet } from '@/components/driver/sheet';
import { MapView } from '@/components/map/map-view';
import { Button, Pill, Row, T } from '@/components/ui';
import { daysShort } from '@/data/types';
import { rideErrorMessage, type MyRide } from '@/lib/driver-api';
import { friendlyError, useApp } from '@/store/app-store';
import { fonts, radius, space, useTheme } from '@/theme';

/** Na web a barra de abas fica no topo: o que flutua sobre o mapa desce abaixo dela. */
const WEB_TABS = 80;

// O mapa só redesenha (e reenquadra) quando pinos, rotas ou margens mudam de fato.
const MapLayer = memo(MapView);

const STATUS: Record<MyRide['status'], { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  open: { label: 'Publicada', tone: 'success' },
  full: { label: 'Lotada', tone: 'neutral' },
  paused: { label: 'Pausada', tone: 'warning' },
};

/**
 * Início do motorista: mapa em tela cheia e painel na base. Sem carona, convida a
 * publicar; com carona, mostra a rota, as vagas preenchidas e os limites.
 */
export function DriverHome() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { myRide } = useApp();
  const [sheetHeight, setSheetHeight] = useState(0);

  const topInset = Platform.OS === 'web' ? WEB_TABS : insets.top;
  const map = useMemo(
    () =>
      myRide
        ? rideMap({ origin: myRide.origin, destination: myRide.destination, stops: myRide.stops, routeLine: myRide.routeLine })
        : { markers: [], routes: [] },
    [myRide],
  );
  const mapInsets = useMemo(
    () => ({ top: topInset + space.md, bottom: sheetHeight + space.md, left: space.md, right: space.md }),
    [topInset, sheetHeight],
  );

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]} testID="driver-home">
      <MapLayer markers={map.markers} routes={map.routes} insets={mapInsets} />
      <DriverSheet onHeight={setSheetHeight} testID="driver-sheet">
        {myRide ? <PublishedRide ride={myRide} /> : <NoRide />}
      </DriverSheet>
    </View>
  );
}

function NoRide() {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.md }} testID="driver-empty">
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <View style={[styles.badge, { backgroundColor: c.primarySoft }]}>
          <Icon name="car" size={24} color={c.primaryInk} />
        </View>
        <View style={{ flex: 1, gap: space.xs }}>
          <T v="h2">Ofereça carona no seu caminho</T>
          <T muted>Divida os custos do trajeto que você já faz. Você escolhe horário, vagas e quanto aceita desviar.</T>
        </View>
      </Row>
      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        <Benefit icon="wallet" text="Rateio dos custos" />
        <Benefit icon="detour" text="Desvio que você define" />
        <Benefit icon="calendar" text="Mesmo trajeto, todo dia" />
      </Row>
      <Button
        testID="driver-publish"
        title="Publicar carona"
        onPress={() => router.push('/publish')}
        icon={<Icon name="plus" size={20} color={c.onPrimary} />}
      />
    </View>
  );
}

function Benefit({ icon, text }: { icon: IconName; text: string }) {
  const { c } = useTheme();
  return (
    <Row gap={6}>
      <Icon name={icon} size={16} color={c.primaryInk} />
      <T v="caption" muted>
        {text}
      </T>
    </Row>
  );
}

function PublishedRide({ ride }: { ride: MyRide }) {
  const { c } = useTheme();
  const { setRidePaused } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = STATUS[ride.status];
  const paused = ride.status === 'paused';

  const togglePause = async () => {
    setBusy(true);
    setError(null);
    try {
      await setRidePaused(!paused);
    } catch (e) {
      setError(rideErrorMessage(e, friendlyError));
    } finally {
      setBusy(false);
    }
  };

  const km = ride.distanceM > 0 ? `${(ride.distanceM / 1000).toFixed(1).replace('.', ',')} km` : null;
  const seatsText =
    ride.seatsFilled === 0
      ? `${ride.seats} ${ride.seats === 1 ? 'vaga livre' : 'vagas livres'}`
      : `${ride.seatsFilled} de ${ride.seats} vagas preenchidas`;

  return (
    <ScrollView
      style={{ flexGrow: 0, flexShrink: 1 }}
      contentContainerStyle={{ gap: space.md }}
      showsVerticalScrollIndicator={false}
      testID="driver-ride">
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h2">Sua carona</T>
        <Pill label={status.label} tone={status.tone} />
      </Row>

      {/* Trajeto: partida → paradas → destino */}
      <View style={{ gap: 0 }} accessible accessibilityLabel={routeA11y(ride)}>
        <RouteLine color={c.primary} label={ride.origin.label} kind="origin" first />
        {ride.stops.map((s, i) => (
          <RouteLine key={i} color={c.primary} label={s.label} kind="stop" />
        ))}
        <RouteLine color={c.primary} label={ride.destination.label} kind="destination" last />
      </View>

      <Row gap={space.lg} style={{ flexWrap: 'wrap' }}>
        <Info icon="calendar" text={daysShort(ride.days)} />
        <Info icon="clock" text={`chegada ${ride.arrival}${ride.departure ? ` · saída ~${ride.departure}` : ''}`} />
        {km ? <Info icon="map" text={km} /> : null}
      </Row>

      {/* Vagas */}
      <View style={{ gap: space.xs }}>
        <T testID="driver-seats" style={{ fontFamily: fonts.bold }}>
          {seatsText}
        </T>
        <View style={styles.seats} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: ride.seats }, (_, i) => (
            <View
              key={i}
              style={[styles.seat, { backgroundColor: i < ride.seatsFilled ? c.primary : c.surfaceAlt, borderColor: c.border }]}
            />
          ))}
        </View>
      </View>

      <Row gap={space.lg} style={{ flexWrap: 'wrap' }}>
        <Info icon="detour" text={`Desvio até ${formatMin(ride.maxDetourMinutes)} min`} />
        <Info icon="seat" text={`Até ${ride.maxStops} ${ride.maxStops === 1 ? 'parada' : 'paradas'} para buscar`} />
        <Info icon="car" text={`${ride.vehicle.model} ${ride.vehicle.color.toLowerCase()} · ${ride.vehicle.plate}`} />
      </Row>

      {paused ? (
        <T v="caption" muted>
          Pausada: sua carona não aparece para novos passageiros.
        </T>
      ) : null}
      {error ? (
        <T v="caption" color={c.danger}>
          {error}
        </T>
      ) : null}

      <Row gap={space.sm}>
        <View style={{ flex: 1 }}>
          <Button
            testID="driver-edit"
            title="Editar"
            kind="secondary"
            onPress={() => router.push('/publish')}
            icon={<Icon name="edit" size={18} color={c.text} />}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            testID="driver-pause"
            title={paused ? 'Retomar' : 'Pausar'}
            kind={paused ? 'primary' : 'secondary'}
            loading={busy}
            onPress={togglePause}
            icon={<Icon name={paused ? 'play' : 'pause'} size={18} color={paused ? c.onPrimary : c.text} />}
          />
        </View>
      </Row>
    </ScrollView>
  );
}

const formatMin = (m: number) => (Number.isInteger(m) ? String(m) : m.toFixed(1).replace('.', ','));

function routeA11y(r: MyRide) {
  const via = r.stops.length ? `, passando por ${r.stops.map((s) => s.label).join(', ')}` : '';
  return `Trajeto: de ${r.origin.label}${via}, até ${r.destination.label}`;
}

function Info({ icon, text }: { icon: IconName; text: string }) {
  const { c } = useTheme();
  return (
    <Row gap={6}>
      <Icon name={icon} size={16} color={c.textMuted} />
      <T v="caption" muted>
        {text}
      </T>
    </Row>
  );
}

/** Uma linha do trajeto com o "trilho" vertical à esquerda. */
function RouteLine({
  label,
  kind,
  color,
  first,
  last,
}: {
  label: string;
  kind: 'origin' | 'stop' | 'destination';
  color: string;
  first?: boolean;
  last?: boolean;
}) {
  const { c } = useTheme();
  const dot =
    kind === 'stop'
      ? { width: 10, height: 10, borderRadius: 5, backgroundColor: c.surface, borderWidth: 2, borderColor: color }
      : { width: 12, height: 12, borderRadius: kind === 'origin' ? 6 : 2, backgroundColor: color };
  return (
    <Row gap={space.md} style={{ minHeight: 30, alignItems: 'stretch' }}>
      <View style={styles.rail}>
        <View style={[styles.railLine, { backgroundColor: first ? 'transparent' : c.border }]} />
        <View style={dot} />
        <View style={[styles.railLine, { backgroundColor: last ? 'transparent' : c.border }]} />
      </View>
      <T
        v={kind === 'stop' ? 'body' : 'bodyLg'}
        muted={kind === 'stop'}
        numberOfLines={1}
        style={{ flex: 1, alignSelf: 'center', fontFamily: kind === 'stop' ? fonts.regular : fonts.bold }}>
        {label}
      </T>
    </Row>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  badge: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  seats: { flexDirection: 'row', gap: 6 },
  seat: { flex: 1, height: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  rail: { width: 12, alignItems: 'center' },
  railLine: { width: 2, flex: 1 },
});
