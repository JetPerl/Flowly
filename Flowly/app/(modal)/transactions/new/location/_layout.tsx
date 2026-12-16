import React from 'react';
import { router, Stack } from 'expo-router';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function LocationLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="location-stack"
      screenOptions={{
        presentation: 'modal',
        headerLargeTitle: false,
        headerShown: true,
        headerTransparent: false,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: modalPalette.background },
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
    />
  );
}
