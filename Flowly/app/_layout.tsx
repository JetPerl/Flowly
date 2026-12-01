import React, { useEffect, useMemo } from 'react';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { MainCurrencyProvider } from '../src/currency/CurrencyContext';
import { AvatarProvider } from '../src/avatar/AvatarContext';
import { SecurityCodeProvider } from '../src/security/SecurityCodeProvider';
import { useThemeColors } from '../src/theme/useThemeColors';

function RootNavigator() {
  const colors = useThemeColors();
  const router = useRouter();
  const segments = useSegments();
  const { isAuthenticated, initializing } = useAuth();

  const navTheme = useMemo(() => {
    const base = colors.isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: colors.isDark,
      colors: {
        ...base.colors,
        primary: colors.income || base.colors.primary,
        background: colors.baseSurface,
        card: colors.cardSurface,
        text: colors.textMain,
        border: colors.border,
      },
    };
  }, [colors]);

  useEffect(() => {
    if (initializing) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/welcome');
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [initializing, isAuthenticated, router, segments]);

  if (initializing) {
    return null;
  }

  return (
    <ThemeProvider value={navTheme}>
      <Stack
        id="root-stack"
        screenOptions={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: '',
          headerTintColor: colors.textMain,
          headerTitleStyle: { color: colors.textMain },
          headerStyle: { backgroundColor: 'transparent' },
          headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
          contentStyle: { backgroundColor: colors.baseSurface },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="(modal)"
          options={{
            presentation: 'modal',
            headerShown: false,
            contentStyle: { backgroundColor: colors.baseSurface },
          }}
        />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const colors = useThemeColors();

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: colors.baseSurface }}
    >
      <SafeAreaProvider>
        <AuthProvider>
          <AvatarProvider>
            <MainCurrencyProvider>
              <SecurityCodeProvider>
                <BottomSheetModalProvider>
                  <RootNavigator />
                </BottomSheetModalProvider>
              </SecurityCodeProvider>
            </MainCurrencyProvider>
          </AvatarProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
