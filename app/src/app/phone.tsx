import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

import { Button, Field, Screen, T } from '@/components/ui';
import { formatPhone } from '@/lib/format';
import { useApp } from '@/store/app-store';

export default function Phone() {
  const { setPhone } = useApp();
  const [value, setValue] = useState('');
  const digits = value.replace(/\D/g, '');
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
            onPress={() => {
              setPhone(digits);
              router.push('/code');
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
      </Screen>
    </KeyboardAvoidingView>
  );
}
