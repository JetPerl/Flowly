import React from 'react';
import { router, Stack } from 'expo-router';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function CategoryNewLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="category-new-stack"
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
    />
  );
}

