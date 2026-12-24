import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button, Chip, Field, Row, Screen, T } from '@/components/ui';
import { searchPlaces, type Place } from '@/data/places';
import { DAYS, DAY_NAMES, type DayKey, type LatLng } from '@/data/types';
import { friendlyError, useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

const ARRIVALS = ['07:00', '07:30', '08:00', '08:30', '09:00'];

export default function RoutineScreen() {
  const { routine, setRoutine, role, online } = useApp();
  const { c } = useTheme();
  const [origin, setOrigin] = useState(routine.origin);
  const [originPoint, setOriginPoint] = useState<LatLng | undefined>(routine.originPoint);
  const [destination, setDestination] = useState(routine.destination);
  const [destinationPoint, setDestinationPoint] = useState<LatLng | undefined>(routine.destinationPoint);
  const [days, setDays] = useState<DayKey[]>(routine.days);
  const [arrival, setArrival] = useState(routine.arrival);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Conectado ao banco, origem e destino precisam de coordenadas (escolhidas na lista).
  const located = !online || (originPoint && destinationPoint);
  const valid = origin.trim().length > 2 && destination.trim().length > 2 && days.length > 0 && located;
  const toggle = (d: DayKey) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  const isDriver = role === 'driver';

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['bottom']}
        footer={
          <Button
            testID="routine-search"
            title={isDriver ? 'Publicar meu trajeto' : 'Encontrar meu Click'}
            disabled={!valid}
            loading={loading}
            onPress={async () => {
              setLoading(true);
              setError(null);
              try {
                await setRoutine({
                  id: routine.id,
                  origin: origin.trim(),
                  destination: destination.trim(),
                  originPoint,
                  destinationPoint,
                  days,
                  arrival,
                });
                router.replace(isDriver ? '/today' : '/matches');
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                setLoading(false);
              }
            }}
          />
        }>
        <T v="h1">Seu trajeto de todo dia</T>
        <T muted>
          {isDriver
            ? 'O Click encaixa passageiros no seu caminho com no máximo 8 minutos de desvio.'
            : 'Usamos só a região aproximada para buscar. Seu endereço exato fica com o motorista depois que você reserva.'}
        </T>

        <Field
          testID="routine-origin"
          label="Saio de"
          placeholder="Ex.: Trindade, R. Lauro Linhares"
          value={origin}
          onChangeText={(t) => {
            setOrigin(t);
            setOriginPoint(undefined);
          }}
          textContentType="fullStreetAddress"
        />
        {!originPoint && (
          <Suggestions
            testID="routine-origin-suggestion"
            text={origin}
            onPick={(p) => {
              setOrigin(p.label);
              setOriginPoint({ lat: p.lat, lng: p.lng });
            }}
          />
        )}
        <Field
          testID="routine-destination"
          label="Vou para"
          placeholder="Ex.: Sapiens Parque"
          value={destination}
          onChangeText={(t) => {
            setDestination(t);
            setDestinationPoint(undefined);
          }}
        />
        {!destinationPoint && (
          <Suggestions
            testID="routine-destination-suggestion"
            text={destination}
            onPick={(p) => {
              setDestination(p.label);
              setDestinationPoint({ lat: p.lat, lng: p.lng });
            }}
          />
        )}
        {online && !located && origin.length > 2 && destination.length > 2 && (
          <T v="caption" muted>
            Escolha origem e destino na lista. Nesta fase o Click atende a Grande Florianópolis.
          </T>
        )}

        <View style={{ gap: space.xs }}>
          <T v="label" muted>
            Dias
          </T>
          <Row gap={6}>
            {DAYS.map((d) => (
              <Chip
                grow
                key={d.key}
                testID={`routine-day-${d.key}`}
                label={d.label}
                accessibilityLabel={DAY_NAMES[d.key]}
                selected={days.includes(d.key)}
                onPress={() => toggle(d.key)}
              />
            ))}
          </Row>
        </View>

        <View style={{ gap: space.xs }} testID="routine-arrival">
          <T v="label" muted>
            Quero chegar até
          </T>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {ARRIVALS.map((a) => (
              <Chip key={a} testID={`routine-arrival-${a.replace(':', '')}`} label={a} selected={arrival === a} onPress={() => setArrival(a)} />
            ))}
          </Row>
        </View>
        {error && (
          <T v="caption" color={c.danger} testID="routine-error">
            {error}
          </T>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Suggestions({ text, onPick, testID }: { text: string; onPick: (p: Place) => void; testID: string }) {
  const places = searchPlaces(text);
  if (places.length === 0) return null;
  return (
    <Row gap={6} style={{ flexWrap: 'wrap', marginTop: -space.xs }}>
      {places.map((p, i) => (
        <Chip key={p.label} testID={`${testID}-${i}`} label={p.label} onPress={() => onPick(p)} />
      ))}
    </Row>
  );
}
