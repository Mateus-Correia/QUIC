import { router } from 'expo-router';
import { Alert, View } from 'react-native';

import { Avatar, Button, Card, Divider, Row, Screen, Stat, T } from '@/components/ui';
import { compareMonthly } from '@/data/mock';
import { formatPhone } from '@/lib/format';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

const ROLE_LABEL = { passenger: 'Passageiro', driver: 'Motorista', both: 'Passageiro e motorista' } as const;

export default function Profile() {
  const { phone, role, subscription, cancelSubscription, signOut, groupById } = useApp();
  const { c } = useTheme();
  const group = groupById(subscription?.groupId);

  // Impacto estimado do mês: 22 viagens de ida e volta.
  const km = (group?.kmShared ?? 0) * 2 * 22;
  const co2 = Math.round(km * 0.12); // kg CO₂ evitados (carro médio a gasolina)
  const saving = group ? compareMonthly(group).uber - group.priceMonth : 0;

  return (
    <Screen tabs>
      <Row gap={space.md}>
        <Avatar name="Você" size={56} />
        <View style={{ gap: 2 }}>
          <T v="h2">Você</T>
          <T muted>
            {formatPhone(phone) || 'sem telefone'} · {role ? ROLE_LABEL[role] : '—'}
          </T>
        </View>
      </Row>

      <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
        <T v="label" color={c.primaryInk}>
          Seu impacto no mês
        </T>
        <Row gap={space.md}>
          <Stat value={group ? '1' : '0'} label="carro a menos na rua" />
          <Stat value={`${co2} kg`} label="de CO₂ evitados" />
          <Stat value={saving > 0 ? `R$ ${saving}` : 'R$ 0'} label="economizados" />
        </Row>
      </Card>

      <Card>
        <T v="label" muted>
          Assinatura
        </T>
        {group ? (
          <>
            <T v="bodyLg">Grupo de {group.driver.name}</T>
            <T muted>Renova em 30 dias · R$ {group.priceMonth}/mês</T>
            <Button
              title="Cancelar assinatura"
              kind="ghost"
              onPress={() =>
                Alert.alert('Cancelar assinatura?', 'Você mantém a vaga até o fim do período pago.', [
                  { text: 'Manter', style: 'cancel' },
                  { text: 'Cancelar', style: 'destructive', onPress: cancelSubscription },
                ])
              }
            />
          </>
        ) : (
          <T muted>Nenhuma assinatura ativa.</T>
        )}
      </Card>

      <Card>
        <T v="label" muted>
          Segurança
        </T>
        <T>Contato de confiança</T>
        <T v="caption" muted>
          Recebe sua viagem ao vivo quando você toca em Compartilhar ou Emergência.
        </T>
        <Divider />
        <T>Verificação de identidade</T>
        <T v="caption" muted>
          Documento + selfie. Obrigatório antes da primeira viagem.
        </T>
      </Card>

      <Button
        title="Sair"
        kind="secondary"
        onPress={async () => {
          await signOut();
          router.replace('/welcome');
        }}
      />
    </Screen>
  );
}
