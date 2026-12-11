import { router } from 'expo-router';
import { View } from 'react-native';

import { GroupCard } from '@/components/group-card';
import { Button, Screen, T } from '@/components/ui';
import { useApp } from '@/store/app-store';
import { space } from '@/theme';

export default function Groups() {
  const { subscription, matches, groupById } = useApp();
  const mine = groupById(subscription?.groupId);
  const others = (matches ?? []).filter((g) => g.id !== mine?.id);
  const open = (id: string) => router.push({ pathname: '/group/[id]', params: { id } });

  return (
    <Screen tabs>
      <T v="h1">Grupos</T>
      {mine && (
        <View style={{ gap: space.sm }}>
          <T v="label" muted>
            Meu grupo
          </T>
          <GroupCard group={mine} onPress={() => open(mine.id)} />
        </View>
      )}
      <View style={{ gap: space.sm }}>
        <T v="label" muted>
          {mine ? 'Outros no seu caminho' : 'No seu caminho'}
        </T>
        {others.map((g) => (
          <GroupCard key={g.id} group={g} onPress={() => open(g.id)} />
        ))}
        {matches === null && (
          <Button title="Buscar grupos" kind="secondary" onPress={() => router.push('/matches')} />
        )}
      </View>
      <Button title="Mudar meu trajeto" kind="secondary" onPress={() => router.push('/routine')} />
    </Screen>
  );
}
