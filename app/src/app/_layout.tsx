import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DarkTheme, DefaultTheme, router, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { listenNotificationTaps } from '@/lib/notifications';
import { AppProvider } from '@/store/app-store';
import { fonts, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    [fonts.regular]: PlusJakartaSans_400Regular,
    [fonts.medium]: PlusJakartaSans_600SemiBold,
    [fonts.bold]: PlusJakartaSans_700Bold,
  });
  const { c, dark } = useTheme();

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // Toque numa notificação do sistema (ex.: lembrete de embarque) abre a tela dela.
  useEffect(() => listenNotificationTaps((url) => router.push(url as '/today')), []);

  if (!loaded && !error) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.bg, text: c.text, border: c.border },
  };

  return (
    <AppProvider>
      <ThemeProvider value={navTheme}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTitle: '',
            headerStyle: { backgroundColor: c.bg },
            headerTintColor: c.text,
            contentStyle: { backgroundColor: c.bg },
            // Avançar desliza da direita; entrar no app ou trocar de "fase" só esmaece.
            animation: 'slide_from_right',
            animationDuration: 280,
          }}>
          <Stack.Screen name="index" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="about-you" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="role" options={{ animation: 'fade' }} />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="legal/[doc]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="account" />
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="group/[id]" />
          <Stack.Screen name="search" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade_from_bottom' }} />
          <Stack.Screen name="publish" options={{ headerShown: false }} />
          <Stack.Screen
            name="subscribe"
            options={{
              presentation: 'formSheet',
              sheetGrabberVisible: true,
              sheetAllowedDetents: [0.75, 1],
              headerShown: false,
            }}
          />
        </Stack>
      </ThemeProvider>
    </AppProvider>
  );
}
