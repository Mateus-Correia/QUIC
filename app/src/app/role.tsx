import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Card, Row, Screen, Button, T } from '@/components/ui';
import type { Role } from '@/data/types';
import { friendlyError, useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

const OPTIONS: { role: Role; title: string; desc: string; testID: string }[] = [
  { role: 'passenger', title: 'Quero carona', desc: 'Assino uma vaga fixa no trajeto que faço todo dia.', testID: 'role-passenger' },
  { role: 'driver', title: 'Vou de carro', desc: 'Ofereço os bancos vagos e divido os custos do caminho.', testID: 'role-driver' },
  { role: 'both', title: 'Os dois', desc: 'Depende do dia. Posso dar e pegar carona.', testID: 'role-both' },
];

export default function RoleScreen() {
  const { setRole } = useApp();
  const { c } = useTheme();
  const [selected, setSelected] = useState<Role | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen
      edges={['bottom']}
      footer={
        <Button
          testID="role-continue"
          title="Continuar"
          disabled={!selected}
          loading={loading}
          onPress={async () => {
            if (!selected) return;
            setLoading(true);
            setError(null);
            try {
              await setRole(selected);
              router.replace('/home');
            } catch (e) {
              setError(friendlyError(e));
            } finally {
              setLoading(false);
            }
          }}
        />
      }>
      <T v="h1">Como você vai usar o Click?</T>
      <T muted>Dá para mudar depois em Perfil → Editar conta.</T>
      {error && (
        <T v="caption" color={c.danger}>
          {error}
        </T>
      )}
      <View style={{ gap: space.sm, marginTop: space.sm }}>
        {OPTIONS.map((o) => {
          const on = selected === o.role;
          return (
            <Card
              key={o.role}
              testID={o.testID}
              accessibilityLabel={o.title}
              onPress={() => setSelected(o.role)}
              style={on && { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="title">{o.title}</T>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 2,
                    borderColor: on ? c.primary : c.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} />}
                </View>
              </Row>
              <T muted>{o.desc}</T>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
