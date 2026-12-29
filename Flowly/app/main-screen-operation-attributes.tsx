import React, { useCallback, useEffect, useMemo, type ComponentProps } from 'react';
import { Platform, StatusBar } from 'react-native';
import { Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  DEFAULT_OPERATION_ROW_ATTRIBUTES,
  type OperationRowAttributes,
  useMainScreenSettingsStore,
} from '@/features/dashboard';
import { MainScreenOperationAttributesContent } from '@/features/dashboard/components/MainScreenOperationAttributesContent';
import { usePagePalette, useThemeColors } from '@/shared/theme';

type StackScreenOptions = NonNullable<
  ComponentProps<typeof Stack.Screen>['options']
>;

const ATTRIBUTE_KEYS = Object.keys(
  DEFAULT_OPERATION_ROW_ATTRIBUTES,
) as Array<keyof OperationRowAttributes>;

export default function MainScreenOperationAttributesRoute() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  const operationAttributes = useMainScreenSettingsStore(
    s => s.settings.operationAttributes,
  );
  const hydrate = useMainScreenSettingsStore(s => s.hydrate);
  const resetOperationAttributes = useMainScreenSettingsStore(
    s => s.resetOperationAttributes,
  );

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const isDefaultAttributes = useMemo(
    () =>
      ATTRIBUTE_KEYS.every(
        key => operationAttributes[key] === DEFAULT_OPERATION_ROW_ATTRIBUTES[key],
      ),
    [operationAttributes],
  );

  const handleResetAttributes = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    resetOperationAttributes();
  }, [resetOperationAttributes]);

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
          isDefaultAttributes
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
                  onPress: handleResetAttributes,
                },
              ],
      };
    }

    return base;
  }, [
    accentBlue,
    handleResetAttributes,
    isDefaultAttributes,
    pagePalette.background,
    pagePalette.isDark,
    pagePalette.textPrimary,
  ]);

  return (
    <>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />
      <MainScreenOperationAttributesContent
        isDefaultAttributes={isDefaultAttributes}
        onResetAttributes={handleResetAttributes}
      />
    </>
  );
}

