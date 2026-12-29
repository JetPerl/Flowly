import React, { useCallback, useEffect, useMemo, type ComponentProps } from 'react';
import { Platform, StatusBar } from 'react-native';
import { Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  areMainScreenSettingsDefault,
  useMainScreenSettingsStore,
} from '@/features/dashboard';
import { MainScreenSettingsContent } from '@/features/dashboard/components/MainScreenSettingsContent';
import { usePagePalette, useThemeColors } from '@/shared/theme';

type StackScreenOptions = NonNullable<
  ComponentProps<typeof Stack.Screen>['options']
>;

export default function MainScreenSettingsRoute() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  const settings = useMainScreenSettingsStore(s => s.settings);
  const hydrate = useMainScreenSettingsStore(s => s.hydrate);
  const resetSettings = useMainScreenSettingsStore(s => s.resetSettings);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const isDefault = useMemo(
    () => areMainScreenSettingsDefault(settings),
    [settings],
  );

  const handleReset = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    resetSettings();
  }, [resetSettings]);

  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';

  const headerOptions = useMemo<StackScreenOptions>(() => {
    const base: StackScreenOptions = {
      animation: 'slide_from_right',
      headerShown: Platform.OS === 'ios',
      headerTransparent: true,
      headerShadowVisible: false,
      headerStyle: { backgroundColor: 'transparent' },
      headerTintColor: pagePalette.textPrimary,
      headerTitle: '',
      headerBackButtonDisplayMode: 'minimal',
      headerUserInterfaceStyle: pagePalette.isDark ? 'dark' : 'light',
      contentStyle: { backgroundColor: pagePalette.background },
    };

    if (Platform.OS === 'ios') {
      return {
        ...base,
        unstable_headerRightItems: () =>
          isDefault
            ? []
            : [
                {
                  type: 'button',
                  label: 'Сбросить',
                  icon: {
                    type: 'sfSymbol',
                    name: 'arrow.counterclockwise',
                  },
                  tintColor: accentBlue,
                  onPress: handleReset,
                },
              ],
      };
    }

    return base;
  }, [
    accentBlue,
    handleReset,
    isDefault,
    pagePalette.background,
    pagePalette.isDark,
    pagePalette.textPrimary,
  ]);

  return (
    <>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />
      <MainScreenSettingsContent isDefault={isDefault} onReset={handleReset} />
    </>
  );
}
