import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { APP_FONT_FAMILY, usePagePalette } from '@/shared/theme';
import StatementImportScreen from '../src/features/statement-import/StatementImportScreen';

export default function StatementImportRoute() {
  const pagePalette = usePagePalette();

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Импорт выписки',
          headerTransparent: Platform.OS === 'ios',
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor:
              Platform.OS === 'ios' ? 'transparent' : pagePalette.background,
          },
          headerTintColor: pagePalette.textPrimary,
          headerBackButtonDisplayMode: 'minimal',
          headerUserInterfaceStyle: pagePalette.isDark ? 'dark' : 'light',
          headerTitleStyle: {
            color: pagePalette.textPrimary,
            fontFamily: APP_FONT_FAMILY,
            fontSize: 17,
            fontWeight: '600',
          },
          contentStyle: { backgroundColor: pagePalette.background },
          ...(Platform.OS === 'ios'
            ? { scrollEdgeEffects: { top: 'soft' as const } }
            : {}),
        }}
      />
      <StatementImportScreen />
    </>
  );
}

