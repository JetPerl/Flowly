import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';

export const unstable_settings = {
  initialRouteName: 'index',
};

export default function ReportTabLayout() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  return (
    <Stack
      screenOptions={({ route }) => {
        const baseOptions = {
          headerShown: true,
          headerTransparent: Platform.OS === 'ios',
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor:
              Platform.OS === 'ios' ? 'transparent' : pagePalette.background,
          },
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
          ...(Platform.OS === 'ios'
            ? { scrollEdgeEffects: { top: 'soft' as const } }
            : {}),
        };

        if (route.name === 'index') {
          return {
            ...baseOptions,
            headerShown: Platform.OS === 'ios',
            headerTransparent: true,
            title: '',
            headerTitle: '',
            headerBackVisible: false,
          };
        }

        if (route.name === 'detail') {
          return {
            ...baseOptions,
            title: '',
          };
        }

        if (route.name === 'period') {
          return {
            ...baseOptions,
            headerShown: Platform.OS === 'ios',
            headerTransparent: true,
            title: '',
            headerTitle: '',
          };
        }

        return baseOptions;
      }}
    />
  );
}
