import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Divider, Row, Screen, T } from '@/components/ui';
import { getGroup } from '@/data/mock';
import { brl, brlCents } from '@/lib/format';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

type Method = 'pix' | 'card';

export default function Subscribe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const group = getGroup(id);
  const { subscribe } = useApp();
  const { c } = useTheme();
  const [method, setMethod] = useState<Method>('pix');
  const [loading, setLoading] = useState(false);

  if (!group) return null;

  // Taxa Click = 15% sobre o rateio, cobrada à parte do passageiro (docs/seguranca/regulatorio.md).
  const driverPart = Math.round((group.priceMonth / 1.15) * 100) / 100;
  const fee = Math.round((group.priceMonth - driverPart) * 100) / 100;

  const confirm = () => {
    setLoading(true);
    // Fase 0: simulado. Fase 2: cobrança Pix/cartão com split via gateway (docs/backend/api.md).
    setTimeout(() => {
      subscribe(group.id);
      setLoading(false);
      router.dismissAll();
      router.replace('/today');
    }, 700);
  };

  return (
    <Screen
      edges={['bottom']}
      contentStyle={{ paddingTop: space.xl }}
      footer={<Button testID="subscribe-confirm" title={`Pagar ${brl(group.priceMonth)}`} loading={loading} onPress={confirm} />}>
      <T v="h2">Assinar 30 dias</T>
      <T muted>
        Com {group.driver.name}, passando às {group.pickup.time}. Renova automaticamente; cancele quando quiser.
      </T>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Sua cota do rateio</T>
          <T>{brlCents(driverPart)}</T>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Taxa Click (15% sobre a cota)</T>
          <T>{brlCents(fee)}</T>
        </Row>
        <Divider />
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="bodyLg" style={{ fontWeight: '700' }}>
            Total do mês
          </T>
          <T v="title">{brlCents(group.priceMonth)}</T>
        </Row>
      </Card>

      <T v="label" muted>
        Forma de pagamento
      </T>
      <View style={{ gap: space.sm }}>
        {(
          [
            { k: 'pix', t: 'Pix', d: 'Aprovação na hora' },
            { k: 'card', t: 'Cartão de crédito', d: 'Cobrança recorrente todo mês' },
          ] as const
        ).map((m) => {
          const on = method === m.k;
          return (
            <Card
              key={m.k}
              onPress={() => setMethod(m.k)}
              accessibilityLabel={m.t}
              style={on && { borderColor: c.primary, borderWidth: 2 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <T v="bodyLg" style={{ fontWeight: '700' }}>
                    {m.t}
                  </T>
                  <T v="caption" muted>
                    {m.d}
                  </T>
                </View>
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
            </Card>
          );
        })}
      </View>
      <T v="caption" muted>
        Se o motorista faltar, o dia é devolvido em crédito. Pagamento simulado nesta versão de demonstração.
      </T>
    </Screen>
  );
}
