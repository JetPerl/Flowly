import React from 'react';
import { Stack } from 'expo-router';
import ConverterScreen from '../src/ConverterScreen';
import { useThemeColors } from '../src/theme/useThemeColors';

export default function ConverterRoute() {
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
      <ConverterScreen />
    </>
  );
}

