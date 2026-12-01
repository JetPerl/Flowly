import React from 'react';
import { Stack } from 'expo-router';
import { useThemeColors } from '../../src/theme/useThemeColors';

export const unstable_settings = {
  anchor: 'welcome',
};

export default function AuthLayout() {
  const colors = useThemeColors();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.baseSurface },
      }}
    >
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
    </Stack>
  );
}
