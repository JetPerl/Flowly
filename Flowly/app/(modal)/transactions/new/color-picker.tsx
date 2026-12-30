import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DEFAULT_CATEGORY_COLOR,
  ENTITY_COLORS,
  type AppearanceEntity,
} from '@/components/crud/entityConstants';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
} from '@/shared/theme';

const SUBTITLE_BY_ENTITY: Record<AppearanceEntity, string> = {
  account:
    'Выберите цвет оформления — он поможет быстро отличать счёт среди остальных.',
  category:
    'Выберите цвет оформления — он поможет быстро отличать категорию среди остальных.',
  tag: 'Выберите цвет оформления — он поможет быстро отличать метку среди остальных.',
};

export default function ColorPickerSheet() {
  const insets = useSafeAreaInsets();
  const modalPalette = useModalPalette();
  const params = useLocalSearchParams<{
    sessionId?: string;
    selectedColor?: string;
    entity?: string;
  }>();

  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const entity: AppearanceEntity =
    params.entity === 'account' ||
    params.entity === 'category' ||
    params.entity === 'tag'
      ? params.entity
      : 'account';
  const supportsDefaultColor = entity === 'category' || entity === 'tag';
  const rawSelectedColor =
    typeof params.selectedColor === 'string'
      ? params.selectedColor.trim().toUpperCase()
      : '';
  const initialColor = rawSelectedColor
    ? rawSelectedColor
    : supportsDefaultColor
      ? DEFAULT_CATEGORY_COLOR
      : ENTITY_COLORS[0].toUpperCase();

  const [activeColor, setActiveColor] = useState(initialColor);

  const resolveAppearancePicker = usePickerSessionStore(
    s => s.resolveAppearancePicker,
  );
  const cancelAppearancePicker = usePickerSessionStore(
    s => s.cancelAppearancePicker,
  );

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelAppearancePicker(sessionId);
    };
  }, [cancelAppearancePicker, sessionId]);

  const handlePickColor = useCallback(
    (hex: string) => {
      Haptics.selectionAsync().catch(() => {});
      setActiveColor(hex.toUpperCase());
      if (sessionId) {
        resolveAppearancePicker(sessionId, { color: hex }, true);
      }
    },
    [resolveAppearancePicker, sessionId],
  );

  const cardBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(0, 0, 0, 0.04)';
  const titleColor = modalPalette.isDark ? '#FFFFFF' : modalPalette.textPrimary;
  const subtitleColor = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.84)'
    : 'rgba(17, 24, 39, 0.72)';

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
      <Ionicons
        name="color-palette"
        size={36}
        color={titleColor}
        style={styles.heroIcon}
      />
      <Text style={[styles.title, { color: titleColor }]}>
        Выбор цвета
      </Text>
      <Text style={[styles.subtitle, { color: subtitleColor }]}>
        {SUBTITLE_BY_ENTITY[entity]}
      </Text>

      <View style={[styles.paletteCard, { backgroundColor: cardBg }]}>
        <View style={styles.colorGrid}>
          {supportsDefaultColor ? (
            <TouchableOpacity
              key="default-category-color"
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Стандартный цвет"
              accessibilityState={{ selected: activeColor === DEFAULT_CATEGORY_COLOR }}
              onPress={() => handlePickColor(DEFAULT_CATEGORY_COLOR)}
              style={styles.colorSlot}
            >
              <View
                style={[
                  styles.colorHalo,
                  activeColor === DEFAULT_CATEGORY_COLOR && {
                    borderWidth: 2,
                    borderColor: modalPalette.isDark
                      ? 'rgba(255, 255, 255, 0.85)'
                      : '#212121',
                  },
                ]}
              >
                <View
                  style={[
                    styles.colorDot,
                    styles.defaultColorDot,
                    {
                      borderColor: modalPalette.isDark
                        ? 'rgba(255, 255, 255, 0.28)'
                        : 'rgba(15, 23, 42, 0.18)',
                    },
                  ]}
                >
                  <View style={styles.defaultColorSplitWrap}>
                    <View style={[styles.defaultColorHalf, styles.defaultColorLight]} />
                    <View style={[styles.defaultColorHalf, styles.defaultColorDark]} />
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ) : null}
          {ENTITY_COLORS.map(hex => {
            const normalizedHex = hex.toUpperCase();
            const isSelected = normalizedHex === activeColor;
            const isDarkSwatch = normalizedHex === '#22252A';
            const haloBorderColor =
              modalPalette.isDark && isDarkSwatch
                ? 'rgba(255, 255, 255, 0.75)'
                : hex;

            return (
              <TouchableOpacity
                key={hex}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel={`Цвет ${hex}`}
                accessibilityState={{ selected: isSelected }}
                onPress={() => handlePickColor(hex)}
                style={styles.colorSlot}
              >
                <View
                  style={[
                    styles.colorHalo,
                    isSelected && {
                      borderWidth: 2,
                      borderColor: haloBorderColor,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.colorDot,
                      { backgroundColor: hex },
                      modalPalette.isDark && styles.colorDotDarkBorder,
                    ]}
                  />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingTop: 48,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  heroIcon: {
    alignSelf: 'center',
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.45,
    textAlign: 'center',
    marginTop: 24,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 22,
    paddingHorizontal: 10,
  },
  paletteCard: {
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  colorSlot: {
    width: '14.2857%',
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorHalo: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  colorDotDarkBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  defaultColorDot: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  defaultColorSplitWrap: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    transform: [{ rotate: '45deg' }, { scale: 1.5 }],
  },
  defaultColorHalf: {
    flex: 1,
    height: '100%',
  },
  defaultColorLight: {
    backgroundColor: '#FFFFFF',
  },
  defaultColorDark: {
    backgroundColor: '#212121',
  },
});
