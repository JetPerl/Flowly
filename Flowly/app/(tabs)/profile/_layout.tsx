import React from 'react';
import { Stack } from 'expo-router';
import { APP_FONT_FAMILY, usePagePalette } from '@/shared/theme';

export default function ProfileTabLayout() {
  const pagePalette = usePagePalette();

  return (
    <Stack
      id="profile-stack"
      screenOptions={{
        headerTransparent: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: 'transparent' },
        headerTintColor: pagePalette.textPrimary,
        headerBackButtonDisplayMode: 'minimal',
        headerTitleStyle: {
          color: pagePalette.textPrimary,
          fontFamily: APP_FONT_FAMILY,
          fontSize: 17,
          fontWeight: '600',
        },
        contentStyle: { backgroundColor: pagePalette.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: '',
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="edit-profile"
        options={{
          title: 'Личная информация',
        }}
      />
      <Stack.Screen
        name="currency-list"
        options={{
          title: 'Основная валюта',
        }}
      />
      <Stack.Screen
        name="security"
        options={{
          title: 'Безопасность',
        }}
      />
      <Stack.Screen
        name="statement-import"
        options={{
          title: 'Импорт выписки',
        }}
      />
      <Stack.Screen
        name="theme"
        options={{
          title: 'Тема',
        }}
      />
    </Stack>
  );
}