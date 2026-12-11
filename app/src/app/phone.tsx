import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { formatPhone, phoneDigits } from '@/lib/format';
import { friendlyError, useApp } from '@/store/app-store';
import { useTheme } from '@/theme';

export default function Phone() {
  const { requestCode } = useApp();
  const { c } = useTheme();
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = phoneDigits(value);
  const valid = digits.length === 11;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['bottom']}
        footer={
          <Button
            testID="phone-continue"
            title="Receber código"
            disabled={!valid}
            loading={loading}
            onPress={async () => {
              setLoading(true);
              setError(null);
              try {
                await requestCode(digits);
                router.push('/code');
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                setLoading(false);
              }
            }}
          />
        }>
        <T v="h1">Qual é o seu celular?</T>
        <T muted>Vamos mandar um código por SMS. Seu número só aparece para o seu grupo.</T>
        <Field
          testID="phone-input"
          label="Celular com DDD"
          placeholder="(48) 99999-9999"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          autoFocus
          value={formatPhone(value)}
          onChangeText={setValue}
          maxLength={15}
        />
        {error && (
          <T v="caption" color={c.danger} testID="phone-error">
            {error}
          </T>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
