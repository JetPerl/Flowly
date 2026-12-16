import React from 'react';
import { Stack } from 'expo-router';
import { TransactionDraftProvider } from '../../../../src/context/_TransactionDraftContext';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';

export default function NewTransactionLayout() {
  const modalPalette = useModalPalette();

  return (
    <TransactionDraftProvider>
      <Stack
        id="new-transaction-stack"
        screenOptions={{
          presentation: 'modal',
          headerLargeTitle: false,
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          headerStyle: { backgroundColor: 'transparent' },
          contentStyle: { backgroundColor: modalPalette.background },
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: 'Новая операция',
          }}
        />
        <Stack.Screen name="category" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="account" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="account-new" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="tags" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="location" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="category-new" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="tag-new" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="appearance-picker" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="currency-picker" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="parent-category-picker" options={{ presentation: 'modal', headerShown: false }} />
      </Stack>
    </TransactionDraftProvider>
  );
}
