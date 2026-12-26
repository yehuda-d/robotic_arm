import {
  Heebo_400Regular,
  Heebo_600SemiBold,
  Heebo_700Bold,
  Heebo_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/heebo';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nManager } from 'react-native';

import { useConnection } from '@/lib/connection';
import { getServerUrl } from '@/lib/settings';
import { colors } from '@/theme/tokens';

// Hebrew UI: force RTL. The expo-localization plugin does this for builds; Expo Go needs it at runtime.
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Heebo_400Regular,
    Heebo_600SemiBold,
    Heebo_700Bold,
    Heebo_800ExtraBold,
  });
  const ready = fontsLoaded || fontError != null;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Reconnect to the saved server on startup.
  useEffect(() => {
    getServerUrl()
      .then((url) => {
        if (url) useConnection.getState().connect(url);
      })
      .catch(() => {
        // No saved address: the Home screen asks for one.
      });
  }, []);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="editor" options={{ presentation: 'modal' }} />
        <Stack.Screen name="task-editor" options={{ presentation: 'modal' }} />
        <Stack.Screen name="activity" />
      </Stack>
    </>
  );
}
