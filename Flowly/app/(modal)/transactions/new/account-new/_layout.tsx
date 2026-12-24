import React from 'react';
import { router, Stack } from 'expo-router';
import { useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function AccountNewLayout() {
  const modalPalette = useModalPalette();

  return (
    <Stack
      id="account-new-stack"
      screenOptions={{
        presentation: 'modal',
        title: '',
        headerLargeTitle: false,
        headerShown: true,
        headerTransparent: true,
        headerShadowVisible: false,
        headerTintColor: '#FFFFFF',
        contentStyle: { backgroundColor: modalPalette.background },
        ...createModalHeaderButtons({
          tintColor: '#FFFFFF',
          onClose: () => router.back(),
        }),
      }}
    />
  );
}
