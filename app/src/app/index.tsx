import { Redirect } from 'expo-router';

import { useApp } from '@/store/app-store';

export default function Index() {
  const { verified, role, routine } = useApp();
  if (!verified) return <Redirect href="/welcome" />;
  if (!role) return <Redirect href="/role" />;
  if (!routine.origin) return <Redirect href="/routine" />;
  return <Redirect href="/today" />;
}
