import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useThemeColors } from '@/theme/useThemeColors';

export default function HomeTabLayout() {
  const colors = useThemeColors();
  const controlFg = colors.isDark ? '#FFFFFF' : '#000000';

  return (
    <Stack
      id="home-stack"
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        headerTransparent: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: 'transparent' },
        headerTintColor: controlFg,
        headerTitle: '',
        headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
        ...(Platform.OS === 'ios'
          ? {
              scrollEdgeEffects: { top: 'soft' },
              headerSearchBarOptions: {
                placeholder: 'Поиск',
                placement: 'integratedButton',
                allowToolbarIntegration: false,
                hideWhenScrolling: false,
                hideNavigationBar: false,
                obscureBackground: false,
                textColor: controlFg,
                tintColor: controlFg,
              },
            }
          : {}),
        contentStyle: { backgroundColor: colors.baseSurface },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}

