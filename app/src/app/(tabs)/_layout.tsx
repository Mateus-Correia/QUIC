import { Redirect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { useApp } from '@/store/app-store';
import { useTheme } from '@/theme';

export default function TabsLayout() {
  const { c } = useTheme();
  const { ready, verified, onboarded, role } = useApp();
  // Link direto ou recarga numa aba: espera a sessão e manda para o passo certo,
  // em vez de mostrar a tela errada (passageiro piscando) ou abas sem login.
  if (!ready) return null;
  if (!verified) return <Redirect href="/welcome" />;
  if (!onboarded) return <Redirect href="/about-you" />;
  if (!role) return <Redirect href="/role" />;
  return (
    <NativeTabs
      backgroundColor={c.surface}
      indicatorColor={c.primarySoft}
      tintColor={c.primaryInk}
      labelStyle={{ selected: { color: c.primaryInk } }}>
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Label>Início</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Label>Hoje</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'car', selected: 'car.fill' }} md="directions_car" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groups">
        <NativeTabs.Trigger.Label>Grupos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Perfil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
