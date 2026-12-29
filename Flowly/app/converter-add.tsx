import React, { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { useAuth } from '@/auth/AuthContext';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useAddConverterCurrencyMutation } from '@/entities/currency/queries';
import { useConverterStore } from '@/features/converter';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
} from '@/shared/theme';

export default function ConverterAddSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const modalPalette = useModalPalette();
  const { isAuthenticated } = useAuth();
  const { mainCurrency } = useMainCurrency();
  const addConverterCurrencyMutation = useAddConverterCurrencyMutation();

  const currencies = useConverterStore(s => s.currencies);
  const addCurrency = useConverterStore(s => s.addCurrency);
  const registerCurrencyPicker = usePickerSessionStore(
    s => s.registerCurrencyPicker,
  );

  const selectedCurrency =
    currencies[0] || (mainCurrency ? mainCurrency.toUpperCase() : 'BYN');

  const handleOpenCurrencyPicker = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    const sessionId = registerCurrencyPicker(pickedCode => {
      addCurrency(pickedCode);
      if (isAuthenticated) {
        addConverterCurrencyMutation.mutate(pickedCode, {
          onError: err => {
            console.warn(
              'Не удалось добавить валюту конвертера на сервере',
              err,
            );
          },
        });
      }
    });
    router.push({
      pathname: '/currency-picker',
      params: {
        sessionId,
        selected: selectedCurrency,
        returnTo: '/converter',
      },
    });
  }, [
    addConverterCurrencyMutation,
    addCurrency,
    isAuthenticated,
    registerCurrencyPicker,
    router,
    selectedCurrency,
  ]);

  const titleColor = modalPalette.isDark ? '#FFFFFF' : modalPalette.textPrimary;
  const rowBg = modalPalette.isDark ? 'rgba(255, 255, 255, 0.10)' : '#FFFFFF';
  const badgeBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(0, 0, 0, 0.06)';

  return (
    <View
      style={[
        styles.sheet,
        {
          paddingBottom:
            Platform.OS === 'ios'
              ? insets.bottom > 0
                ? 10
                : 16
              : Math.max(insets.bottom + 10, 16),
        },
      ]}
    >
      <Text style={[styles.title, { color: titleColor }]}>
        Добавить конвертер валют
      </Text>

      <Pressable
        onPress={handleOpenCurrencyPicker}
        accessibilityRole="button"
        accessibilityLabel="Валюты"
        style={({ pressed }) => [
          styles.optionRow,
          { backgroundColor: rowBg },
          pressed && styles.optionRowPressed,
        ]}
      >
        <View style={[styles.iconBadge, { backgroundColor: badgeBg }]}>
          <FontAwesome6 name="coins" size={18} color={titleColor} />
        </View>
        <Text style={[styles.optionLabel, { color: titleColor }]}>Валюты</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingTop: 32,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.45,
    textAlign: 'center',
    marginBottom: 20,
  },
  optionRow: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionRowPressed: {
    opacity: 0.78,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
});

