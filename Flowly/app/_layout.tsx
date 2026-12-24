import React, { useEffect, useMemo } from 'react';
import { Platform, View } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryProvider } from '@/core/query';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { MainCurrencyProvider } from '@/currency/CurrencyContext';
import { AvatarProvider } from '@/avatar/AvatarContext';
import { SecurityCodeProvider } from '@/security/SecurityCodeProvider';
import {
  APP_FONT_FAMILY,
  ThemePreferenceProvider,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  ErrorState,
  FlowlyLogo,
  LoadingState,
  ScreenContainer,
  ToastProvider,
} from '@/shared/ui';

function RootNavigator() {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const router = useRouter();
  const segments = useSegments();
  const { isAuthenticated, initializing, bootstrapError, retryBootstrap } = useAuth();
  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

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
    if (initializing || bootstrapError) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/welcome');
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [bootstrapError, initializing, isAuthenticated, router, segments]);

  if (initializing) {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <FlowlyLogo
            variant="badge"
            tone={colors.isDark ? 'white' : 'black'}
            size={64}
          />
          <LoadingState style={{ flex: 0 }} />
        </View>
      </ScreenContainer>
    );
  }

  if (bootstrapError) {
    return (
      <ScreenContainer>
        <ErrorState
          title="Нет связи с сервером"
          message={bootstrapError}
          retryLabel="Повторить"
          onRetry={() => {
            void retryBootstrap();
          }}
        />
      </ScreenContainer>
    );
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
          headerTitleStyle: {
            color: colors.textMain,
            fontFamily: APP_FONT_FAMILY,
            fontSize: 17,
            fontWeight: '600',
          },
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
            contentStyle: { backgroundColor: modalPalette.background },
          }}
        />
        <Stack.Screen
          name="converter-add"
          options={{
            presentation: 'formSheet',
            headerShown: false,
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            ...(liquidGlassEnabled ? {} : { sheetCornerRadius: 28 }),
            contentStyle: {
              backgroundColor: liquidGlassEnabled
                ? 'transparent'
                : modalPalette.background,
            },
          }}
        />
      </Stack>
    </ThemeProvider>
  );
}

function RootLayoutContent() {
  const colors = useThemeColors();

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: colors.baseSurface }}
    >
      <SafeAreaProvider>
        <ToastProvider>
          <QueryProvider>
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
          </QueryProvider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <ThemePreferenceProvider>
      <RootLayoutContent />
    </ThemePreferenceProvider>
  );
}
