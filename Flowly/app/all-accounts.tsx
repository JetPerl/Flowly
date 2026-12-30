import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import AllAccountsScreen from '../src/AllAccountsScreen';
import { useThemeColors } from '../src/theme/useThemeColors';

export default function AllAccountsRoute() {
  const colors = useThemeColors();

  return (
    <>
      <Stack.Screen
        options={{
          headerTransparent: true,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: colors.textMain,
          headerTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
          ...(Platform.OS === 'ios'
            ? {
                scrollEdgeEffects: {
                  top: 'hidden' as const,
                  bottom: 'hidden' as const,
                  left: 'hidden' as const,
                  right: 'hidden' as const,
                },
              }
            : {}),
        }}
      />
      <AllAccountsScreen />
    </>
  );
}
