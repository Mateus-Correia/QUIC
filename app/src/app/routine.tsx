import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button, Chip, Field, Row, Screen, T } from '@/components/ui';
import { DAYS, DAY_NAMES, type DayKey } from '@/data/types';
import { useApp } from '@/store/app-store';
import { space } from '@/theme';

const ARRIVALS = ['07:00', '07:30', '08:00', '08:30', '09:00'];

export default function RoutineScreen() {
  const { routine, setRoutine, role } = useApp();
  const [origin, setOrigin] = useState(routine.origin);
  const [destination, setDestination] = useState(routine.destination);
  const [days, setDays] = useState<DayKey[]>(routine.days);
  const [arrival, setArrival] = useState(routine.arrival);

  const valid = origin.trim().length > 2 && destination.trim().length > 2 && days.length > 0;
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
            onPress={() => {
              setRoutine({ origin: origin.trim(), destination: destination.trim(), days, arrival });
              router.replace(isDriver ? '/today' : '/matches');
            }}
          />
        }>
        <T v="h1">Seu trajeto de todo dia</T>
        <T muted>
          {isDriver
            ? 'O Click encaixa passageiros no seu caminho com no máximo 8 minutos de desvio.'
            : 'Usamos só a região aproximada para buscar. Seu endereço exato fica com o motorista depois que você assina.'}
        </T>

        <Field
          testID="routine-origin"
          label="Saio de"
          placeholder="Ex.: Trindade, R. Lauro Linhares"
          value={origin}
          onChangeText={setOrigin}
          textContentType="fullStreetAddress"
        />
        <Field
          testID="routine-destination"
          label="Vou para"
          placeholder="Ex.: Sapiens Parque"
          value={destination}
          onChangeText={setDestination}
        />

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
      </Screen>
    </KeyboardAvoidingView>
  );
}
