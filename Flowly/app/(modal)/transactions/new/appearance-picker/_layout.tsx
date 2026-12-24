import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import { router, Stack } from 'expo-router';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function AppearancePickerLayout() {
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
    <Stack
      id="appearance-picker-stack"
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
        contentStyle: { backgroundColor: modalPalette.background },
        ...createModalHeaderButtons({
          tintColor: modalPalette.textPrimary,
          onClose: () => router.back(),
        }),
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen
        name="pack"
        options={{
          presentation: 'formSheet',
          headerShown: false,
          sheetAllowedDetents: 'fitToContents',
          sheetGrabberVisible: true,
          ...(liquidGlassEnabled ? {} : { sheetCornerRadius: 28 }),
          contentStyle: {
            backgroundColor: liquidGlassEnabled
              ? 'transparent'
              : modalPalette.background,
          },
        }}
      />
    </Stack>
  );
}
