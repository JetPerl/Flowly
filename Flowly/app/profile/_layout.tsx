import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';

export default function ProfileStackLayout() {
  const colors = useThemeColors();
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
        headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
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
          headerShown: true,
          headerBackVisible: false,
          ...(Platform.OS === 'ios'
            ? { scrollEdgeEffects: { top: 'hidden' as const } }
            : {}),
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
          headerTransparent: Platform.OS === 'ios',
          headerStyle: {
            backgroundColor:
              Platform.OS === 'ios' ? 'transparent' : pagePalette.background,
          },
          ...(Platform.OS === 'ios'
            ? { scrollEdgeEffects: { top: 'soft' as const } }
            : {}),
          headerSearchBarOptions: {
            placeholder: 'Поиск',
            ...(Platform.OS === 'ios'
              ? {
                  placement: 'stacked' as const,
                  hideWhenScrolling: false,
                  tintColor: pagePalette.textPrimary,
                }
              : {}),
            textColor: pagePalette.textPrimary,
            headerIconColor: pagePalette.textSecondary,
            hintTextColor: pagePalette.textSecondary,
          },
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
          headerTransparent: Platform.OS === 'ios',
          headerStyle: {
            backgroundColor:
              Platform.OS === 'ios' ? 'transparent' : pagePalette.background,
          },
          ...(Platform.OS === 'ios'
            ? { scrollEdgeEffects: { top: 'soft' as const } }
            : {}),
        }}
      />
      <Stack.Screen
        name="appearance"
        options={{
          title: '',
          headerShown: Platform.OS === 'ios',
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

