import React from 'react';
import { Stack } from 'expo-router';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';

export default function ModalLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="modal-stack"
      screenOptions={{
        headerShown: false,
        presentation: 'modal',
        headerTintColor: modalPalette.textPrimary,
        headerTitleStyle: {
          ...MODAL_TYPOGRAPHY.headerTitle,
          color: modalPalette.textPrimary,
        },
        headerStyle: { backgroundColor: 'transparent' },
        contentStyle: { backgroundColor: modalPalette.background },
      }}
    >
      <Stack.Screen name="transactions/new" />
      <Stack.Screen name="security-code" />
      <Stack.Screen name="operations-filter" />
      <Stack.Screen name="citizenship" />
      <Stack.Screen name="currency-picker" />
    </Stack>
  );
}