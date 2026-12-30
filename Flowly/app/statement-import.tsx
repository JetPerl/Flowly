import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { usePagePalette } from '@/shared/theme';
import StatementImportScreen from '../src/features/statement-import/StatementImportScreen';

export default function StatementImportRoute() {
  const pagePalette = usePagePalette();

  return (
    <>
      <Stack.Screen
        options={{
          animation: 'slide_from_right',
          headerShown: Platform.OS === 'ios',
          headerTransparent: true,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: pagePalette.textPrimary,
          headerTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          headerUserInterfaceStyle: pagePalette.isDark ? 'dark' : 'light',
          contentStyle: { backgroundColor: pagePalette.background },
        }}
      />
      <StatementImportScreen />
    </>
  );
}
