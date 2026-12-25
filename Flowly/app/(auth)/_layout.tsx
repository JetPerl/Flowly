import React from 'react';
import { Stack } from 'expo-router';
import { usePagePalette } from '@/shared/theme';

export const unstable_settings = {
  anchor: 'welcome',
};

export default function AuthLayout() {
  const pagePalette = usePagePalette();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: pagePalette.background },
      }}
    >
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
    </Stack>
  );
}
