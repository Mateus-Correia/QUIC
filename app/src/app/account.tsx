import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { Avatar, Button, Card, Divider, Field, Pill, Row, Screen, T } from '@/components/ui';
import { formatPhone, fullNameError, isEmail, phoneDigits, publicName } from '@/lib/format';
import type { Role } from '@/data/types';
import { friendlyError, useApp } from '@/store/app-store';
import { space, useTheme } from '@/theme';

/** Sua conta: foto, nome, papel, celular, e-mail (com código) e contato de confiança. */
export default function Account() {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['bottom']}>
        <T v="h1">Sua conta</T>
        <PhotoSection />
        <NameSection />
        <RoleSection />
        <PhoneSection />
        <EmailSection />
        <EmergencySection />
        <LegalLinks />
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* ---------- Partes ---------- */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card>
      <T v="label" muted accessibilityRole="header">
        {title}
      </T>
      {hint ? (
        <T v="caption" muted>
          {hint}
        </T>
      ) : null}
      {children}
    </Card>
  );
}

function Feedback({ error, ok, testID }: { error: string | null; ok?: string | null; testID: string }) {
  const { c } = useTheme();
  if (error)
    return (
      <T v="caption" color={c.danger} testID={`${testID}-error`} accessibilityRole="alert" accessibilityLiveRegion="polite">
        {error}
      </T>
    );
  if (ok)
    return (
      <T v="caption" color={c.success} testID={`${testID}-ok`} accessibilityLiveRegion="polite">
        {ok}
      </T>
    );
  return null;
}

function LinkButton({ title, onPress, testID, tone }: { title: string; onPress: () => void; testID?: string; tone?: 'danger' }) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T color={tone === 'danger' ? c.danger : c.primaryInk} style={{ fontWeight: '600' }}>
        {title}
      </T>
    </Pressable>
  );
}

/* ---------- Foto ---------- */

function PhotoSection() {
  const { name, avatarUri, setAvatar } = useApp();
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (uri: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await setAvatar(uri);
    } catch (e) {
      if (__DEV__) console.warn('foto:', e);
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    // A galeria do sistema não pede permissão; o recorte quadrado já sai pronto para o avatar.
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    if (!res.canceled && res.assets[0]) await run(res.assets[0].uri);
  };

  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <View>
        <Avatar name={name} uri={avatarUri} size={96} />
        {busy && (
          <View
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 48,
              backgroundColor: 'rgba(0,0,0,0.35)',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ActivityIndicator color={c.onPrimary} />
          </View>
        )}
      </View>
      <Row gap={space.lg}>
        <LinkButton testID="account-photo-pick" title={avatarUri ? 'Trocar foto' : 'Adicionar foto'} onPress={pick} />
        {avatarUri ? <LinkButton testID="account-photo-remove" title="Remover" tone="danger" onPress={() => run(null)} /> : null}
      </Row>
      <T v="caption" muted center>
        Ajuda o motorista e o grupo a te reconhecer no embarque.
      </T>
      <Feedback error={error} testID="account-photo" />
    </View>
  );
}

/* ---------- Nome ---------- */

function NameSection() {
  const { fullName, saveFullName } = useApp();
  const [value, setValue] = useState(fullName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const invalid = fullNameError(value);
  const changed = value.trim().replace(/\s+/g, ' ') !== (fullName ?? '');

  const save = async () => {
    setError(null);
    setOk(null);
    if (invalid) return setError(invalid);
    setBusy(true);
    try {
      await saveFullName(value);
      setOk('Nome salvo.');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Nome" hint={`Só você vê o nome completo. ${invalid ? 'Os outros veem o primeiro nome e a inicial.' : `Os outros veem “${publicName(value)}”`}`}>
      <Field
        testID="account-name"
        label="Nome e sobrenome"
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        maxLength={80}
        value={value}
        onChangeText={(t) => {
          setValue(t);
          setOk(null);
        }}
      />
      {changed && <Button testID="account-name-save" title="Salvar nome" kind="secondary" loading={busy} onPress={save} />}
      <Feedback error={error} ok={ok} testID="account-name" />
    </Section>
  );
}

/* ---------- Celular ---------- */

const ROLES: { role: Role; label: string; desc: string }[] = [
  { role: 'passenger', label: 'Pego carona', desc: 'Busco caronas e reservo vagas.' },
  { role: 'driver', label: 'Dou carona', desc: 'Publico meu trajeto e divido os custos.' },
  { role: 'both', label: 'Os dois', desc: 'Alterno entre passageiro e motorista na tela Início.' },
];

function RoleSection() {
  const { role, setRole, myRide } = useApp();
  const { c } = useTheme();
  const [busy, setBusy] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const choose = async (next: Role) => {
    if (next === role || busy) return;
    setError(null);
    setOk(null);
    // Quem deixa de dirigir com uma carona no ar deixaria passageiros sem aviso.
    if (next === 'passenger' && myRide && myRide.status !== 'paused') {
      setError('Pause sua carona na tela Início antes de deixar de dirigir.');
      return;
    }
    setBusy(next);
    try {
      await setRole(next);
      setOk('Pronto. A tela Início já mostra o novo modo.');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Como você usa o Click">
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        {ROLES.map((o) => {
          const on = role === o.role;
          return (
            <Pressable
              key={o.role}
              testID={`account-role-${o.role}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, busy: busy === o.role }}
              accessibilityLabel={`${o.label}. ${o.desc}`}
              onPress={() => choose(o.role)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                minHeight: 52,
                paddingHorizontal: space.md,
                paddingVertical: space.sm,
                borderRadius: 12,
                borderWidth: on ? 2 : 1,
                borderColor: on ? c.primary : c.border,
                backgroundColor: on ? c.primarySoft : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}>
              <View style={{ flex: 1, gap: 2 }}>
                <T v="body" style={{ fontWeight: '700' }}>
                  {o.label}
                </T>
                <T v="caption" muted>
                  {o.desc}
                </T>
              </View>
              {busy === o.role ? (
                <ActivityIndicator color={c.primary} />
              ) : (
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
              )}
            </Pressable>
          );
        })}
      </View>
      <Feedback error={error} ok={ok} testID="account-role" />
    </Section>
  );
}

function PhoneSection() {
  const { phone } = useApp();
  return (
    <Section title="Celular" hint="É com ele que você entra no Click, por código SMS.">
      <T v="bodyLg" testID="account-phone">
        {formatPhone(phone) || '—'}
      </T>
    </Section>
  );
}

/* ---------- E-mail ---------- */

function EmailSection() {
  const { email, pendingEmail, requestEmail, confirmEmail } = useApp();
  const [editing, setEditing] = useState(!email && !pendingEmail);
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const attempt = async (fn: () => Promise<void>, done?: string) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await fn();
      if (done) setOk(done);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    if (!isEmail(value)) return setError('Digite um e-mail válido.');
    if (value.trim().toLowerCase() === email) return setError('Esse já é o seu e-mail.');
    return attempt(async () => {
      await requestEmail(value);
      setEditing(false);
      setCode('');
    }, 'Código enviado. Confira sua caixa de entrada.');
  };

  const confirm = () =>
    attempt(async () => {
      await confirmEmail(code);
      setCode('');
    }, 'E-mail confirmado.');

  const hint = 'Para recibos e avisos da conta. O login continua pelo celular.';

  if (pendingEmail && !editing) {
    return (
      <Section title="E-mail" hint={hint}>
        <T testID="account-email-pending">
          Enviamos um código de 6 dígitos para <T style={{ fontWeight: '700' }}>{pendingEmail}</T>.
        </T>
        <Field
          testID="account-email-code"
          label="Código do e-mail"
          placeholder="000000"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
        />
        <Button testID="account-email-confirm" title="Confirmar e-mail" disabled={code.length !== 6} loading={busy} onPress={confirm} />
        <Row gap={space.lg}>
          <LinkButton
            testID="account-email-resend"
            title="Reenviar código"
            onPress={() => attempt(() => requestEmail(pendingEmail), 'Enviamos um novo código.')}
          />
          <LinkButton
            testID="account-email-change"
            title="Usar outro e-mail"
            onPress={() => {
              setValue('');
              setEditing(true);
              setError(null);
              setOk(null);
            }}
          />
        </Row>
        <Feedback error={error} ok={ok} testID="account-email" />
      </Section>
    );
  }

  if (email && !editing) {
    return (
      <Section title="E-mail" hint={hint}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <T v="bodyLg" testID="account-email" style={{ flexShrink: 1 }}>
            {email}
          </T>
          <Pill label="Confirmado" tone="success" />
        </Row>
        <LinkButton
          testID="account-email-edit"
          title="Trocar e-mail"
          onPress={() => {
            setValue('');
            setEditing(true);
            setOk(null);
          }}
        />
        <Feedback error={error} ok={ok} testID="account-email" />
      </Section>
    );
  }

  return (
    <Section title="E-mail" hint={hint}>
      <Field
        testID="account-email-input"
        label={email ? 'Novo e-mail' : 'E-mail'}
        placeholder="voce@exemplo.com"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={254}
        value={value}
        onChangeText={(t) => {
          setValue(t);
          setError(null);
        }}
        onSubmitEditing={send}
        returnKeyType="send"
      />
      <Button testID="account-email-send" title="Enviar código" kind="secondary" disabled={!value.trim()} loading={busy} onPress={send} />
      {(email || pendingEmail) && (
        <LinkButton testID="account-email-cancel" title="Cancelar" onPress={() => setEditing(false)} />
      )}
      <Feedback error={error} ok={ok} testID="account-email" />
    </Section>
  );
}

/* ---------- Contato de confiança ---------- */

function EmergencySection() {
  const { emergency, saveEmergency } = useApp();
  const [name, setName] = useState(emergency?.name ?? '');
  const [phone, setPhone] = useState(emergency?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const digits = phoneDigits(phone);
  const changed = name.trim() !== (emergency?.name ?? '') || digits !== (emergency?.phone ?? '');

  const save = async () => {
    setError(null);
    setOk(null);
    const clearing = !name.trim() && !digits;
    if (!clearing) {
      if (name.trim().length < 2) return setError('Digite o nome do contato.');
      if (digits.length !== 11) return setError('Digite o celular com DDD.');
    }
    setBusy(true);
    try {
      await saveEmergency(name, digits);
      setOk(clearing ? 'Contato removido.' : 'Contato salvo.');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title="Contato de confiança"
      hint="Recebe sua viagem ao vivo quando você toca em Compartilhar ou Emergência. Avisamos a pessoa na primeira mensagem.">
      <Field
        testID="account-emergency-name"
        label="Nome"
        placeholder="Quem você quer avisar"
        autoCapitalize="words"
        maxLength={60}
        value={name}
        onChangeText={(t) => {
          setName(t);
          setOk(null);
        }}
      />
      <Field
        testID="account-emergency-phone"
        label="Celular"
        placeholder="(48) 99999-9999"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        value={formatPhone(phone)}
        onChangeText={(t) => {
          setPhone(phoneDigits(t));
          setOk(null);
        }}
      />
      {changed && <Button testID="account-emergency-save" title="Salvar contato" kind="secondary" loading={busy} onPress={save} />}
      <Feedback error={error} ok={ok} testID="account-emergency" />
    </Section>
  );
}

/* ---------- Termos ---------- */

function LegalLinks() {
  return (
    <View>
      <Divider />
      <LinkButton testID="account-terms" title="Termos de Uso" onPress={() => router.push('/legal/terms')} />
      <LinkButton testID="account-privacy" title="Política de Privacidade" onPress={() => router.push('/legal/privacy')} />
    </View>
  );
}
