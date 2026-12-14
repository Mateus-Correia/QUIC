import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { fullNameError, publicName } from '@/lib/format';
import { friendlyError, useApp } from '@/store/app-store';
import { radius, space, useTheme } from '@/theme';

/**
 * Primeiro acesso, logo depois do código: nome completo e aceite dos Termos de Uso
 * e da Política de Privacidade. Volta aqui também quando sai uma versão nova dos termos.
 */
export default function AboutYou() {
  const { fullName, completeOnboarding } = useApp();
  const { c } = useTheme();
  const [name, setName] = useState(fullName ?? '');
  const [accepted, setAccepted] = useState(false);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameError = fullNameError(name);
  const preview = nameError ? null : publicName(name);
  // Quem já tem nome e só precisa aceitar a versão nova dos termos.
  const returning = !!fullName;

  const submit = async () => {
    setTouched(true);
    if (nameError || !accepted) return;
    setLoading(true);
    setError(null);
    try {
      const next = await completeOnboarding(name);
      router.replace(next);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        footer={
          <Button
            testID="about-continue"
            title="Continuar"
            disabled={!accepted || !!nameError}
            loading={loading}
            onPress={submit}
          />
        }>
        <T v="h1">{returning ? 'Atualizamos nossos termos' : 'Como você se chama?'}</T>
        <T muted>
          {returning
            ? 'Confira seu nome e aceite a versão nova para continuar.'
            : 'Seu nome completo fica só com você. Para os outros, aparece o primeiro nome e a inicial do sobrenome.'}
        </T>

        <Field
          testID="about-name"
          label="Nome e sobrenome"
          placeholder="Ana Ribeiro"
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          autoFocus={!returning}
          maxLength={80}
          value={name}
          onChangeText={setName}
          onBlur={() => setTouched(true)}
          returnKeyType="done"
        />
        {touched && nameError ? (
          <T v="caption" color={c.danger} testID="about-name-error" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {nameError}
          </T>
        ) : preview ? (
          <T v="caption" muted testID="about-preview">
            Os outros vão ver: <T v="caption" style={{ fontWeight: '700' }}>{preview}</T>
          </T>
        ) : null}

        <Pressable
          testID="about-accept"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          accessibilityLabel="Li e aceito os Termos de Uso e a Política de Privacidade"
          onPress={() => setAccepted((v) => !v)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: space.sm,
            minHeight: 44,
            paddingVertical: space.xs,
            opacity: pressed ? 0.7 : 1,
          })}>
          <View
            style={{
              width: 24,
              height: 24,
              marginTop: 1,
              borderRadius: radius.sm,
              borderWidth: 2,
              borderColor: accepted ? c.primary : c.border,
              backgroundColor: accepted ? c.primary : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            {accepted && (
              <T v="label" color={c.onPrimary} style={{ lineHeight: 18 }}>
                ✓
              </T>
            )}
          </View>
          <T style={{ flex: 1 }}>
            Li e aceito os{' '}
            <T color={c.primaryInk} style={{ fontWeight: '700' }} onPress={() => router.push('/legal/terms')}>
              Termos de Uso
            </T>{' '}
            e a{' '}
            <T color={c.primaryInk} style={{ fontWeight: '700' }} onPress={() => router.push('/legal/privacy')}>
              Política de Privacidade
            </T>
            .
          </T>
        </Pressable>

        {error && (
          <T v="caption" color={c.danger} testID="about-error" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </T>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
