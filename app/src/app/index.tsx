import { Redirect } from 'expo-router';

import { useApp } from '@/store/app-store';

export default function Index() {
  const { ready, verified, role } = useApp();
  if (!ready) return null; // sessão ainda carregando (splash)
  if (!verified) return <Redirect href="/welcome" />;
  if (!role) return <Redirect href="/role" />;
  return <Redirect href="/home" />;
}
