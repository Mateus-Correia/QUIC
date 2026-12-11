import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/passenger/icon';
import { PlaceRow } from '@/components/passenger/place-row';
import { getSearchStatus, resetSearchStatus, runSearch } from '@/components/passenger/search-state';
import { Button, Chip, Row, T } from '@/components/ui';
import { PLACES, searchPlaces, type Place } from '@/data/places';
import { DAY_NAMES, DAYS, type DayKey, type LatLng } from '@/data/types';
import { friendlyError, useApp } from '@/store/app-store';
import { fonts, fontSize, radius, space, useTheme } from '@/theme';

type FieldKey = 'origin' | 'destination';
type Choice = { text: string; point: LatLng | null };
type Suggestion = { key: string; title: string; subtitle: string; label: string; point: LatLng; icon: IconName };

const ARRIVALS = ['07:00', '07:30', '08:00', '08:30', '09:00'];

/** "Kobrasol, São José" → título "Kobrasol", região "São José"; "Centro — Praça XV" → "Centro", "Praça XV". */
function fromPlace(p: Place): Suggestion {
  const [title, area] = p.label.split(/ — |, /);
  const kind = p.kind === 'polo' ? 'Trabalho e estudo' : 'Bairro';
  return {
    key: p.label,
    title,
    subtitle: `${kind} · ${area ?? 'Florianópolis'}`,
    label: p.label,
    point: { lat: p.lat, lng: p.lng },
    icon: 'pin',
  };
}

const sameDay = (a: DayKey[], k: DayKey) => a.includes(k);

/**
 * "Para onde?" do passageiro (modal em tela cheia): de onde sai, para onde vai,
 * dias e horário de chegada. Ao buscar, salva a rotina, procura as caronas e
 * volta para o mapa do Início, que mostra o resultado.
 */
export default function SearchScreen() {
  const { c } = useTheme();
  const { routine, setRoutine, searchMatches } = useApp();

  const [origin, setOrigin] = useState<Choice>({ text: routine.origin, point: routine.originPoint ?? null });
  const [destination, setDestination] = useState<Choice>({ text: '', point: null });
  const [focused, setFocused] = useState<FieldKey | null>('destination');
  const [days, setDays] = useState<DayKey[]>(routine.days);
  const [arrival, setArrival] = useState(routine.arrival);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const originRef = useRef<ComponentRef<typeof TextInput>>(null);
  const destinationRef = useRef<ComponentRef<typeof TextInput>>(null);

  // A busca precisa da versão do store que já tem a rotina nova (sem Supabase, a
  // busca simulada lê a rotina da memória). Este efeito avisa quando ela chegou.
  const latestSearch = useRef(searchMatches);
  const routineSaved = useRef<(() => void) | null>(null);
  useEffect(() => {
    latestSearch.current = searchMatches;
    routineSaved.current?.();
    routineSaved.current = null;
  }, [searchMatches, routine]);

  const arrivals = useMemo(
    () => (ARRIVALS.includes(routine.arrival) ? ARRIVALS : [...ARRIVALS, routine.arrival].sort()),
    [routine.arrival],
  );

  const current = focused === 'origin' ? origin : focused === 'destination' ? destination : null;
  const showSuggestions = current !== null && current.point === null;

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!focused) return [];
    const text = (focused === 'origin' ? origin : destination).text;
    if (text.trim().length >= 2) return searchPlaces(text, 6).map(fromPlace);
    // Sem texto: o lugar da rotina primeiro, depois bairros (origem) ou polos (destino).
    const saved =
      focused === 'origin'
        ? routine.originPoint && routine.origin
          ? { label: routine.origin, point: routine.originPoint, icon: 'home' as const }
          : null
        : routine.destinationPoint && routine.destination
          ? { label: routine.destination, point: routine.destinationPoint, icon: 'work' as const }
          : null;
    const kind = focused === 'origin' ? 'bairro' : 'polo';
    const list = PLACES.filter((p) => p.kind === kind && p.label !== saved?.label).map(fromPlace);
    return saved
      ? [{ key: 'saved', title: saved.label, subtitle: 'Da sua rotina', label: saved.label, point: saved.point, icon: saved.icon }, ...list]
      : list;
  }, [focused, origin, destination, routine]);

  const close = () => {
    if (getSearchStatus().error) resetSearchStatus();
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const edit = (field: FieldKey, text: string) => {
    setError(null);
    (field === 'origin' ? setOrigin : setDestination)({ text, point: null });
  };

  const pick = (field: FieldKey, s: Suggestion) => {
    setError(null);
    const choice = { text: s.label, point: s.point };
    if (field === 'origin') setOrigin(choice);
    else setDestination(choice);
    const other = field === 'origin' ? destination : origin;
    if (!other.point) {
      (field === 'origin' ? destinationRef : originRef).current?.focus();
    } else {
      Keyboard.dismiss();
      setFocused(null);
    }
  };

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
    setError(null);
  };

  const toggleDay = (k: DayKey) => setDays((d) => (sameDay(d, k) ? d.filter((x) => x !== k) : [...d, k]));

  const ready = !!origin.point && !!destination.point && days.length > 0;

  async function confirm() {
    if (!origin.point || !destination.point) return;
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const saved = new Promise<void>((resolve) => {
        routineSaved.current = resolve;
      });
      await setRoutine({
        ...routine,
        origin: origin.text,
        destination: destination.text,
        originPoint: origin.point,
        destinationPoint: destination.point,
        // Na ordem da semana, como o resto do app espera.
        days: DAYS.map((d) => d.key).filter((k) => days.includes(k)),
        arrival,
      });
      // Garantia: se o aviso não vier (não deveria), segue depois de 1,5 s.
      await Promise.race([saved, new Promise((r) => setTimeout(r, 1500))]);
    } catch (e) {
      routineSaved.current = null;
      setBusy(false);
      setError(friendlyError(e));
      return;
    }
    const ok = await runSearch(() => latestSearch.current());
    if (!ok) {
      // O erro fica aqui na tela; o Início volta ao estado inicial.
      setError(getSearchStatus().error);
      resetSearchStatus();
      setBusy(false);
      return;
    }
    setBusy(false);
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  }

  const inputStyle = (field: FieldKey) => [
    styles.input,
    {
      color: c.text,
      backgroundColor: c.surfaceAlt,
      borderColor: focused === field ? c.primary : 'transparent',
    },
    Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle),
  ];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.page}>
          {/* Barra de cima */}
          <Row style={styles.top}>
            <Pressable
              testID="search-close"
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              onPress={close}
              style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: c.surfaceAlt }]}>
              <Icon name="close" size={22} color={c.text} />
            </Pressable>
            <T v="title" style={{ flex: 1 }}>
              Planeje sua carona
            </T>
          </Row>

          {/* Saindo de / Para onde? */}
          <Row style={styles.fields}>
            <View style={styles.connector} accessible={false}>
              <View style={[styles.dot, { borderColor: c.text }]} />
              <View style={[styles.line, { backgroundColor: c.border }]} />
              <View style={[styles.square, { backgroundColor: c.text }]} />
            </View>
            <View style={{ flex: 1, gap: space.sm }}>
              <TextInput
                ref={originRef}
                testID="search-origin"
                accessibilityLabel="Saindo de"
                placeholder="Saindo de"
                placeholderTextColor={c.textMuted}
                value={origin.text}
                onChangeText={(t) => edit('origin', t)}
                onFocus={() => setFocused('origin')}
                selectTextOnFocus
                autoCorrect={false}
                returnKeyType="next"
                style={inputStyle('origin')}
              />
              <TextInput
                ref={destinationRef}
                testID="search-destination"
                accessibilityLabel="Para onde?"
                placeholder="Para onde?"
                placeholderTextColor={c.textMuted}
                value={destination.text}
                onChangeText={(t) => edit('destination', t)}
                onFocus={() => setFocused('destination')}
                autoFocus
                selectTextOnFocus
                autoCorrect={false}
                returnKeyType="search"
                style={inputStyle('destination')}
              />
            </View>
            <Pressable
              testID="search-swap"
              accessibilityRole="button"
              accessibilityLabel="Inverter origem e destino"
              onPress={swap}
              style={({ pressed }) => [styles.iconButton, { alignSelf: 'center' }, pressed && { backgroundColor: c.surfaceAlt }]}>
              <Icon name="swap" size={20} color={c.text} />
            </Pressable>
          </Row>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          {showSuggestions ? (
            <View testID="search-suggestions">
              {suggestions.length === 0 ? (
                <T muted style={{ paddingVertical: space.md }}>
                  Não achamos esse lugar. Por enquanto o Click atende alguns bairros e polos da Grande Florianópolis.
                </T>
              ) : (
                suggestions.map((s, i) => (
                  <PlaceRow
                    key={s.key}
                    testID={`search-suggestion-${i}`}
                    icon={s.icon}
                    title={s.title}
                    subtitle={s.subtitle}
                    onPress={() => pick(focused!, s)}
                  />
                ))
              )}
            </View>
          ) : (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: space.sm }}>
                <T v="label" muted>
                  Dias
                </T>
                <Row gap={6}>
                  {DAYS.map((d) => (
                    <Chip
                      key={d.key}
                      grow
                      testID={`search-day-${d.key}`}
                      label={d.label}
                      accessibilityLabel={DAY_NAMES[d.key]}
                      selected={days.includes(d.key)}
                      onPress={() => toggleDay(d.key)}
                    />
                  ))}
                </Row>
                {days.length === 0 && (
                  <T v="caption" color={c.warning}>
                    Escolha pelo menos um dia.
                  </T>
                )}
              </View>
              <View style={{ gap: space.sm }}>
                <T v="label" muted>
                  Chegar até
                </T>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {arrivals.map((t) => (
                    <Chip
                      key={t}
                      testID={`search-arrival-${t}`}
                      label={t}
                      accessibilityLabel={`Chegar até ${t}`}
                      selected={arrival === t}
                      onPress={() => setArrival(t)}
                    />
                  ))}
                </ScrollView>
              </View>
            </View>
          )}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: c.border }]}>
          {error && (
            <T color={c.danger} testID="search-error">
              {error}
            </T>
          )}
          {busy && (
            <T v="caption" muted center>
              Salvando sua rotina e procurando caronas…
            </T>
          )}
          <Button
            title="Buscar caronas"
            testID="search-submit"
            onPress={confirm}
            disabled={!ready}
            loading={busy}
            icon={<Icon name="search" size={18} color={c.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.md, gap: space.sm },
  top: { minHeight: 52 },
  iconButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  fields: { alignItems: 'stretch', paddingBottom: space.sm },
  connector: { width: 28, alignItems: 'center', paddingVertical: 20 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  line: { flex: 1, width: 2, marginVertical: 4 },
  square: { width: 11, height: 11, borderRadius: 2 },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 2,
    paddingHorizontal: space.md,
    fontFamily: fonts.medium,
    fontSize: fontSize.body,
  },
  body: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.lg },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
