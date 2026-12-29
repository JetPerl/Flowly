import React, { useCallback, useMemo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { OperationRowAttributes } from '../domain/mainScreenSettings';
import { useMainScreenSettingsStore } from '../store/mainScreenSettingsStore';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

const OPERATION_ATTRIBUTE_ROWS: readonly {
  key: keyof OperationRowAttributes;
  label: string;
  subtitle: string;
  icon: IoniconsName;
}[] = [
  {
    key: 'showDate',
    label: 'Дата',
    subtitle: 'Например: Сб, 19 декабря 2026 г.',
    icon: 'calendar-clear',
  },
  {
    key: 'showTime',
    label: 'Время',
    subtitle: 'Например: 12:22',
    icon: 'time',
  },
  {
    key: 'showAccount',
    label: 'Счёт',
    subtitle: 'Название счёта операции',
    icon: 'wallet',
  },
  {
    key: 'showRecipient',
    label: 'Получатель',
    subtitle: 'Контрагент или направление перевода',
    icon: 'person',
  },
  {
    key: 'showNote',
    label: 'Комментарий',
    subtitle: 'Заметка к операции',
    icon: 'chatbubble',
  },
  {
    key: 'showTags',
    label: 'Метки',
    subtitle: 'Метки операции',
    icon: 'pricetag',
  },
  {
    key: 'showPlace',
    label: 'Место',
    subtitle: 'Локация, где прошла операция',
    icon: 'location',
  },
  {
    key: 'showBadges',
    label: 'Индикаторы',
    subtitle: 'Значки фото и закрепления',
    icon: 'camera',
  },
];

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;

export interface MainScreenOperationAttributesContentProps {
  isDefaultAttributes?: boolean;
  onResetAttributes?: () => void;
}

export function MainScreenOperationAttributesContent({
  isDefaultAttributes = true,
  onResetAttributes,
}: MainScreenOperationAttributesContentProps = {}) {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const operationAttributes = useMainScreenSettingsStore(
    s => s.settings.operationAttributes,
  );
  const setOperationAttribute = useMainScreenSettingsStore(
    s => s.setOperationAttribute,
  );

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const blurTint = colors.isDark ? 'dark' : 'default';
  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';
  const checkboxCheckedBg = colors.isDark ? '#FFFFFF' : pagePalette.textPrimary;
  const checkboxCheckedStyle = useMemo(
    () => ({
      backgroundColor: checkboxCheckedBg,
      borderColor: checkboxCheckedBg,
    }),
    [checkboxCheckedBg],
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      unifiedRevealProgress.value = interpolate(
        y,
        [UNIFIED_HEADER_START, UNIFIED_HEADER_END],
        [0, 1],
        Extrapolation.CLAMP,
      );
    },
  });

  const largeTitleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [1, 0.94],
          Extrapolation.CLAMP,
        ),
      },
      {
        translateY: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [0, -6],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const unifiedHeaderAnimatedStyle = useAnimatedStyle(() => ({
    opacity: unifiedRevealProgress.value,
    transform: [
      { translateY: interpolate(unifiedRevealProgress.value, [0, 1], [-10, 0]) },
    ],
  }));

  const progressiveBlurBands = useMemo(
    () => [
      { key: 'b1', height: Math.max(0, headerHeight - 44), intensity: 16 },
      { key: 'b2', height: Math.max(0, headerHeight - 32), intensity: 14 },
      { key: 'b3', height: Math.max(0, headerHeight - 20), intensity: 11 },
      { key: 'b4', height: Math.max(0, headerHeight - 10), intensity: 8 },
      { key: 'b5', height: Math.max(0, headerHeight - 2), intensity: 6 },
      { key: 'b6', height: headerHeight + 5, intensity: 4 },
      { key: 'b7', height: headerHeight + 11, intensity: 3 },
      { key: 'b8', height: headerHeight + 17, intensity: 2 },
      { key: 'b9', height: headerHeight + 22, intensity: 1 },
    ],
    [headerHeight],
  );

  const headerVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.88)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.48)',
            'rgba(0, 0, 0, 0.28)',
            'rgba(0, 0, 0, 0.14)',
            'rgba(0, 0, 0, 0.06)',
            'rgba(0, 0, 0, 0.02)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.88)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.48)',
            'rgba(245, 246, 250, 0.28)',
            'rgba(245, 246, 250, 0.14)',
            'rgba(245, 246, 250, 0.06)',
            'rgba(245, 246, 250, 0.02)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const androidVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.98)',
            'rgba(0, 0, 0, 0.94)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.34)',
            'rgba(0, 0, 0, 0.08)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.98)',
            'rgba(245, 246, 250, 0.94)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.34)',
            'rgba(245, 246, 250, 0.08)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const handleToggleAttribute = useCallback(
    (key: keyof OperationRowAttributes, value: boolean) => {
      void Haptics.selectionAsync().catch(() => {});
      setOperationAttribute(key, value);
    },
    [setOperationAttribute],
  );

  return (
    <View
      style={[styles.container, { backgroundColor: pagePalette.background }]}
    >
      <Animated.ScrollView
        ref={scrollableRef}
        style={styles.flex}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
          },
        ]}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
            Атрибуты операций
          </Text>
        </Animated.View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          {OPERATION_ATTRIBUTE_ROWS.map(row => {
            const checked = operationAttributes[row.key];
            return (
              <Pressable
                key={row.key}
                onPress={() => handleToggleAttribute(row.key, !checked)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={row.label}
                style={({ pressed }) => [
                  styles.row,
                  pressed && styles.pressedFallback,
                ]}
              >
                <View style={styles.rowLeft}>
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name={row.icon}
                      size={20}
                      color={pagePalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      {row.label}
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: pagePalette.textSecondary },
                      ]}
                    >
                      {row.subtitle}
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    styles.checkboxBox,
                    checked
                      ? checkboxCheckedStyle
                      : colors.isDark
                        ? styles.checkboxUncheckedDark
                        : styles.checkboxUncheckedLight,
                  ]}
                >
                  {checked ? (
                    <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
                      <Path
                        d="M2.8 7.3L5.6 10.1L11.2 4.2"
                        stroke={colors.isDark ? '#121417' : '#FFFFFF'}
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Animated.ScrollView>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.unifiedHeaderOverlay,
          { height: headerFeatherHeight },
          unifiedHeaderAnimatedStyle,
        ]}
      >
        {Platform.OS === 'ios' ? (
          <>
            {progressiveBlurBands.map(band => (
              <BlurView
                key={band.key}
                intensity={band.intensity}
                tint={blurTint}
                pointerEvents="none"
                style={[styles.blurFill, { height: band.height }]}
              />
            ))}
            <LinearGradient
              pointerEvents="none"
              colors={headerVeilColors}
              locations={[0, 0.34, 0.52, 0.66, 0.77, 0.86, 0.93, 1]}
              style={[styles.blurFill, { height: headerFeatherHeight }]}
            />
          </>
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={androidVeilColors}
            locations={[0, 0.45, 0.66, 0.8, 0.91, 1]}
            style={[styles.blurFill, { height: headerFeatherHeight }]}
          />
        )}

        <View
          pointerEvents="none"
          style={[
            styles.compactNavRow,
            { paddingTop: insets.top, height: headerHeight },
          ]}
        >
          <Text style={[styles.compactTitle, { color: pagePalette.textPrimary }]}>
            Атрибуты операций
          </Text>
        </View>
      </Animated.View>

      {Platform.OS !== 'ios' ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.androidHeaderBar,
            { top: insets.top, height: NAV_ROW_HEIGHT },
          ]}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [
              styles.androidIconCircle,
              { backgroundColor: colors.iconSurface },
              pressed && styles.pressedFallback,
            ]}
          >
            <Ionicons
              name="arrow-back"
              size={20}
              color={pagePalette.textPrimary}
            />
          </Pressable>

          {!isDefaultAttributes && onResetAttributes ? (
            <Pressable
              onPress={onResetAttributes}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Сбросить"
              style={({ pressed }) => [
                styles.androidIconCircle,
                { backgroundColor: colors.iconSurface },
                pressed && styles.pressedFallback,
              ]}
            >
              <Ionicons name="refresh" size={20} color={accentBlue} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 16,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
    marginBottom: 4,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  rowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  rowIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 1,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 0,
  },
  checkboxUncheckedDark: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  checkboxUncheckedLight: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(15, 23, 42, 0.28)',
  },
  unifiedHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  blurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compactNavRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Platform.OS === 'ios' ? 0 : 72,
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.41,
  },
  androidHeaderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  androidIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedFallback: {
    opacity: 0.78,
  },
});

