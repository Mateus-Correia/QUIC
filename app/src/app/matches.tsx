import { router } from 'expo-router';
import { View } from 'react-native';

import { GroupCard } from '@/components/group-card';
import { Button, Screen, T } from '@/components/ui';
import { findGroups } from '@/data/mock';
import { daysShort } from '@/data/types';
import { useApp } from '@/store/app-store';
import { space } from '@/theme';

export default function Matches() {
  const { routine } = useApp();
  const groups = findGroups(routine);
  const daysLabel = daysShort(routine.days);

  return (
    <Screen edges={['bottom']}>
      <T v="h1">{groups.length > 0 ? `${groups.length} Grupos Click no seu caminho` : 'Ainda não tem grupo aqui'}</T>
      <T muted>
        {routine.origin || 'Sua casa'} → {routine.destination || 'seu destino'} · {daysLabel} · chegar até {routine.arrival}
      </T>

      {groups.length === 0 ? (
        <View style={{ gap: space.md, marginTop: space.lg }}>
          <T>
            Vamos te avisar quando alguém fizer esse trajeto. Quanto mais gente pedir, mais rápido aparece um motorista.
          </T>
          <Button title="Mudar trajeto" kind="secondary" onPress={() => router.replace('/routine')} />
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
