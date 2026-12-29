import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import AccountsScreen from '../src/AccountsScreen';
import { useThemeColors } from '../src/theme/useThemeColors';

export default function AccountsRoute() {
  const colors = useThemeColors();

  return (
    <>
      <Stack.Screen
        options={{
          animation: 'slide_from_right',
          headerShown: Platform.OS === 'ios',
          headerTransparent: true,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: colors.textMain,
          headerTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
        }}
      />
      <AccountsScreen />
    </>
  );
}

