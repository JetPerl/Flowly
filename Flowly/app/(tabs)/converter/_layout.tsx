import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { usePagePalette, useThemeColors } from '@/shared/theme';

export default function ConverterTabLayout() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  return (
    <Stack
      id="converter-stack"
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
          title: '',
          headerTitle: '',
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
            headerBackVisible: false,
          };
        }

        return baseOptions;
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="chart" />
    </Stack>
  );
}

