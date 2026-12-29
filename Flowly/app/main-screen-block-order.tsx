import React, { useCallback, useEffect, useMemo, type ComponentProps } from 'react';
import { Platform, StatusBar } from 'react-native';
import { Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  MAIN_SCREEN_BLOCK_IDS,
  useMainScreenSettingsStore,
} from '@/features/dashboard';
import { MainScreenBlockOrderContent } from '@/features/dashboard/components/MainScreenBlockOrderContent';
import { usePagePalette, useThemeColors } from '@/shared/theme';

type StackScreenOptions = NonNullable<
  ComponentProps<typeof Stack.Screen>['options']
>;

export default function MainScreenBlockOrderRoute() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  const blockOrder = useMainScreenSettingsStore(s => s.settings.blockOrder);
  const hydrate = useMainScreenSettingsStore(s => s.hydrate);
  const setBlockOrder = useMainScreenSettingsStore(s => s.setBlockOrder);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const isDefaultOrder = useMemo(
    () =>
      blockOrder.length === MAIN_SCREEN_BLOCK_IDS.length &&
      MAIN_SCREEN_BLOCK_IDS.every((id, idx) => blockOrder[idx] === id),
    [blockOrder],
  );

  const handleResetOrder = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    setBlockOrder([...MAIN_SCREEN_BLOCK_IDS]);
  }, [setBlockOrder]);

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
          isDefaultOrder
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
                  onPress: handleResetOrder,
                },
              ],
      };
    }

    return base;
  }, [
    accentBlue,
    handleResetOrder,
    isDefaultOrder,
    pagePalette.background,
    pagePalette.isDark,
    pagePalette.textPrimary,
  ]);

  return (
    <>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />
      <MainScreenBlockOrderContent
        isDefaultOrder={isDefaultOrder}
        onResetOrder={handleResetOrder}
      />
    </>
  );
}

