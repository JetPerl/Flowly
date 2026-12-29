import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Host,
  HStack,
  Image as SwiftUIImage,
  Menu,
  Text as SwiftUIText,
  Toggle,
} from '@expo/ui/swift-ui';
import { font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  OPERATIONS_MAX_COUNT_OPTIONS,
  SLIDER_STATS_PERIOD_OPTIONS,
  type MainScreenBlockId,
  type OperationsMaxCount,
  type SliderStatsPeriod,
} from '../domain/mainScreenSettings';
import { useMainScreenSettingsStore } from '../store/mainScreenSettingsStore';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];
type FontAwesome6Name = React.ComponentProps<typeof FontAwesome6>['name'];
type MaterialCommunityIconsName = React.ComponentProps<
  typeof MaterialCommunityIcons
>['name'];

type SettingsIconSpec =
  | { family: 'ionicons'; name: IoniconsName; size?: number }
  | { family: 'fontawesome6'; name: FontAwesome6Name; size?: number }
  | { family: 'mci'; name: MaterialCommunityIconsName; size?: number };

function renderSettingsIcon(spec: SettingsIconSpec, color: string) {
  if (spec.family === 'fontawesome6') {
    return (
      <FontAwesome6
        name={spec.name}
        size={spec.size ?? 19}
        color={color}
      />
    );
  }
  if (spec.family === 'mci') {
    return (
      <MaterialCommunityIcons
        name={spec.name}
        size={spec.size ?? 22}
        color={color}
      />
    );
  }
  return <Ionicons name={spec.name} size={spec.size ?? 20} color={color} />;
}

const TOGGLEABLE_BLOCK_ROWS: readonly {
  id: Exclude<MainScreenBlockId, 'operations'>;
  label: string;
  subtitle: string;
  icon: SettingsIconSpec;
}[] = [
  {
    id: 'spendingChart',
    label: 'График расходов',
    subtitle: 'Динамика трат за текущий месяц',
    icon: { family: 'ionicons', name: 'bar-chart', size: 20 },
  },
  {
    id: 'accountGroups',
    label: 'Общее состояние',
    subtitle: 'Баланс по группам счетов',
    icon: { family: 'fontawesome6', name: 'coins', size: 19 },
  },
];

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;
const ACCORDION_DURATION_MS = 240;
const ACCORDION_EASING = Easing.bezier(0.22, 1, 0.36, 1);

const ANDROID_SWITCH_TRACK_DARK = {
  false: 'rgba(255, 255, 255, 0.2)',
  true: '#30D158',
};
const ANDROID_SWITCH_TRACK_LIGHT = {
  false: 'rgba(15, 23, 42, 0.16)',
  true: '#34C759',
};

export interface MainScreenSettingsContentProps {
  isDefault?: boolean;
  onReset?: () => void;
}

export function MainScreenSettingsContent({
  isDefault = true,
  onReset,
}: MainScreenSettingsContentProps = {}) {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const showSliderStats = useMainScreenSettingsStore(
    s => s.settings.showSliderStats,
  );
  const sliderStatsPeriod = useMainScreenSettingsStore(
    s => s.settings.sliderStatsPeriod,
  );
  const visibleBlocks = useMainScreenSettingsStore(
    s => s.settings.visibleBlocks,
  );
  const operationsMaxCount = useMainScreenSettingsStore(
    s => s.settings.operationsMaxCount,
  );
  const hiddenOperationIds = useMainScreenSettingsStore(
    s => s.settings.hiddenOperationIds,
  );

  const setShowSliderStats = useMainScreenSettingsStore(
    s => s.setShowSliderStats,
  );
  const setSliderStatsPeriod = useMainScreenSettingsStore(
    s => s.setSliderStatsPeriod,
  );
  const setBlockVisible = useMainScreenSettingsStore(s => s.setBlockVisible);
  const setOperationsMaxCount = useMainScreenSettingsStore(
    s => s.setOperationsMaxCount,
  );
  const unhideAllOperations = useMainScreenSettingsStore(
    s => s.unhideAllOperations,
  );

  const periodExpandProgress = useSharedValue(showSliderStats ? 1 : 0);
  const periodContentHeight = useSharedValue(54);

  useEffect(() => {
    periodExpandProgress.value = withTiming(showSliderStats ? 1 : 0, {
      duration: ACCORDION_DURATION_MS,
      easing: ACCORDION_EASING,
    });
  }, [periodExpandProgress, showSliderStats]);

  const handlePeriodContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight > 0) {
        periodContentHeight.value = nextHeight;
      }
    },
    [periodContentHeight],
  );

  const periodCollapsibleStyle = useAnimatedStyle(() => ({
    height: periodExpandProgress.value * periodContentHeight.value,
    opacity: interpolate(
      periodExpandProgress.value,
      [0, 0.25, 1],
      [0, 0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          periodExpandProgress.value,
          [0, 1],
          [-6, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const hasHiddenOperations = hiddenOperationIds.length > 0;
  const hiddenOpsExpandProgress = useSharedValue(hasHiddenOperations ? 1 : 0);
  const hiddenOpsContentHeight = useSharedValue(52);

  useEffect(() => {
    hiddenOpsExpandProgress.value = withTiming(hasHiddenOperations ? 1 : 0, {
      duration: ACCORDION_DURATION_MS,
      easing: ACCORDION_EASING,
    });
  }, [hasHiddenOperations, hiddenOpsExpandProgress]);

  const handleHiddenOpsContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight > 0) {
        hiddenOpsContentHeight.value = nextHeight;
      }
    },
    [hiddenOpsContentHeight],
  );

  const hiddenOpsCollapsibleStyle = useAnimatedStyle(() => ({
    height: hiddenOpsExpandProgress.value * hiddenOpsContentHeight.value,
    opacity: interpolate(
      hiddenOpsExpandProgress.value,
      [0, 0.25, 1],
      [0, 0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          hiddenOpsExpandProgress.value,
          [0, 1],
          [-6, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const blurTint = colors.isDark ? 'dark' : 'default';
  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';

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

  const handleToggleSliderStats = useCallback(
    (value: boolean) => {
      if (Platform.OS !== 'ios') {
        void Haptics.selectionAsync().catch(() => {});
      }
      setShowSliderStats(value);
    },
    [setShowSliderStats],
  );

  const currentPeriodLabel = useMemo(
    () =>
      SLIDER_STATS_PERIOD_OPTIONS.find(
        option => option.value === sliderStatsPeriod,
      )?.label ?? 'За всё время',
    [sliderStatsPeriod],
  );

  const handleSelectPeriod = useCallback(
    (period: SliderStatsPeriod) => {
      void Haptics.selectionAsync().catch(() => {});
      setSliderStatsPeriod(period);
    },
    [setSliderStatsPeriod],
  );

  const handleAndroidPeriodPress = useCallback(() => {
    Alert.alert(
      'Период показателей',
      'Выберите период',
      [
        ...SLIDER_STATS_PERIOD_OPTIONS.map(option => ({
          text:
            option.value === sliderStatsPeriod
              ? `✓ ${option.label}`
              : option.label,
          onPress: () => handleSelectPeriod(option.value),
        })),
        { text: 'Отмена', style: 'cancel' as const },
      ],
      { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
    );
  }, [colors.isDark, handleSelectPeriod, sliderStatsPeriod]);

  const handleToggleBlockVisible = useCallback(
    (blockId: Exclude<MainScreenBlockId, 'operations'>, next: boolean) => {
      if (Platform.OS !== 'ios') {
        void Haptics.selectionAsync().catch(() => {});
      }
      setBlockVisible(blockId, next);
    },
    [setBlockVisible],
  );

  const handleOpenBlockOrder = useCallback(() => {
    router.push('/main-screen-block-order');
  }, [router]);

  const handleOpenOperationAttributes = useCallback(() => {
    router.push('/main-screen-operation-attributes');
  }, [router]);

  const handleSelectMaxCount = useCallback(
    (count: OperationsMaxCount) => {
      void Haptics.selectionAsync().catch(() => {});
      setOperationsMaxCount(count);
    },
    [setOperationsMaxCount],
  );

  const handleAndroidMaxCountPress = useCallback(() => {
    Alert.alert(
      'Операции по счетам',
      'Показывать операций в блоке',
      [
        ...OPERATIONS_MAX_COUNT_OPTIONS.map(count => ({
          text:
            count === operationsMaxCount ? `✓ До ${count}` : `До ${count}`,
          onPress: () => handleSelectMaxCount(count),
        })),
        { text: 'Отмена', style: 'cancel' as const },
      ],
      { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
    );
  }, [colors.isDark, handleSelectMaxCount, operationsMaxCount]);

  const handleUnhideAll = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    unhideAllOperations();
  }, [unhideAllOperations]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: pagePalette.background },
      ]}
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
            Параметры экрана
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
          <View style={styles.switchRow}>
            <View style={styles.rowLeft}>
              <View style={styles.rowIconSlot}>
                <Ionicons
                  name="stats-chart"
                  size={20}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.switchTextCol}>
                <Text
                  style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
                >
                  Доходы и расходы
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Показывать под суммой счёта
                </Text>
              </View>
            </View>
            <Switch
              value={showSliderStats}
              onValueChange={handleToggleSliderStats}
              style={styles.switchControl}
              {...(Platform.OS === 'android'
                ? {
                    trackColor: colors.isDark
                      ? ANDROID_SWITCH_TRACK_DARK
                      : ANDROID_SWITCH_TRACK_LIGHT,
                    thumbColor: '#FFFFFF',
                  }
                : undefined)}
            />
          </View>

          <Animated.View
            pointerEvents={showSliderStats ? 'auto' : 'none'}
            style={[styles.collapsibleClip, periodCollapsibleStyle]}
          >
            <View
              onLayout={handlePeriodContentLayout}
              style={styles.collapsibleInner}
            >
              <View style={styles.periodRow}>
                <View style={styles.rowLeftCentered}>
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="calendar"
                      size={20}
                      color={pagePalette.textPrimary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.rowTitle,
                      { color: pagePalette.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    Период показателей
                  </Text>
                </View>

                {Platform.OS === 'ios' ? (
                  <Host
                    matchContents
                    alignment="trailing"
                    colorScheme={colors.isDark ? 'dark' : 'light'}
                    ignoreSafeArea="all"
                  >
                    <Menu
                      label={
                        <HStack spacing={4} alignment="center">
                          <SwiftUIText
                            modifiers={[
                              font({ size: 16, weight: 'medium' }),
                              foregroundStyle(pagePalette.textPrimary),
                            ]}
                          >
                            {currentPeriodLabel}
                          </SwiftUIText>
                          <SwiftUIImage
                            systemName="chevron.up.chevron.down"
                            size={12}
                            color={pagePalette.textPrimary}
                          />
                        </HStack>
                      }
                    >
                      {SLIDER_STATS_PERIOD_OPTIONS.map(option => (
                        <Toggle
                          key={option.value}
                          label={option.label}
                          isOn={sliderStatsPeriod === option.value}
                          onIsOnChange={() => handleSelectPeriod(option.value)}
                        />
                      ))}
                    </Menu>
                  </Host>
                ) : (
                  <Pressable
                    onPress={handleAndroidPeriodPress}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Выбрать период показателей"
                    style={({ pressed }) => [
                      styles.periodValueWrap,
                      pressed && styles.periodValuePressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.periodValueText,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {currentPeriodLabel}
                    </Text>
                    <Ionicons
                      name="chevron-expand"
                      size={16}
                      color={pagePalette.textPrimary}
                    />
                  </Pressable>
                )}
              </View>
            </View>
          </Animated.View>
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          {TOGGLEABLE_BLOCK_ROWS.map(row => {
            const isVisible = visibleBlocks[row.id];
            return (
              <View key={row.id} style={styles.switchRow}>
                <View style={styles.rowLeft}>
                  <View style={styles.rowIconSlot}>
                    {renderSettingsIcon(row.icon, pagePalette.textPrimary)}
                  </View>
                  <View style={styles.switchTextCol}>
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
                <Switch
                  value={isVisible}
                  onValueChange={next =>
                    handleToggleBlockVisible(row.id, next)
                  }
                  style={styles.switchControl}
                  {...(Platform.OS === 'android'
                    ? {
                        trackColor: colors.isDark
                          ? ANDROID_SWITCH_TRACK_DARK
                          : ANDROID_SWITCH_TRACK_LIGHT,
                        thumbColor: '#FFFFFF',
                      }
                    : undefined)}
                />
              </View>
            );
          })}

          <Pressable
            onPress={handleOpenBlockOrder}
            accessibilityRole="button"
            accessibilityLabel="Порядок блоков"
            style={({ pressed }) => [
              styles.switchRow,
              pressed && styles.pressedFallback,
            ]}
          >
            <View style={styles.rowLeft}>
              <View style={styles.rowIconSlot}>
                <MaterialCommunityIcons
                  name="view-week"
                  size={22}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.switchTextCol}>
                <Text
                  style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
                >
                  Порядок блоков
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Настроить расположение на экране
                </Text>
              </View>
            </View>
          </Pressable>
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          <View style={styles.switchRow}>
            <View style={styles.rowLeft}>
              <View style={styles.rowIconSlot}>
                <FontAwesome6
                  name="bars"
                  size={19}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.switchTextCol}>
                <Text
                  style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
                >
                  Операции по счетам
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Показывать до {operationsMaxCount}
                </Text>
              </View>
            </View>

            {Platform.OS === 'ios' ? (
              <Host
                matchContents
                alignment="trailing"
                colorScheme={colors.isDark ? 'dark' : 'light'}
                ignoreSafeArea="all"
              >
                <Menu
                  label={
                    <HStack spacing={4} alignment="center">
                      <SwiftUIText
                        modifiers={[
                          font({ size: 16, weight: 'medium' }),
                          foregroundStyle(pagePalette.textPrimary),
                        ]}
                      >
                        {`До ${operationsMaxCount}`}
                      </SwiftUIText>
                      <SwiftUIImage
                        systemName="chevron.up.chevron.down"
                        size={12}
                        color={pagePalette.textPrimary}
                      />
                    </HStack>
                  }
                >
                  {OPERATIONS_MAX_COUNT_OPTIONS.map(count => (
                    <Toggle
                      key={count}
                      label={String(count)}
                      isOn={operationsMaxCount === count}
                      onIsOnChange={() => handleSelectMaxCount(count)}
                    />
                  ))}
                </Menu>
              </Host>
            ) : (
              <Pressable
                onPress={handleAndroidMaxCountPress}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Выбрать количество операций"
                style={({ pressed }) => [
                  styles.periodValueWrap,
                  pressed && styles.periodValuePressed,
                ]}
              >
                <Text
                  style={[
                    styles.periodValueText,
                    { color: pagePalette.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {`До ${operationsMaxCount}`}
                </Text>
                <Ionicons
                  name="chevron-expand"
                  size={16}
                  color={pagePalette.textPrimary}
                />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={handleOpenOperationAttributes}
            accessibilityRole="button"
            accessibilityLabel="Атрибуты операций"
            style={({ pressed }) => [
              styles.switchRow,
              pressed && styles.pressedFallback,
            ]}
          >
            <View style={styles.rowLeft}>
              <View style={styles.rowIconSlot}>
                <Ionicons
                  name="options"
                  size={20}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.switchTextCol}>
                <Text
                  style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
                >
                  Атрибуты операций
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Настроить отображаемые поля
                </Text>
              </View>
            </View>
          </Pressable>

          <Animated.View
            pointerEvents={hasHiddenOperations ? 'auto' : 'none'}
            style={[styles.collapsibleClip, hiddenOpsCollapsibleStyle]}
          >
            <View
              onLayout={handleHiddenOpsContentLayout}
              style={styles.collapsibleInner}
            >
              <View style={styles.hiddenOpsRow}>
                <View style={styles.rowLeftCentered}>
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="eye"
                      size={20}
                      color={pagePalette.textPrimary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.rowTitle,
                      { color: pagePalette.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    Скрытые операции ({hiddenOperationIds.length})
                  </Text>
                </View>
                <Pressable
                  onPress={handleUnhideAll}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Показать скрытые операции"
                  style={({ pressed }) => [pressed && styles.pressedFallback]}
                >
                  <Text
                    style={[styles.unhideActionText, { color: accentBlue }]}
                  >
                    Показать
                  </Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
        </View>
      </Animated.ScrollView>

      {/* Unified frosted header backdrop + compact title */}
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
            Параметры экрана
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

          {!isDefault && onReset ? (
            <Pressable
              onPress={onReset}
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  switchControl: {
    marginTop: Platform.OS === 'ios' ? -2 : 0,
  },
  switchTextCol: {
    flex: 1,
    minWidth: 0,
  },
  rowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  rowLeftCentered: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  rowIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
  collapsibleClip: {
    overflow: 'hidden',
  },
  collapsibleInner: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 12,
  },
  periodValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  periodValuePressed: {
    opacity: 0.5,
  },
  periodValueText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  hiddenOpsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 12,
  },
  unhideActionText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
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
