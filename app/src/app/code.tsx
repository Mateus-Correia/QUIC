import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { formatPhone } from '@/lib/format';
import { useApp } from '@/store/app-store';
import { useTheme } from '@/theme';

export default function Code() {
  const { phone, verify } = useApp();
  const { c } = useTheme();
  const [code, setCode] = useState('');
  const [seconds, setSeconds] = useState(30);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const submit = () => {
    setLoading(true);
    // Fase 0: qualquer código de 6 dígitos é aceito. Fase 1: Supabase Auth (OTP por SMS).
    setTimeout(() => {
      verify();
      setLoading(false);
      router.dismissAll();
      router.replace('/role');
    }, 500);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['bottom']}
        footer={
          <Button testID="code-verify" title="Confirmar" disabled={code.length !== 6} loading={loading} onPress={submit} />
        }>
        <T v="h1">Digite o código</T>
        <T muted>Enviamos 6 dígitos para {formatPhone(phone)}.</T>
        <Field
          testID="code-input"
          label="Código"
          placeholder="000000"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          autoFocus
          maxLength={6}
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
        />
        {seconds > 0 ? (
          <T v="caption" muted>
            Reenviar em {seconds}s
          </T>
        ) : (
          <T v="caption" color={c.primary} onPress={() => setSeconds(30)}>
            Reenviar código
          </T>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
