import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SurfaceCard } from '@/components/SurfaceCard';
import { useMainCurrency } from '@/currency/CurrencyContext';
import type { RateHistoryPeriod } from '@/entities/rates/api';
import { useRateHistoryQuery, useRatesQuery } from '@/entities/rates/queries';
import { ReportLineChart } from '@/features/reports/components/ReportLineChart';
import { ReportPeriodStrip } from '@/features/reports/components/ReportPeriodStrip';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { getCurrencyName, getCurrencySymbol } from '@/utils/currency';
import {
  ConverterPairStrip,
  type ConverterPairStripItem,
} from './ConverterPairStrip';
import { CurrencyPairIcon } from './CurrencyPairIcon';
import {
  buildRateHistoryLineSeries,
  formatExchangeRate,
  formatRateDelta,
  getRatePeriodSubtitle,
} from './converterChartHelpers';
import { convertConverterAmount } from './converterHelpers';
import { useConverterStore } from './converterStore';

const AndroidAnimatedHeaderTitle = React.memo(
  function AndroidAnimatedHeaderTitleInner({
    progress,
    rateText,
    pairText,
    textPrimary,
    textSecondary,
  }: {
    progress: SharedValue<number>;
    rateText: string;
    pairText: string;
    textPrimary: string;
    textSecondary: string;
  }) {
    const animatedStyle = useAnimatedStyle(() => ({
      opacity: progress.value,
      transform: [{ translateY: interpolate(progress.value, [0, 1], [-8, 0]) }],
    }));

    return (
      <Animated.View style={[styles.compactTitleStack, animatedStyle]}>
        <Text
          style={[styles.compactAmount, { color: textPrimary }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {rateText}
        </Text>
        <Text
          style={[styles.compactSubtitle, { color: textSecondary }]}
          numberOfLines={1}
        >
          {pairText}
        </Text>
      </Animated.View>
    );
  },
);

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const HERO_FADE_START = 12;
const HERO_FADE_END = 56;
const HEADER_REVEAL_START = 28;
const HEADER_REVEAL_END = 64;
const RATE_PRESETS: readonly RateHistoryPeriod[] = ['1w', '1m', '6m', '1y'];
const QUICK_AMOUNTS = [1, 10, 50, 100, 1000] as const;

export interface ConverterRateChartScreenProps {
  initialFrom?: string;
  initialTo?: string;
}

export function ConverterRateChartScreen({
  initialFrom,
  initialTo,
}: ConverterRateChartScreenProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const isDark = colors.isDark;

  const { mainCurrency } = useMainCurrency();
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  const storedCurrencies = useConverterStore(s => s.currencies);

  const [fromCurrency, setFromCurrency] = useState<string>(() => {
    const cleaned = initialFrom?.trim().toUpperCase();
    if (cleaned) return cleaned;
    return normalizedMain === 'USD' ? 'EUR' : 'USD';
  });
  const [toCurrency, setToCurrency] = useState<string>(() => {
    const cleaned = initialTo?.trim().toUpperCase();
    if (cleaned) return cleaned;
    return normalizedMain;
  });
  const [period, setPeriod] = useState<RateHistoryPeriod>('1m');

  useFocusEffect(
    useCallback(() => {
      useTabBarVisibilityStore.getState().setHidden(true);
      return () => {
        useTabBarVisibilityStore.getState().setHidden(false);
      };
    }, []),
  );

  const ratesQuery = useRatesQuery();
  const historyQuery = useRateHistoryQuery(fromCurrency, toCurrency, period);

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      BYN: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object'
        ? ratesQuery.data
        : {}),
    }),
    [ratesQuery.data],
  );

  const fallbackRate = useMemo(
    () => convertConverterAmount(1, fromCurrency, toCurrency, ratesMap),
    [fromCurrency, ratesMap, toCurrency],
  );

  const history = historyQuery.data;
  const lineSeries = useMemo(
    () => buildRateHistoryLineSeries(history, fallbackRate, period),
    [fallbackRate, history, period],
  );

  const currentRate =
    history && history.points.length > 0 && history.currentRate > 0
      ? history.currentRate
      : fallbackRate ?? 0;
  const startRate =
    history && history.points.length > 0 ? history.startRate : currentRate;
  const minRate =
    history && history.points.length > 0 ? history.minRate : currentRate;
  const maxRate =
    history && history.points.length > 0 ? history.maxRate : currentRate;
  const changeAbs = history ? history.changeAbsolute : 0;
  const changePct = history ? history.changePercent : 0;

  const isPositive = changeAbs > 1e-9;
  const isNegative = changeAbs < -1e-9;
  const accentColor = isPositive
    ? '#22C55E'
    : isNegative
      ? '#FF4D5E'
      : isDark
        ? '#60A5FA'
        : '#2563EB';
  const deltaTextColor = isPositive
    ? '#22C55E'
    : isNegative
      ? '#FF4D5E'
      : pagePalette.textSecondary;

  const toSymbol = getCurrencySymbol(toCurrency);
  const hasRealHistory = Boolean(history && history.points.length > 1);

  const quickPairs = useMemo<ConverterPairStripItem[]>(() => {
    const unique = Array.from(
      new Set(
        [normalizedMain, 'USD', 'EUR', 'RUB', 'PLN', ...storedCurrencies].map(
          c => c.trim().toUpperCase(),
        ),
      ),
    ).filter(Boolean);

    const pairs: ConverterPairStripItem[] = [];
    for (const code of unique) {
      if (code === toCurrency) continue;
      pairs.push({
        key: `${code}-${toCurrency}`,
        from: code,
        to: toCurrency,
        label: `${code}/${toCurrency}`,
      });
      if (pairs.length >= 6) break;
    }

    const activeKey = `${fromCurrency}-${toCurrency}`;
    if (!pairs.some(p => p.key === activeKey)) {
      pairs.unshift({
        key: activeKey,
        from: fromCurrency,
        to: toCurrency,
        label: `${fromCurrency}/${toCurrency}`,
      });
    }
    return pairs;
  }, [fromCurrency, normalizedMain, storedCurrencies, toCurrency]);

  const handleSwapPair = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    const prevFrom = fromCurrency;
    const prevTo = toCurrency;
    setFromCurrency(prevTo);
    setToCurrency(prevFrom);
  }, [fromCurrency, toCurrency]);

  const handleSelectPair = useCallback((nextFrom: string, nextTo: string) => {
    Haptics.selectionAsync().catch(() => {});
    setFromCurrency(nextFrom);
    setToCurrency(nextTo);
  }, []);

  const handleChangePeriod = useCallback(
    (preset: '1w' | '1m' | '6m' | '1y' | 'max') => {
      if (preset === 'max') {
        setPeriod('1y');
        return;
      }
      setPeriod(preset);
    },
    [],
  );

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const headerFeatherHeight = headerHeight + 40;
  const ambientBackdropHeight = insets.top + 430;

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      unifiedRevealProgress.value = interpolate(
        y,
        [HEADER_REVEAL_START, HEADER_REVEAL_END],
        [0, 1],
        Extrapolation.CLAMP,
      );
    },
  });

  const heroHeaderAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [HERO_FADE_START, HERO_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          scrollY.value,
          [HERO_FADE_START, HERO_FADE_END],
          [1, 0.94],
          Extrapolation.CLAMP,
        ),
      },
      {
        translateY: interpolate(
          scrollY.value,
          [HERO_FADE_START, HERO_FADE_END],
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

  const ambientBackdropAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.max(0, scrollY.value) }],
  }));

  const ambientColors = useMemo<[string, string, string]>(() => {
    if (isPositive) {
      return isDark
        ? [
            'rgba(22, 112, 76, 0.40)',
            'rgba(16, 62, 44, 0.18)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(34, 197, 94, 0.15)',
            'rgba(34, 197, 94, 0.05)',
            'rgba(245, 246, 250, 0)',
          ];
    }
    if (isNegative) {
      return isDark
        ? [
            'rgba(153, 27, 45, 0.42)',
            'rgba(88, 22, 34, 0.18)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(255, 77, 94, 0.15)',
            'rgba(255, 77, 94, 0.05)',
            'rgba(245, 246, 250, 0)',
          ];
    }
    return isDark
      ? [
          'rgba(37, 99, 235, 0.34)',
          'rgba(24, 52, 118, 0.16)',
          'rgba(0, 0, 0, 0)',
        ]
      : [
          'rgba(59, 130, 246, 0.14)',
          'rgba(59, 130, 246, 0.05)',
          'rgba(245, 246, 250, 0)',
        ];
  }, [isDark, isNegative, isPositive]);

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
      isDark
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
    [isDark],
  );

  const scrollBottomPadding = Math.max(insets.bottom + 24, 36);
  const compactRateText =
    currentRate > 0
      ? `${formatExchangeRate(currentRate)} ${toCurrency}`
      : '—';
  const compactPairText = `${fromCurrency} / ${toCurrency}`;
  const formatRateTooltip = useCallback(
    (v: number) => `${formatExchangeRate(v)} ${toSymbol}`,
    [toSymbol],
  );

  const headerOptions = useMemo(() => {
    if (Platform.OS === 'ios') {
      return {
        title: '',
        headerTitle: '',
        unstable_headerRightItems: () => [
          {
            type: 'button' as const,
            label: 'Поменять местами',
            icon: {
              type: 'sfSymbol' as const,
              name: 'arrow.left.arrow.right' as const,
            },
            onPress: handleSwapPair,
          },
        ],
      };
    }

    return {
      title: '',
      headerTitle: () => (
        <AndroidAnimatedHeaderTitle
          progress={unifiedRevealProgress}
          rateText={compactRateText}
          pairText={compactPairText}
          textPrimary={pagePalette.textPrimary}
          textSecondary={pagePalette.textSecondary}
        />
      ),
      headerRight: () => (
        <Pressable
          onPress={handleSwapPair}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Поменять валюты местами"
          style={({ pressed }) => [
            styles.androidSwapButton,
            {
              backgroundColor: isDark
                ? 'rgba(255, 255, 255, 0.12)'
                : 'rgba(15, 23, 42, 0.08)',
            },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="swap-horizontal"
            size={20}
            color={pagePalette.textPrimary}
          />
        </Pressable>
      ),
    };
  }, [
    compactPairText,
    compactRateText,
    handleSwapPair,
    isDark,
    pagePalette.textPrimary,
    pagePalette.textSecondary,
    unifiedRevealProgress,
  ]);

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />

      <Animated.View
        pointerEvents="none"
        style={[
          styles.ambientBackdrop,
          { height: ambientBackdropHeight },
          ambientBackdropAnimatedStyle,
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={ambientColors}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.ScrollView
        style={styles.scroll}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{
          top: Platform.OS === 'ios' ? headerHeight : 0,
          bottom: insets.bottom,
        }}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        indicatorStyle={isDark ? 'white' : 'black'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'ios' ? headerHeight + 14 : 22,
            paddingBottom: scrollBottomPadding,
          },
        ]}
      >
        {/* Hero section */}
        <Animated.View style={[styles.heroHeader, heroHeaderAnimatedStyle]}>
          <View style={styles.pairBadgeRow}>
            <CurrencyPairIcon
              fromCurrency={fromCurrency}
              toCurrency={toCurrency}
              size={40}
              flagSize={22}
              ringColor={pagePalette.background}
            />

            <Text
              style={[styles.pairTitle, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {`${fromCurrency} → ${toCurrency}`}
            </Text>
          </View>

          <Text
            style={[styles.heroAmount, { color: pagePalette.textPrimary }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {currentRate > 0
              ? `1 ${fromCurrency} = ${formatExchangeRate(currentRate)} ${toCurrency}`
              : `${fromCurrency} / ${toCurrency}`}
          </Text>

          <View style={styles.deltaRow}>
            <Text
              style={[styles.deltaText, { color: deltaTextColor }]}
              numberOfLines={1}
            >
              {hasRealHistory
                ? formatRateDelta(changeAbs, changePct)
                : 'Актуальный курс'}
            </Text>
            <Text
              style={[styles.subtitle, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {`· ${getRatePeriodSubtitle(period)}`}
            </Text>
          </View>
        </Animated.View>

        {/* Chart */}
        <View style={styles.chartWrap}>
          {historyQuery.isLoading && !history && fallbackRate === null ? (
            <View style={styles.chartLoadingWrap}>
              <ActivityIndicator
                size="small"
                color={pagePalette.textSecondary}
              />
            </View>
          ) : (
            <ReportLineChart
              series={lineSeries}
              metricLabel={`${fromCurrency} / ${toCurrency}`}
              currencyCode={toCurrency}
              accentColor={accentColor}
              formatValue={formatRateTooltip}
              formatAxisValue={formatExchangeRate}
            />
          )}
        </View>

        {/* Period switcher */}
        <View style={styles.periodWrap}>
          <ReportPeriodStrip
            value={period}
            presets={RATE_PRESETS}
            showCalendar={false}
            onChange={handleChangePeriod}
          />
        </View>

        {/* Quick pair selector strip */}
        {quickPairs.length > 0 ? (
          <View style={styles.pairStripWrap}>
            <ConverterPairStrip
              items={quickPairs}
              value={`${fromCurrency}-${toCurrency}`}
              onChange={handleSelectPair}
            />
          </View>
        ) : null}

        {/* Period stats card */}
        <View style={styles.sectionBlock}>
          <SurfaceCard variant="solid" contentStyle={styles.statsRow}>
            <View style={styles.statCol}>
              <Text
                style={[
                  styles.statLabel,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Начало
              </Text>
              <Text
                style={[
                  styles.statValue,
                  { color: pagePalette.textPrimary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {startRate > 0 ? formatExchangeRate(startRate) : '—'}
              </Text>
            </View>
            <View
              style={[styles.statDivider, { backgroundColor: colors.divider }]}
            />
            <View style={styles.statCol}>
              <Text
                style={[
                  styles.statLabel,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Минимум
              </Text>
              <Text
                style={[
                  styles.statValue,
                  { color: pagePalette.textPrimary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {minRate > 0 ? formatExchangeRate(minRate) : '—'}
              </Text>
            </View>
            <View
              style={[styles.statDivider, { backgroundColor: colors.divider }]}
            />
            <View style={styles.statCol}>
              <Text
                style={[
                  styles.statLabel,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Максимум
              </Text>
              <Text
                style={[
                  styles.statValue,
                  { color: pagePalette.textPrimary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {maxRate > 0 ? formatExchangeRate(maxRate) : '—'}
              </Text>
            </View>
          </SurfaceCard>
        </View>

        {/* Quick conversion reference table */}
        <View style={[styles.sectionBlock, styles.conversionSection]}>
          <Text
            style={[styles.sectionTitle, { color: pagePalette.textPrimary }]}
          >
            {`${getCurrencyName(fromCurrency) || fromCurrency} → ${getCurrencyName(toCurrency) || toCurrency}`}
          </Text>
          <SurfaceCard variant="solid" contentStyle={styles.tableCard}>
            {QUICK_AMOUNTS.map((amount, idx) => {
              const converted = currentRate > 0 ? amount * currentRate : 0;
              return (
                <View key={amount}>
                  <View style={styles.tableRow}>
                    <Text
                      style={[
                        styles.tableLeft,
                        { color: pagePalette.textSecondary },
                      ]}
                    >
                      {`${amount.toLocaleString('ru-RU')} ${fromCurrency}`}
                    </Text>
                    <Text
                      style={[
                        styles.tableRight,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      {converted > 0
                        ? `${formatExchangeRate(converted)} ${toCurrency}`
                        : '—'}
                    </Text>
                  </View>
                  {idx < QUICK_AMOUNTS.length - 1 ? (
                    <View
                      style={[
                        styles.rowDivider,
                        { backgroundColor: colors.divider },
                      ]}
                    />
                  ) : null}
                </View>
              );
            })}
          </SurfaceCard>
        </View>
      </Animated.ScrollView>

      {Platform.OS === 'ios' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.unifiedHeaderOverlay,
            { height: headerFeatherHeight },
            unifiedHeaderAnimatedStyle,
          ]}
        >
          {progressiveBlurBands.map(band => (
            <BlurView
              key={band.key}
              intensity={band.intensity}
              tint={
                isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'
              }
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
          <View
            pointerEvents="none"
            style={[
              styles.compactNavRow,
              {
                paddingTop: insets.top,
                height: headerHeight,
                paddingHorizontal: 64,
              },
            ]}
          >
            <View style={styles.compactTitleStack}>
              <Text
                style={[styles.compactAmount, { color: pagePalette.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {compactRateText}
              </Text>
              <Text
                style={[
                  styles.compactSubtitle,
                  { color: pagePalette.textSecondary },
                ]}
                numberOfLines={1}
              >
                {compactPairText}
              </Text>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  ambientBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroHeader: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    marginTop: 12,
    marginBottom: 8,
    transformOrigin: 'left center',
  },
  pairBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  pairTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  androidSwapButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  heroAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    marginBottom: 4,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deltaText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  chartWrap: {
    marginBottom: 8,
  },
  chartLoadingWrap: {
    height: 288,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodWrap: {
    marginBottom: 8,
  },
  pairStripWrap: {
    marginBottom: 16,
  },
  sectionBlock: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  statCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  statLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  statValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.25,
    fontVariant: ['tabular-nums'],
  },
  conversionSection: {
    marginTop: 22,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  tableCard: {
    paddingVertical: 4,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  tableLeft: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  tableRight: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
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
  },
  compactTitleStack: {
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
  },
  compactAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  compactSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  pressed: {
    opacity: 0.78,
  },
});

export default ConverterRateChartScreen;
