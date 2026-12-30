import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { OnboardingFlowProvider } from '@/features/onboarding';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';

export const unstable_settings = {
  initialRouteName: 'index',
};

export default function OnboardingStackLayout() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  return (
    <OnboardingFlowProvider>
      <Stack
        screenOptions={({ route }) => {
          const baseOptions = {
            headerShown: true,
            headerTransparent: true,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: 'transparent' },
            headerTintColor: pagePalette.textPrimary,
            headerBackButtonDisplayMode: 'minimal' as const,
            headerUserInterfaceStyle: (colors.isDark ? 'dark' : 'light') as
              | 'dark'
              | 'light',
            headerTitleStyle: {
              color: pagePalette.textPrimary,
              fontFamily: APP_FONT_FAMILY,
              fontSize: 17,
              fontWeight: '600' as const,
            },
            contentStyle: { backgroundColor: pagePalette.background },
          };

          switch (route.name) {
            case 'index':
              return {
                ...baseOptions,
                title: 'Знакомство',
                headerBackVisible: false,
                gestureEnabled: false,
              };
            case 'currency':
              return {
                ...baseOptions,
                title: 'Основная валюта',
                headerTransparent: Platform.OS === 'ios',
                headerStyle: {
                  backgroundColor:
                    Platform.OS === 'ios'
                      ? 'transparent'
                      : pagePalette.background,
                },
                ...(Platform.OS === 'ios'
                  ? { scrollEdgeEffects: { top: 'soft' as const } }
                  : {}),
                headerSearchBarOptions: {
                  placeholder: 'Поиск',
                  ...(Platform.OS === 'ios'
                    ? {
                        placement: 'stacked' as const,
                        hideWhenScrolling: false,
                        tintColor: pagePalette.textPrimary,
                      }
                    : {}),
                  textColor: pagePalette.textPrimary,
                  headerIconColor: pagePalette.textSecondary,
                  hintTextColor: pagePalette.textSecondary,
                },
              };
            case 'account':
              return {
                ...baseOptions,
                title: 'Первый счёт',
              };
            case 'ready':
              return {
                ...baseOptions,
                title: '',
              };
            default:
              return baseOptions;
          }
        }}
      />
    </OnboardingFlowProvider>
  );
}

