import React from 'react';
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
        }}
      />
      <AllAccountsScreen />
    </>
  );
}
