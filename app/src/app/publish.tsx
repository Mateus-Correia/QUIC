import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/driver/icon';
import { PlaceField } from '@/components/driver/place-field';
import { rideMap } from '@/components/driver/ride-map';
import { Stepper } from '@/components/driver/stepper';
import { MapView } from '@/components/map/map-view';
import type { MapPoint } from '@/components/map/types';
import { Button, Card, Chip, Field, Row, T } from '@/components/ui';
import { DAY_NAMES, type DayKey } from '@/data/types';
import {
  PLATE_RE,
  RIDE_LIMITS,
  RideError,
  loadMyVehicle,
  normalizePlate,
  rideErrorMessage,
  type RidePlace,
  type RideVehicle,
} from '@/lib/driver-api';
import { friendlyError, useApp } from '@/store/app-store';
import { fonts, radius, space, useTheme } from '@/theme';

// O mapa só redesenha (e reenquadra) quando pinos, rotas ou margens mudam de fato.
const MapLayer = memo(MapView);

const DAY_CHIPS: { key: DayKey; label: string }[] = [
  { key: 'seg', label: 'Seg' },
  { key: 'ter', label: 'Ter' },
  { key: 'qua', label: 'Qua' },
  { key: 'qui', label: 'Qui' },
  { key: 'sex', label: 'Sex' },
  { key: 'sab', label: 'Sáb' },
  { key: 'dom', label: 'Dom' },
];

/** Chegada: 07:00 a 09:00, de 15 em 15 min. */
const ARRIVALS = Array.from({ length: 9 }, (_, i) => {
  const t = 7 * 60 + i * 15;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
});

const DETOUR_HELP: Record<number, string> = {
  3: 'Só quem está praticamente no seu caminho.',
  5: 'Pouco desvio, alguns passageiros a mais.',
  8: 'Equilíbrio entre desvio e passageiros (recomendado).',
  10: 'Mais passageiros encontram sua carona.',
};

type Target = 'origin' | 'destination' | number;
type VehicleForm = { make: string; model: string; color: string; plate: string; kmPerLiter: string };

const EMPTY_VEHICLE: VehicleForm = { make: '', model: '', color: '', plate: '', kmPerLiter: '' };
const toForm = (v: RideVehicle): VehicleForm => ({
  make: v.make,
  model: v.model,
  color: v.color,
  plate: v.plate,
  kmPerLiter: v.kmPerLiter === null ? '' : String(v.kmPerLiter).replace('.', ','),
});

/** Distância aproximada em metros (só para a validação na tela; o servidor confere de novo). */
function meters(a: MapPoint, b: MapPoint) {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const dx = (b.lng - a.lng) * k * 111_320;
  const dy = (b.lat - a.lat) * 110_574;
  return Math.hypot(dx, dy);
}

const parseKml = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));

/**
 * Publicar carona (motorista). Mapa no topo com a prévia do trajeto; formulário
 * abaixo; botão fixo no rodapé. Com carona publicada, abre preenchido (editar).
 */
export default function PublishScreen() {
  const { myRide } = useApp();
  // A carona pode chegar depois da tela montar (abrir /publish direto, recarregar):
  // remonta o formulário para ele abrir preenchido em vez de vazio.
  return <PublishForm key={myRide?.groupId ?? 'new'} />;
}

function PublishForm() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { myRide, publishRide, userId, online } = useApp();

  const [origin, setOrigin] = useState<RidePlace | null>(myRide?.origin ?? null);
  const [destination, setDestination] = useState<RidePlace | null>(myRide?.destination ?? null);
  const [stops, setStops] = useState<(RidePlace | null)[]>(myRide?.stops ?? []);
  const [arrival, setArrival] = useState(myRide?.arrival ?? '08:00');
  const [days, setDays] = useState<DayKey[]>(myRide?.days ?? ['seg', 'ter', 'qua', 'qui', 'sex']);
  const [seats, setSeats] = useState(myRide?.seats ?? 3);
  const [maxStops, setMaxStops] = useState(myRide?.maxStops ?? 3);
  const [detour, setDetour] = useState(myRide?.maxDetourMinutes ?? 8);
  const [vehicle, setVehicle] = useState<VehicleForm>(myRide ? toForm(myRide.vehicle) : EMPTY_VEHICLE);
  const [savedVehicle, setSavedVehicle] = useState<RideVehicle | null>(myRide?.vehicle ?? null);
  const [vehicleOpen, setVehicleOpen] = useState(!myRide);
  const [picking, setPicking] = useState<Target | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverFields, setServerFields] = useState<Record<string, string>>({});

  // Sem carona ainda: usa o carro já cadastrado (se houver) e mostra o resumo recolhido.
  useEffect(() => {
    if (myRide || !online || !userId) return;
    let alive = true;
    loadMyVehicle(userId)
      .then((v) => {
        if (!alive || !v) return;
        setSavedVehicle(v);
        setVehicle(toForm(v));
        setVehicleOpen(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [myRide, online, userId]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!origin) e.origin = 'Escolha a partida.';
    if (!destination) e.destination = 'Escolha o destino.';
    else if (origin && meters(origin, destination) < 500) e.destination = 'Destino muito perto da partida.';
    stops.forEach((s, i) => {
      if (!s) e[`stops.${i}`] = 'Escolha a parada ou remova.';
    });
    if (days.length === 0) e.days = 'Escolha pelo menos um dia.';
    if (!vehicle.make.trim()) e['vehicle.make'] = 'Informe a marca.';
    if (!vehicle.model.trim()) e['vehicle.model'] = 'Informe o modelo.';
    if (!vehicle.color.trim()) e['vehicle.color'] = 'Informe a cor.';
    if (!PLATE_RE.test(normalizePlate(vehicle.plate))) e['vehicle.plate'] = 'Placa inválida. Ex.: ABC1D23.';
    const kml = parseKml(vehicle.kmPerLiter);
    const { min, max } = RIDE_LIMITS.kmPerLiter;
    if (kml !== null && (!Number.isFinite(kml) || kml < min || kml > max))
      e['vehicle.kmPerLiter'] = `Consumo: de ${min} a ${max} km/l.`;
    return e;
  }, [origin, destination, stops, days, vehicle]);

  // O servidor recusa trocar uma carona que já tem passageiros ('has_members').
  const locked = !!myRide && myRide.seatsFilled > 0;

  const err = (field: string) => serverFields[field] ?? (submitted ? errors[field] : undefined);

  // Mapa: prévia reta partida → paradas → destino.
  const map = useMemo(() => rideMap({ origin, destination, stops }), [origin, destination, stops]);
  const topBar = Platform.OS === 'web' ? space.md : insets.top + space.sm;
  const mapInsets = useMemo(
    () => ({ top: topBar + 56, bottom: space.lg, left: space.lg, right: space.lg }),
    [topBar],
  );
  const mapHeight = Math.round(height * 0.4);

  const placeAt = (target: Target, p: RidePlace | null) => {
    if (target === 'origin') setOrigin(p);
    else if (target === 'destination') setDestination(p);
    else setStops((s) => s.map((x, i) => (i === target ? p : x)));
    setServerFields({});
  };

  const onMapPress = (p: MapPoint) => {
    if (picking === null) return;
    const label =
      typeof picking === 'number' ? `Parada ${picking + 1} (no mapa)` : picking === 'origin' ? 'Partida no mapa' : 'Destino no mapa';
    placeAt(picking, { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6, label });
    setPicking(null);
  };

  const pickingText =
    picking === null
      ? ''
      : picking === 'origin'
        ? 'Toque no mapa para marcar a partida'
        : picking === 'destination'
          ? 'Toque no mapa para marcar o destino'
          : `Toque no mapa para marcar a parada ${picking + 1}`;

  const changeSeats = (v: number) => {
    setSeats(v);
    setMaxStops((m) => Math.min(m, v));
  };

  const submit = async () => {
    setSubmitted(true);
    setServerFields({});
    setError(null);
    if (Object.keys(errors).length > 0) {
      if (Object.keys(errors).some((k) => k.startsWith('vehicle.'))) setVehicleOpen(true);
      setError('Confira os campos destacados.');
      return;
    }
    setLoading(true);
    try {
      await publishRide({
        origin: origin!,
        destination: destination!,
        stops: stops as RidePlace[],
        days,
        arrival,
        seats,
        maxStops: Math.min(maxStops, seats),
        maxDetourMinutes: detour,
        vehicle: {
          make: vehicle.make.trim(),
          model: vehicle.model.trim(),
          color: vehicle.color.trim(),
          plate: normalizePlate(vehicle.plate),
          kmPerLiter: parseKml(vehicle.kmPerLiter),
        },
      });
      if (router.canGoBack()) router.back();
      else router.replace('/home');
    } catch (e) {
      if (e instanceof RideError && e.fields.length) {
        setServerFields(Object.fromEntries(e.fields.map((f) => [f.field, f.message])));
        if (e.fields.some((f) => f.field.startsWith('vehicle'))) setVehicleOpen(true);
      }
      setError(rideErrorMessage(e, friendlyError));
    } finally {
      setLoading(false);
    }
  };

  const arrivals = ARRIVALS.includes(arrival) ? ARRIVALS : [arrival, ...ARRIVALS].sort();
  const detours: number[] = (RIDE_LIMITS.detourOptions as readonly number[]).includes(detour)
    ? [...RIDE_LIMITS.detourOptions]
    : [...RIDE_LIMITS.detourOptions, detour].sort((a, b) => a - b);

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {/* Mapa (≈40% da altura) com a prévia do trajeto */}
      <View style={{ height: mapHeight }}>
        <MapLayer
          markers={map.markers}
          routes={map.routes}
          insets={mapInsets}
          onPress={picking !== null ? onMapPress : undefined}
        />
        <Pressable
          testID="publish-back"
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          style={({ pressed }) => [
            styles.back,
            { top: topBar, backgroundColor: pressed ? c.surfaceAlt : c.surface, borderColor: c.border },
          ]}>
          <Icon name="back" size={20} color={c.text} />
        </Pressable>
        {picking !== null && (
          <View
            style={[styles.banner, { top: topBar, backgroundColor: c.surface, borderColor: c.border }]}
            accessibilityLiveRegion="polite">
            <Icon name="pin" size={18} color={c.primaryInk} />
            <T v="caption" style={{ flex: 1, fontFamily: fonts.bold }}>
              {pickingText}
            </T>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar escolha no mapa"
              onPress={() => setPicking(null)}
              hitSlop={8}
              style={styles.bannerClose}>
              <T v="caption" color={c.primaryInk} style={{ fontFamily: fonts.bold }}>
                Cancelar
              </T>
            </Pressable>
          </View>
        )}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          testID="publish-form">
          <View style={{ gap: space.xs }}>
            <T v="h1">{myRide ? 'Editar carona' : 'Publicar carona'}</T>
            <T muted>Seu trajeto de todo dia. Quem estiver no caminho pede para entrar e divide os custos.</T>
          </View>

          {locked && (
            <View
              testID="publish-locked"
              accessibilityRole="alert"
              style={[styles.lockedNotice, { backgroundColor: c.primarySoft, borderColor: c.primarySoft }]}>
              <T style={{ fontFamily: fonts.bold }}>Sua carona já tem passageiros</T>
              <T v="caption" muted>
                Para mudar trajeto, horário ou veículo, fale com o suporte: quem já assinou precisa ser avisado e
                reacomodado. Para não rodar por um tempo, use Pausar na tela inicial.
              </T>
            </View>
          )}

          <Section title="Trajeto">
            <PlaceField
              testID="publish-origin"
              label="Partida"
              icon="origin"
              placeholder="De onde você sai"
              value={origin}
              onChange={(p) => placeAt('origin', p)}
              picking={picking === 'origin'}
              onPickOnMap={() => setPicking('origin')}
              error={err('origin')}
            />
            {stops.map((s, i) => (
              <PlaceField
                key={i}
                testID={`publish-stop-${i}`}
                label={`Parada ${i + 1}`}
                icon="pin"
                placeholder="Onde você passa no caminho"
                value={s}
                onChange={(p) => placeAt(i, p)}
                picking={picking === i}
                onPickOnMap={() => setPicking(i)}
                onRemove={() => {
                  setStops((all) => all.filter((_, j) => j !== i));
                  setPicking(null);
                  setServerFields({});
                }}
                removeLabel={`Remover parada ${i + 1}`}
                error={err(`stops.${i}`)}
              />
            ))}
            {stops.length < RIDE_LIMITS.maxStopsOnRoute && (
              <Pressable
                testID="publish-add-stop"
                accessibilityRole="button"
                accessibilityLabel="Adicionar parada no caminho"
                onPress={() => setStops((s) => [...s, null])}
                style={({ pressed }) => [styles.addStop, pressed && { backgroundColor: c.surfaceAlt }]}>
                <Icon name="plus" size={18} color={c.primaryInk} />
                <T color={c.primaryInk} style={{ fontFamily: fonts.bold }}>
                  Adicionar parada
                </T>
                <T v="caption" muted>
                  (até {RIDE_LIMITS.maxStopsOnRoute})
                </T>
              </Pressable>
            )}
            <PlaceField
              testID="publish-destination"
              label="Destino"
              icon="flag"
              placeholder="Aonde você chega"
              value={destination}
              onChange={(p) => placeAt('destination', p)}
              picking={picking === 'destination'}
              onPickOnMap={() => setPicking('destination')}
              error={err('destination')}
            />
          </Section>

          <Section title="Chegada" helper="Você chega no destino neste horário. Com passageiros, sai um pouco mais cedo.">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              {arrivals.map((t) => (
                <Chip
                  key={t}
                  testID={`publish-arrival-${t.replace(':', '')}`}
                  label={t}
                  accessibilityLabel={`Chegar às ${t}`}
                  selected={arrival === t}
                  onPress={() => setArrival(t)}
                />
              ))}
            </ScrollView>
          </Section>

          <Section title="Dias">
            <View style={styles.wrap}>
              {DAY_CHIPS.map((d) => {
                const on = days.includes(d.key);
                return (
                  <Chip
                    key={d.key}
                    testID={`publish-day-${d.key}`}
                    label={d.label}
                    accessibilityLabel={DAY_NAMES[d.key]}
                    selected={on}
                    onPress={() =>
                      setDays((all) =>
                        on ? all.filter((x) => x !== d.key) : DAY_CHIPS.map((x) => x.key).filter((k) => k === d.key || all.includes(k)),
                      )
                    }
                  />
                );
              })}
            </View>
            {err('days') ? (
              <T v="caption" color={c.danger}>
                {err('days')}
              </T>
            ) : null}
          </Section>

          <Section title="Vagas" helper="Lugares livres para passageiros, sem contar você.">
            <Stepper
              testID="publish-seats"
              label="Vagas"
              value={seats}
              min={RIDE_LIMITS.seats.min}
              max={RIDE_LIMITS.seats.max}
              onChange={changeSeats}
            />
          </Section>

          <Section
            title="Limite de paradas para buscar passageiros"
            helper="Quantos embarques diferentes você aceita fazer no caminho.">
            <Stepper
              testID="publish-max-stops"
              label="Limite de paradas"
              value={Math.min(maxStops, seats)}
              min={1}
              max={seats}
              onChange={setMaxStops}
              format={(v) => (v === 1 ? '1 parada' : `${v} paradas`)}
            />
          </Section>

          <Section
            title="Desvio máximo"
            helper="Tempo a mais que você aceita no trajeto para buscar e deixar passageiros.">
            <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
              {detours.map((m) => (
                <Chip
                  key={m}
                  testID={`publish-detour-${m}`}
                  label={`${m} min`}
                  accessibilityLabel={`Desvio de até ${m} minutos`}
                  selected={detour === m}
                  onPress={() => setDetour(m)}
                />
              ))}
            </Row>
            <T v="caption" muted>
              {DETOUR_HELP[detour] ?? 'Mais desvio, mais passageiros encontram sua carona.'}
            </T>
          </Section>

          <Section title="Veículo">
            {savedVehicle && !vehicleOpen ? (
              <Card testID="publish-vehicle-saved">
                <Row>
                  <Icon name="car" size={22} color={c.primaryInk} />
                  <View style={{ flex: 1 }}>
                    <T v="title" numberOfLines={1}>
                      {vehicle.make} {vehicle.model}
                    </T>
                    <T v="caption" muted>
                      {vehicle.color} · {normalizePlate(vehicle.plate)}
                      {vehicle.kmPerLiter ? ` · ${vehicle.kmPerLiter} km/l` : ''}
                    </T>
                  </View>
                  <Pressable
                    testID="publish-vehicle-edit"
                    accessibilityRole="button"
                    accessibilityLabel="Alterar veículo"
                    onPress={() => setVehicleOpen(true)}
                    style={({ pressed }) => [styles.smallButton, { backgroundColor: pressed ? c.border : c.surfaceAlt }]}>
                    <T v="caption" color={c.primaryInk} style={{ fontFamily: fonts.bold }}>
                      Alterar
                    </T>
                  </Pressable>
                </Row>
              </Card>
            ) : (
              <View style={{ gap: space.md }}>
                <VehicleField
                  testID="publish-vehicle-make"
                  label="Marca"
                  placeholder="Ex.: Chevrolet"
                  value={vehicle.make}
                  onChange={(make) => setVehicle((v) => ({ ...v, make }))}
                  error={err('vehicle.make')}
                />
                <VehicleField
                  testID="publish-vehicle-model"
                  label="Modelo"
                  placeholder="Ex.: Onix"
                  value={vehicle.model}
                  onChange={(model) => setVehicle((v) => ({ ...v, model }))}
                  error={err('vehicle.model')}
                />
                <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <VehicleField
                      testID="publish-vehicle-color"
                      label="Cor"
                      placeholder="Ex.: Prata"
                      value={vehicle.color}
                      onChange={(color) => setVehicle((v) => ({ ...v, color }))}
                      error={err('vehicle.color')}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <VehicleField
                      testID="publish-vehicle-plate"
                      label="Placa"
                      placeholder="ABC1D23"
                      value={vehicle.plate}
                      onChange={(plate) => setVehicle((v) => ({ ...v, plate: plate.toUpperCase() }))}
                      error={err('vehicle.plate')}
                      autoCapitalize="characters"
                      maxLength={8}
                    />
                  </View>
                </Row>
                <VehicleField
                  testID="publish-vehicle-kml"
                  label="Consumo (km/l) — opcional"
                  placeholder="Ex.: 12,5"
                  value={vehicle.kmPerLiter}
                  onChange={(kmPerLiter) => setVehicle((v) => ({ ...v, kmPerLiter: kmPerLiter.replace(/[^0-9.,]/g, '') }))}
                  error={err('vehicle.kmPerLiter')}
                  keyboardType="decimal-pad"
                  helper="Ajuda a calcular o rateio do combustível."
                />
              </View>
            )}
          </Section>
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.bg }]}>
          {error ? (
            <T v="caption" color={c.danger} testID="publish-error">
              {error}
            </T>
          ) : null}
          <Button
            testID="publish-submit"
            title={myRide ? 'Salvar alterações' : 'Publicar carona'}
            loading={loading}
            disabled={locked}
            onPress={submit}
            icon={<Icon name="car" size={20} color={c.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, helper, children }: { title: string; helper?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ gap: 2 }}>
        <T v="title">{title}</T>
        {helper ? (
          <T v="caption" muted>
            {helper}
          </T>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function VehicleField({
  label,
  value,
  onChange,
  error,
  helper,
  placeholder,
  testID,
  autoCapitalize = 'words',
  keyboardType,
  maxLength = 40,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  helper?: string;
  placeholder?: string;
  testID?: string;
  autoCapitalize?: 'none' | 'words' | 'characters';
  keyboardType?: 'default' | 'decimal-pad';
  maxLength?: number;
}) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Field
        testID={testID}
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        maxLength={maxLength}
      />
      {error ? (
        <T v="caption" color={c.danger}>
          {error}
        </T>
      ) : helper ? (
        <T v="caption" muted>
          {helper}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  back: {
    position: 'absolute',
    left: space.md,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    position: 'absolute',
    left: space.md + 44 + space.sm,
    right: space.md,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    paddingRight: space.xs,
  },
  lockedNotice: { borderRadius: radius.md, borderWidth: 1, padding: space.md, gap: space.xs },
  bannerClose: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  addStop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    alignSelf: 'flex-start',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  smallButton: { minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
});
