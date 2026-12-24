import { router } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { Avatar, Button, Card, Divider, Row, Screen, Stat, T } from '@/components/ui';
import { compareMonthly } from '@/data/mock';
import { brlCents, formatPhone } from '@/lib/format';
import { reservationLabel } from '@/lib/packages';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

const ROLE_LABEL = { passenger: 'Passageiro', driver: 'Motorista', both: 'Passageiro e motorista' } as const;

export default function Profile() {
  const { phone, role, name, avatarUri, email, emergency, subscription, cancelSubscription, signOut, groupById } = useApp();
  const { c } = useTheme();
  const group = groupById(subscription?.groupId);

  // Impacto estimado do mês: 22 viagens de ida e volta.
  const km = (group?.kmShared ?? 0) * 2 * 22;
  const co2 = Math.round(km * 0.12); // kg CO₂ evitados (carro médio a gasolina)
  const saving = group ? compareMonthly(group).uber - group.priceMonth : 0;

  return (
    <Screen tabs>
      <Card testID="profile-account" accessibilityLabel="Sua conta: foto, nome, e-mail e contato" onPress={() => router.push('/account')}>
        <Row gap={space.md}>
          <Avatar name={name} uri={avatarUri} size={56} />
          <View style={{ gap: 2, flex: 1 }}>
            <T v="h2">{name}</T>
            <T muted numberOfLines={1}>
              {formatPhone(phone) || 'sem telefone'} · {role ? ROLE_LABEL[role] : '—'}
            </T>
            <T v="caption" color={c.primaryInk} style={{ fontWeight: '600' }}>
              {email ? 'Editar conta' : 'Completar conta: foto e e-mail'}
            </T>
          </View>
        </Row>
      </Card>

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
          Sua reserva
        </T>
        {group && subscription ? (
          <>
            <T v="bodyLg">Grupo de {group.driver.name}</T>
            <T muted>
              {reservationLabel(subscription)} · {brlCents(subscription.totalCents / 100)}
            </T>
            <T v="caption" muted>
              {subscription.autoRenew ? 'Renova ao fim do período. Cancele quando quiser.' : 'Avulsa: não renova.'}
            </T>
            <Button
              title="Cancelar reserva"
              kind="ghost"
              onPress={() =>
                Alert.alert('Cancelar reserva?', 'Você mantém a vaga até o fim do período pago.', [
                  { text: 'Manter', style: 'cancel' },
                  { text: 'Cancelar', style: 'destructive', onPress: cancelSubscription },
                ])
              }
            />
          </>
        ) : (
          <T muted>Nenhuma reserva ativa.</T>
        )}
      </Card>

      <Card>
        <T v="label" muted>
          Segurança
        </T>
        <Pressable accessibilityRole="button" onPress={() => router.push('/account')} style={{ minHeight: 44, gap: 2 }}>
          <T>Contato de confiança</T>
          <T v="caption" muted>
            {emergency
              ? `${emergency.name} · ${formatPhone(emergency.phone)}`
              : 'Ninguém ainda. Toque para escolher quem recebe sua viagem ao vivo.'}
          </T>
        </Pressable>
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
