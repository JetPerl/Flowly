import React, { useEffect, useMemo } from 'react';
import { Platform } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ReduceMotion, ReducedMotionConfig } from 'react-native-reanimated';
import { initSentry, wrapRootWithSentry } from '@/core/monitoring';
import { QueryProvider } from '@/core/query';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { MainCurrencyProvider } from '@/currency/CurrencyContext';
import { AvatarProvider } from '@/avatar/AvatarContext';
import { needsOnboarding } from '@/features/onboarding';
import { SecurityCodeProvider } from '@/security/SecurityCodeProvider';
import {
  APP_FONT_FAMILY,
  ThemePreferenceProvider,
  useModalPalette,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  AppErrorBoundary,
  AppLaunchSplash,
  ErrorState,
  ScreenContainer,
  ToastProvider,
} from '@/shared/ui';

initSentry();

function RootNavigator() {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const pagePalette = usePagePalette();
  const router = useRouter();
  const segments = useSegments();
  const {
    isAuthenticated,
    initializing,
    bootstrapError,
    retryBootstrap,
    user,
  } = useAuth();
  const requiresOnboarding = isAuthenticated && needsOnboarding(user);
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
    const inOnboarding = segments[0] === 'onboarding';
    const inModalGroup = segments[0] === '(modal)';
    const isPublicRoute =
      segments[0] === 'privacy-policy' || segments[0] === 'terms-of-service';
    if (!isAuthenticated && !inAuthGroup && !isPublicRoute) {
      router.replace('/(auth)/welcome');
    } else if (
      isAuthenticated &&
      requiresOnboarding &&
      !inOnboarding &&
      !inModalGroup &&
      !isPublicRoute
    ) {
      router.replace('/onboarding');
    } else if (isAuthenticated && !requiresOnboarding && (inAuthGroup || inOnboarding)) {
      router.replace('/(tabs)');
    }
  }, [
    bootstrapError,
    initializing,
    isAuthenticated,
    requiresOnboarding,
    router,
    segments,
  ]);

  if (initializing) {
    return <AppLaunchSplash />;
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

  const rootSegment: string | undefined = segments[0];
  const inAuthGroup = rootSegment === '(auth)';
  const inOnboarding = rootSegment === 'onboarding';
  const inModalGroup = rootSegment === '(modal)';
  const isPublicRoute =
    rootSegment === 'privacy-policy' || rootSegment === 'terms-of-service';
  const routeMismatch =
    !rootSegment ||
    (!isPublicRoute &&
      ((!isAuthenticated && !inAuthGroup) ||
        (isAuthenticated && requiresOnboarding && !inOnboarding && !inModalGroup) ||
        (isAuthenticated && !requiresOnboarding && (inAuthGroup || inOnboarding))));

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
        <Stack.Protected guard={!isAuthenticated} redirectTo="/(tabs)">
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated} redirectTo="/(auth)/welcome">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="onboarding"
            options={{
              headerShown: false,
              gestureEnabled: false,
              animation: 'fade',
            }}
          />
          <Stack.Screen
            name="(modal)"
            options={{
              presentation: 'modal',
              headerShown: false,
              contentStyle: { backgroundColor: modalPalette.background },
            }}
          />
          <Stack.Screen
            name="accounts"
            options={{
              animation: 'slide_from_right',
              headerShown: Platform.OS === 'ios',
            }}
          />
          <Stack.Screen
            name="profile"
            options={{
              headerShown: false,
              animation: 'slide_from_left',
              gestureEnabled: false,
            }}
          />
          <Stack.Screen name="all-accounts" />
          <Stack.Screen
            name="report-detail"
            options={{
              headerShown: true,
              headerTransparent: Platform.OS === 'ios',
              headerShadowVisible: false,
              headerStyle: {
                backgroundColor:
                  Platform.OS === 'ios' ? 'transparent' : pagePalette.background,
              },
              headerTintColor: pagePalette.textPrimary,
              headerBackButtonDisplayMode: 'minimal',
              headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
              title: '',
              contentStyle: { backgroundColor: pagePalette.background },
              ...(Platform.OS === 'ios'
                ? { scrollEdgeEffects: { top: 'soft' as const } }
                : {}),
            }}
          />
          <Stack.Screen
            name="report-period"
            options={{
              headerShown: Platform.OS === 'ios',
              headerTransparent: true,
              headerShadowVisible: false,
              headerTintColor: pagePalette.textPrimary,
              headerBackButtonDisplayMode: 'minimal',
              headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
              title: '',
              headerTitle: '',
              contentStyle: { backgroundColor: pagePalette.background },
              ...(Platform.OS === 'ios'
                ? { scrollEdgeEffects: { top: 'soft' as const } }
                : {}),
            }}
          />
          <Stack.Screen
            name="statement-import"
            options={{
              animation: 'slide_from_right',
              headerShown: Platform.OS === 'ios',
            }}
          />
          <Stack.Screen
            name="main-screen-settings"
            options={{
              animation: 'slide_from_right',
              headerShown: Platform.OS === 'ios',
            }}
          />
          <Stack.Screen
            name="main-screen-block-order"
            options={{
              animation: 'slide_from_right',
              headerShown: Platform.OS === 'ios',
            }}
          />
          <Stack.Screen
            name="main-screen-operation-attributes"
            options={{
              animation: 'slide_from_right',
              headerShown: Platform.OS === 'ios',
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
        </Stack.Protected>

        <Stack.Screen
          name="privacy-policy"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTitle: '',
          }}
        />
        <Stack.Screen
          name="terms-of-service"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTitle: '',
          }}
        />
      </Stack>
      {routeMismatch ? <AppLaunchSplash overlay /> : null}
    </ThemeProvider>
  );
}

function RootLayoutContent() {
  const colors = useThemeColors();

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: colors.baseSurface }}
    >
      <ReducedMotionConfig mode={ReduceMotion.System} />
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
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

function RootLayout() {
  return (
    <AppErrorBoundary>
      <ThemePreferenceProvider>
        <RootLayoutContent />
      </ThemePreferenceProvider>
    </AppErrorBoundary>
  );
}

export default wrapRootWithSentry(RootLayout);
