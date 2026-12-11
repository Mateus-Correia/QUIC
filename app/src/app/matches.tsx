import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { GroupCard } from '@/components/group-card';
import { Button, Screen, T } from '@/components/ui';
import { daysShort, type Group } from '@/data/types';
import type { EmptyReason } from '@/lib/api';
import { friendlyError, useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

/** Por que ninguém apareceu, na língua do usuário (códigos do api.md, seção 2). */
const EMPTY_TEXT: Record<EmptyReason, string> = {
  no_drivers: 'Ainda não tem motorista fazendo esse trajeto.',
  out_of_corridor: 'Nenhum motorista passa perto o bastante da sua origem e do seu destino.',
  no_common_days: 'Os motoristas desse caminho não vão nos dias que você escolheu.',
  car_full: 'Os carros desse caminho estão lotados no momento.',
  detour_too_long: 'Te buscar faria o motorista desviar demais do caminho dele.',
  passenger_delay: 'Te buscar atrasaria demais quem já está no grupo.',
  time_window: 'Os horários dos motoristas não batem com a sua chegada.',
};

export default function Matches() {
  const { routine, searchMatches } = useApp();
  const { c } = useTheme();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [empty, setEmpty] = useState<EmptyReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const daysLabel = daysShort(routine.days);

  useEffect(() => {
    let alive = true;
    searchMatches()
      .then((r) => {
        if (!alive) return;
        setGroups(r.groups);
        setEmpty(r.empty);
      })
      .catch((e) => alive && setError(friendlyError(e)));
    return () => {
      alive = false;
    };
    // Busca uma vez por abertura da tela (ou quando o usuário tenta de novo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const subtitle = (
    <T muted>
      {routine.origin || 'Sua casa'} → {routine.destination || 'seu destino'} · {daysLabel} · chegar até {routine.arrival}
    </T>
  );

  if (error) {
    return (
      <Screen edges={['bottom']}>
        <T v="h1">Não deu para buscar agora</T>
        <T color={c.danger}>{error}</T>
        <Button title="Tentar de novo" onPress={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }} />
      </Screen>
    );
  }

  if (groups === null) {
    return (
      <Screen edges={['bottom']}>
        <T v="h1">Procurando seu Click…</T>
        {subtitle}
        <View style={{ paddingVertical: space.xl }} testID="matches-loading">
          <ActivityIndicator color={c.primaryInk} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <T v="h1">
        {groups.length === 0
          ? 'Ainda não tem grupo aqui'
          : groups.length === 1
            ? '1 Grupo Click no seu caminho'
            : `${groups.length} Grupos Click no seu caminho`}
      </T>
      {subtitle}

      {groups.length === 0 ? (
        <View style={{ gap: space.md, marginTop: space.lg }} testID="matches-empty">
          {empty && <T>{EMPTY_TEXT[empty]}</T>}
          <T muted>
            Vamos te avisar quando alguém fizer esse trajeto. Quanto mais gente pedir, mais rápido aparece um motorista.
          </T>
          <Button title="Mudar trajeto" kind="secondary" onPress={() => router.replace('/routine')} />
          <Button title="Agora não, ver o app" kind="ghost" onPress={() => router.replace('/today')} />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          {groups.map((g, i) => (
            <GroupCard
              key={g.id}
              testID={`match-card-${i}`}
              group={g}
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
            />
          ))}
          <Button title="Agora não, ver o app" kind="ghost" onPress={() => router.replace('/today')} />
        </View>
      )}
    </Screen>
  );
}
