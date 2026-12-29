import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useThemeColors } from '@/theme/useThemeColors';

export default function ConverterTabLayout() {
  const colors = useThemeColors();

  return (
    <Stack
      id="converter-stack"
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        headerTransparent: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: 'transparent' },
        headerTintColor: colors.textMain,
        headerTitle: '',
        headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
        contentStyle: { backgroundColor: colors.baseSurface },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}

