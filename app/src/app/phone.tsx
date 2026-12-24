import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { formatPhone, phoneDigits } from '@/lib/format';
import { friendlyError, useApp, type AuthMode } from '@/store/app-store';
import { useTheme } from '@/theme';

const COPY: Record<AuthMode, { title: string; lead: string }> = {
  signup: {
    title: 'Crie sua conta',
    lead: 'Seu celular é o seu login, sem senha. Mandamos um código por SMS.',
  },
  login: {
    title: 'Entre na sua conta',
    lead: 'Digite o celular da sua conta. Mandamos um código por SMS.',
  },
};

export default function Phone() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: AuthMode = params.mode === 'login' ? 'login' : 'signup';
  const { requestCode } = useApp();
  const { c } = useTheme();
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ text: string; noAccount: boolean } | null>(null);
  const digits = phoneDigits(value);
  const valid = digits.length === 11;

  const send = async (m: AuthMode) => {
    setLoading(true);
    setError(null);
    try {
      await requestCode(digits, m);
      router.push('/code');
    } catch (e) {
      const text = friendlyError(e);
      setError({ text, noAccount: text.startsWith('Não achamos') });
    } finally {
      setLoading(false);
    }
  };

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
            onPress={() => send(mode)}
          />
        }>
        <T v="h1">{COPY[mode].title}</T>
        <T muted>{COPY[mode].lead}</T>
        <Field
          testID="phone-input"
          label="Celular com DDD"
          placeholder="(48) 99999-9999"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          autoFocus
          value={formatPhone(value)}
          onChangeText={(t) => {
            setValue(t);
            // O erro era do número anterior: some assim que a pessoa corrige.
            if (error) setError(null);
          }}
          maxLength={15}
        />
        {error && (
          <T v="caption" color={c.danger} testID="phone-error" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error.text}
          </T>
        )}
        {error?.noAccount && (
          <Pressable
            testID="phone-signup-instead"
            accessibilityRole="button"
            onPress={() => {
              router.setParams({ mode: 'signup' });
              send('signup');
            }}
            style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T v="body" color={c.primaryInk} style={{ fontWeight: '600' }}>
              Criar conta com esse número
            </T>
          </Pressable>
        )}
        <Pressable
          testID="phone-switch-mode"
          accessibilityRole="button"
          onPress={() => {
            setError(null);
            router.setParams({ mode: mode === 'login' ? 'signup' : 'login' });
          }}
          style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <T v="body" muted>
            {mode === 'login' ? 'Ainda não tem conta? ' : 'Já tem conta? '}
            <T v="body" color={c.primaryInk} style={{ fontWeight: '600' }}>
              {mode === 'login' ? 'Criar conta' : 'Entrar'}
            </T>
          </T>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
