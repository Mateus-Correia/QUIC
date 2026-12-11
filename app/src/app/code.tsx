import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { formatPhone } from '@/lib/format';
import { friendlyError, useApp } from '@/store/app-store';
import { useTheme } from '@/theme';

export default function Code() {
  const { phone, verifyCode, requestCode } = useApp();
  const { c } = useTheme();
  const [code, setCode] = useState('');
  const [seconds, setSeconds] = useState(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      // Sem Supabase (Fase 0) qualquer código de 6 dígitos é aceito.
      const next = await verifyCode(code);
      router.dismissAll();
      router.replace(next);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    setSeconds(30);
    try {
      await requestCode(phone);
    } catch (e) {
      setError(friendlyError(e));
    }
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
        {error && (
          <T v="caption" color={c.danger} testID="code-error" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </T>
        )}
        {seconds > 0 ? (
          <T v="caption" muted style={{ minHeight: 44, textAlignVertical: 'center' }}>
            Reenviar em {seconds}s
          </T>
        ) : (
          <Pressable
            testID="code-resend"
            accessibilityRole="button"
            onPress={resend}
            style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T v="body" color={c.primaryInk} style={{ fontWeight: '600' }}>
              Reenviar código
            </T>
          </Pressable>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
