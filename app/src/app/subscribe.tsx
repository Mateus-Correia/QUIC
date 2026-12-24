import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Divider, Row, Screen, T } from '@/components/ui';
import { brlCents } from '@/lib/format';
import { isPackageKind, packageLabel, packagePeriod, periodLabel } from '@/lib/packages';
import { useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

type Method = 'pix' | 'card';

export default function Subscribe() {
  const { id, pkg } = useLocalSearchParams<{ id: string; pkg?: string }>();
  const { subscribe, groupById } = useApp();
  const group = groupById(id);
  const { c } = useTheme();
  const [method, setMethod] = useState<Method>('pix');
  const [loading, setLoading] = useState(false);

  const kind = isPackageKind(pkg) ? pkg : 'month';
  const option = group?.packages.find((p) => p.kind === kind);
  if (!group || !option) return null;

  // Cota do rateio + taxa Click por cima, paga pelo passageiro (docs/seguranca/regulatorio.md).
  const period = periodLabel(packagePeriod(group.days, option.rides));
  const day = kind === 'day';
  const feePct = Math.round(option.feeRate * 100);

  const confirm = () => {
    setLoading(true);
    // Fase 0: simulado. Fase 2: cobrança Pix/cartão com split via gateway (docs/backend/api.md).
    setTimeout(() => {
      subscribe(group.id, kind);
      setLoading(false);
      router.dismissAll();
      router.replace('/today');
    }, 700);
  };

  return (
    <Screen
      edges={['bottom']}
      contentStyle={{ paddingTop: space.xl }}
      footer={
        <Button testID="subscribe-confirm" title={`Pagar ${brlCents(option.totalCents / 100)}`} loading={loading} onPress={confirm} />
      }>
      <T v="h2">{day ? 'Reservar um dia' : `Reservar ${packageLabel(kind).toLowerCase()}`}</T>
      <T muted>
        Com {group.driver.name}, passando às {group.pickup.time}.{' '}
        {day ? `Só ${period}. Avulsa: não renova.` : `De ${period} (${option.rides} viagens). Renova ao fim do período; cancele quando quiser.`}
      </T>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Sua cota do rateio</T>
          <T>{brlCents(option.shareCents / 100)}</T>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T muted>Taxa Click ({feePct}% sobre a cota)</T>
          <T>{brlCents(option.platformFeeCents / 100)}</T>
        </Row>
        <Divider />
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="bodyLg" style={{ fontWeight: '700' }}>
            Total
          </T>
          <T v="title">{brlCents(option.totalCents / 100)}</T>
        </Row>
      </Card>

      <T v="label" muted>
        Forma de pagamento
      </T>
      <View style={{ gap: space.sm }}>
        {(
          [
            { k: 'pix', t: 'Pix', d: 'Aprovação na hora' },
            { k: 'card', t: 'Cartão de crédito', d: day ? 'Cobrança única' : 'Cobrado de novo a cada renovação' },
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
