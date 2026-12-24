import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { TransactionDraftProvider } from '../../../../src/context/_TransactionDraftContext';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';

export default function NewTransactionLayout() {
  const modalPalette = useModalPalette();
  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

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
        <Stack.Screen
          name="color-picker"
          options={{
            presentation: 'formSheet',
            headerShown: false,
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            ...(liquidGlassEnabled ? {} : { sheetCornerRadius: 28 }),
            contentStyle: {
              backgroundColor: liquidGlassEnabled ? 'transparent' : modalPalette.background,
            },
          }}
        />
        <Stack.Screen name="currency-picker" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="balance-input" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="parent-category-picker" options={{ presentation: 'modal', headerShown: false }} />
      </Stack>
    </TransactionDraftProvider>
  );
}
