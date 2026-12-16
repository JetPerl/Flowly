import React from 'react';
import { router, Stack } from 'expo-router';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function CategoryLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="category-stack"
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
        headerSearchBarOptions: {
          placeholder: 'Поиск',
          placement: 'stacked',
          hideWhenScrolling: false,
          textColor: modalPalette.textPrimary,
          headerIconColor: modalPalette.textSecondary,
          hintTextColor: modalPalette.textSecondary,
        },
        ...createModalHeaderButtons({
          tintColor: modalPalette.textPrimary,
          onClose: () => router.back(),
          onAdd: () => router.push('/transactions/new/category-new'),
        }),
      }}
    />
  );
}
