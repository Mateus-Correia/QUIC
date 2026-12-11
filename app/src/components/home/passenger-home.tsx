import { router } from 'expo-router';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FLORIPA, MapView } from '@/components/map/map-view';
import { Icon } from '@/components/passenger/icon';
import { PlaceRow } from '@/components/passenger/place-row';
import { RideCard } from '@/components/passenger/ride-card';
import { idleMap, ridesMap } from '@/components/passenger/ride-map';
import { EMPTY_TEXT, resetSearchStatus, runSearch, useSearchStatus } from '@/components/passenger/search-state';
import { BottomSheet } from '@/components/passenger/sheet';
import { Button, Row, T } from '@/components/ui';
import { daysShort, type Group } from '@/data/types';
import { useApp } from '@/store/app-store';
import { radius, space, useTheme } from '@/theme';

/** Na web a barra de abas fica no topo: o que flutua sobre o mapa desce abaixo dela. */
const WEB_TABS = 80;

// O mapa só redesenha (e reenquadra) quando pinos, rotas ou margens mudam de fato.
const MapLayer = memo(MapView);

/**
 * Início do passageiro, no estilo app de mobilidade: mapa em tela cheia e um
 * painel na base com "Para onde?". Depois da busca, o painel lista as caronas
 * (Grupos Click) e o mapa mostra a rota da selecionada.
 */
export function PassengerHome() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { routine, matches, searchMatches, name } = useApp();
  const status = useSearchStatus();
  const [sheetHeight, setSheetHeight] = useState(0);
  // Resultado que o usuário dispensou ("limpar busca"); uma busca nova gera outra lista e volta a aparecer.
  const [dismissed, setDismissed] = useState<Group[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const groups = matches !== null && matches !== dismissed ? matches : null;
  const selected = groups?.find((g) => g.id === selectedId) ?? groups?.[0];
  const topInset = Platform.OS === 'web' ? WEB_TABS : insets.top;

  const map = useMemo(
    () => (groups ? ridesMap(routine, groups, selected) : idleMap(routine)),
    [routine, groups, selected],
  );
  const mapInsets = useMemo(() => ({ top: topInset, bottom: sheetHeight, left: 0, right: 0 }), [topInset, sheetHeight]);

  const destination = routine.destination || 'seu destino';
  const canRepeat = !!(routine.destination && routine.originPoint && routine.destinationPoint);

  const search = () => {
    setSelectedId(null);
    void runSearch(searchMatches);
  };
  const clear = () => {
    setDismissed(matches);
    setSelectedId(null);
    resetSearchStatus();
  };
  const openSearch = () => router.push('/search');
  const open = (g: Group) => router.push({ pathname: '/group/[id]', params: { id: g.id } });

  let content: ReactNode;
  if (status.loading) {
    content = (
      <View style={styles.block} testID="home-loading" accessibilityLiveRegion="polite">
        <Row gap={space.md}>
          <ActivityIndicator color={c.primaryInk} />
          <T v="title">Procurando caronas…</T>
        </Row>
        <T muted numberOfLines={2}>
          {routine.origin || 'Sua origem'} → {destination} · {daysShort(routine.days)} · chegar até {routine.arrival}
        </T>
      </View>
    );
  } else if (status.error) {
    content = (
      <View style={styles.block} testID="home-error">
        <T v="h2">Não deu para buscar agora</T>
        <T color={c.danger}>{status.error}</T>
        <Button title="Tentar de novo" onPress={search} testID="home-retry" />
        <Button title="Voltar" kind="ghost" onPress={clear} />
      </View>
    );
  } else if (groups) {
    const n = groups.length;
    content = (
      <>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h2" testID="home-results-title">
              {n === 0
                ? `Nenhuma carona para ${destination} ainda`
                : n === 1
                  ? `1 carona para ${destination}`
                  : `${n} caronas para ${destination}`}
            </T>
            <T v="caption" muted>
              {daysShort(routine.days)} · chegar até {routine.arrival}
            </T>
          </View>
          <Pressable
            testID="home-change"
            accessibilityRole="button"
            accessibilityLabel="Alterar a busca"
            onPress={openSearch}
            hitSlop={8}
            style={({ pressed }) => [styles.change, { backgroundColor: pressed ? c.border : c.surfaceAlt }]}>
            <Icon name="edit" size={14} color={c.primaryInk} />
            <T v="caption" color={c.primaryInk} style={{ fontWeight: '700' }}>
              Alterar
            </T>
          </Pressable>
        </Row>

        {n === 0 ? (
          <View style={styles.block} testID="home-empty">
            <T>{EMPTY_TEXT[status.empty ?? 'no_drivers']}</T>
            <Row style={[styles.notice, { backgroundColor: c.primarySoft }]}>
              <Icon name="bell" size={18} color={c.primaryInk} />
              <T v="body" color={c.primaryInk} style={{ flex: 1 }}>
                Vamos te avisar quando surgir uma carona nesse trajeto. Quanto mais gente pedir, mais rápido aparece um
                motorista.
              </T>
            </Row>
            <Button title="Mudar trajeto" kind="secondary" onPress={openSearch} testID="home-empty-change" />
          </View>
        ) : (
          <>
            <ScrollView
              style={styles.list}
              contentContainerStyle={{ gap: space.sm, paddingBottom: space.xs }}
              showsVerticalScrollIndicator={false}
              testID="home-results">
              {groups.map((g, i) => (
                <RideCard
                  key={g.id}
                  testID={`ride-card-${i}`}
                  group={g}
                  selected={g.id === selected?.id}
                  onPress={() => (g.id === selected?.id ? open(g) : setSelectedId(g.id))}
                />
              ))}
            </ScrollView>
            {selected && (
              <Button title="Ver carona" onPress={() => open(selected)} testID="ride-open" />
            )}
          </>
        )}
      </>
    );
  } else {
    content = (
      <>
        <View style={{ gap: 2 }}>
          {name && name !== 'Você' ? (
            <T v="caption" muted>
              Olá, {name.split(' ')[0]}
            </T>
          ) : null}
          <T v="h2">Para onde você vai?</T>
        </View>
        <Pressable
          testID="home-search"
          accessibilityRole="search"
          accessibilityLabel="Para onde? Buscar carona"
          onPress={openSearch}
          style={({ pressed }) => [styles.searchPill, { backgroundColor: pressed ? c.border : c.surfaceAlt }]}>
          <Icon name="search" size={22} color={c.text} />
          <T v="bodyLg" style={{ flex: 1, fontWeight: '700' }}>
            Para onde?
          </T>
          <Row gap={4} style={[styles.when, { backgroundColor: c.surface }]}>
            <Icon name="clock" size={14} color={c.text} />
            <T v="caption" style={{ fontWeight: '700' }}>
              até {routine.arrival}
            </T>
          </Row>
        </Pressable>
        {canRepeat && (
          <PlaceRow
            testID="home-shortcut-0"
            icon="work"
            title={routine.destination}
            subtitle={`De ${routine.origin} · ${daysShort(routine.days)} · até ${routine.arrival}`}
            accessibilityLabel={`Buscar caronas para ${routine.destination}, saindo de ${routine.origin}`}
            onPress={search}
            trailing
          />
        )}
      </>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <MapLayer
        center={routine.originPoint ?? FLORIPA}
        markers={map.markers}
        routes={map.routes}
        insets={mapInsets}
      />

      {groups && !status.loading && (
        <Pressable
          testID="home-clear"
          accessibilityRole="button"
          accessibilityLabel="Limpar busca"
          onPress={clear}
          style={({ pressed }) => [
            styles.fab,
            { top: topInset + space.sm, backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.8 : 1 },
          ]}>
          <Icon name="back" size={20} color={c.text} />
        </Pressable>
      )}

      <BottomSheet onHeight={setSheetHeight} testID="home-sheet">
        {content}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  block: { gap: space.md },
  list: { flexGrow: 0, flexShrink: 1 },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 60,
    borderRadius: radius.pill,
    paddingLeft: space.lg,
    paddingRight: space.sm,
  },
  when: { borderRadius: radius.pill, paddingHorizontal: space.sm + 4, minHeight: 36 },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: space.sm + 4,
    borderRadius: radius.pill,
  },
  notice: { alignItems: 'flex-start', padding: space.md, borderRadius: radius.md },
  fab: {
    position: 'absolute',
    left: space.md,
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
