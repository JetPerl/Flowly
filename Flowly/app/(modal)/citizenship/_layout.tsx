import React from 'react';
import { router, Stack } from 'expo-router';
import { APP_FONT_FAMILY, MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function CitizenshipModalLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="citizenship-stack"
      screenOptions={{
        presentation: 'modal',
        headerShown: true,
        headerShadowVisible: false,
        headerLargeTitleEnabled: true,
        headerLargeTitleShadowVisible: false,
        headerTintColor: modalPalette.textPrimary,
        headerTitleStyle: {
          ...MODAL_TYPOGRAPHY.headerTitle,
          color: modalPalette.textPrimary,
        },
        headerLargeTitleStyle: {
          fontFamily: APP_FONT_FAMILY,
          fontWeight: '700',
          color: modalPalette.textPrimary,
        },
        headerSearchBarOptions: {
          placeholder: 'Поиск',
          placement: 'stacked',
          hideWhenScrolling: false,
          textColor: modalPalette.textPrimary,
          headerIconColor: modalPalette.textSecondary,
          hintTextColor: modalPalette.textSecondary,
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
