import React, { useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SurfaceCard } from '@/components/SurfaceCard';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { useTabScrollToTop } from '@/shared/hooks/useTabScrollToTop';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  ReportAccountSelector,
  resolveAccountSfSymbol,
} from '../components/ReportGlassControls';
import {
  OverviewBarPreview,
  OverviewDonutPreview,
  OverviewLinePreview,
  OverviewMultiLinePreview,
} from '../components/ReportOverviewMiniCharts';
import { ReportPeriodStrip } from '../components/ReportPeriodStrip';
import {
  buildDonutSegments,
  buildReportBreakdown,
  formatAccountsCountRu,
  formatCurrenciesCountRu,
  formatOperationsCountRu,
  formatReportAmount,
  resolveDonutSegmentColor,
} from '../domain/reportSelectors';
import { useReportData } from '../hooks/useReportData';
import { useReportFilterStore } from '../store/reportFilterStore';

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;
const SQUARE_GAP = 12;

export function ReportsOverviewScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);

  useTabScrollToTop(scrollRef);

  const data = useReportData();
  const chartKindByMetric = useReportFilterStore(s => s.chartKindByMetric);
  const groupBy = useReportFilterStore(s => s.groupBy);
  const hydrateChartKinds = useReportFilterStore(s => s.hydrateChartKinds);
  const setSelectedAccountId = useReportFilterStore(s => s.setSelectedAccountId);
  const setPeriodPreset = useReportFilterStore(s => s.setPeriodPreset);

  useEffect(() => {
    void hydrateChartKinds();
  }, [hydrateChartKinds]);

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;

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

  const headerOptions = useMemo(() => {
    if (Platform.OS !== 'ios') {
      return { headerShown: false };
    }

    const accountLabel = data.selectedAccount?.name || 'Все счета';

    return {
      title: '',
      unstable_headerRightItems: () => [
        {
          type: 'menu' as const,
          label: accountLabel,
          tintColor: pagePalette.textPrimary,
          menu: {
            title: 'Счёт',
            items: [
              {
                type: 'action' as const,
                label: 'Все счета',
                icon: {
                  type: 'sfSymbol' as const,
                  name: 'rectangle.stack' as const,
                },
                state:
                  data.selectedAccountId === null
                    ? ('on' as const)
                    : ('off' as const),
                onPress: () => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedAccountId(null);
                },
              },
              ...data.accounts.map(acc => ({
                type: 'action' as const,
                label: acc.name || 'Счёт',
                icon: {
                  type: 'sfSymbol' as const,
                  name: resolveAccountSfSymbol(acc.icon, acc.type),
                },
                state:
                  data.selectedAccountId === acc.id
                    ? ('on' as const)
                    : ('off' as const),
                onPress: () => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedAccountId(acc.id);
                },
              })),
            ],
          },
        },
      ],
    };
  }, [
    data.accounts,
    data.selectedAccount?.name,
    data.selectedAccountId,
    pagePalette.textPrimary,
    setSelectedAccountId,
  ]);

  const openDetail = useCallback(
    (metric: 'expense' | 'income' | 'cashflow' | 'balance' | 'currencies') => {
      Haptics.selectionAsync().catch(() => {});
      router.push({
        pathname: '/report/detail',
        params: { metric },
      });
    },
    [router],
  );

  const handleAddFirstOperation = useCallback(() => {
    router.push('/transactions/new');
  }, [router]);

  const chipBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.07)'
    : 'rgba(15, 23, 42, 0.05)';
  const ctaBg = colors.isDark ? '#FFFFFF' : '#111827';
  const ctaFg = colors.isDark ? '#111827' : '#FFFFFF';

  const topExpenseCategories = useMemo(() => {
    const all = buildReportBreakdown(
      data.expenseOps,
      'category',
      data.accountsById,
    );
    let monoCursor = 0;
    return all.slice(0, 3).map(cat => {
      const monoIndex = cat.color !== null ? -1 : monoCursor++;
      return {
        key: cat.key,
        label: cat.label,
        percent: cat.percent,
        resolvedColor: resolveDonutSegmentColor(
          { color: cat.color, monoIndex },
          colors.isDark,
        ),
      };
    });
  }, [colors.isDark, data.accountsById, data.expenseOps]);

  const topBalanceAccounts = useMemo(() => {
    let monoCursor = 0;
    return data.balanceSummary.accountBreakdown
      .filter(acc => acc.amount > 0.004)
      .slice(0, 3)
      .map(acc => {
        const monoIndex = acc.color !== null ? -1 : monoCursor++;
        return {
          key: acc.key,
          label: acc.label,
          percent: acc.percent,
          resolvedColor: resolveDonutSegmentColor(
            { color: acc.color, monoIndex },
            colors.isDark,
          ),
        };
      });
  }, [colors.isDark, data.balanceSummary.accountBreakdown]);

  const expenseChartKind = chartKindByMetric.expense;
  const incomeChartKind = chartKindByMetric.income;
  const balanceChartKind = chartKindByMetric.balance;
  const currenciesChartKind = chartKindByMetric.currencies;

  const expenseDonutSegments = useMemo(
    () =>
      expenseChartKind === 'donut'
        ? buildDonutSegments(
            buildReportBreakdown(data.expenseOps, groupBy, data.accountsById),
          )
        : [],
    [data.accountsById, data.expenseOps, expenseChartKind, groupBy],
  );

  const incomeDonutSegments = useMemo(
    () =>
      incomeChartKind === 'donut'
        ? buildDonutSegments(
            buildReportBreakdown(data.incomeOps, groupBy, data.accountsById),
          )
        : [],
    [data.accountsById, data.incomeOps, groupBy, incomeChartKind],
  );

  const balanceDonutSegments = useMemo(
    () =>
      balanceChartKind === 'donut'
        ? buildDonutSegments(
            data.balanceSummary.accountBreakdown.filter(
              item => item.amount > 0.004,
            ),
          )
        : [],
    [balanceChartKind, data.balanceSummary.accountBreakdown],
  );

  const currencyDonutSegments = useMemo(
    () =>
      currenciesChartKind === 'donut'
        ? buildDonutSegments(
            data.currencySummary.breakdown.filter(item => item.amount > 0.004),
          )
        : [],
    [currenciesChartKind, data.currencySummary.breakdown],
  );

  const topCurrencies = useMemo(() => {
    let monoCursor = 0;
    return data.currencySummary.breakdown
      .filter(item => item.amount > 0.004)
      .slice(0, 3)
      .map(item => {
        const monoIndex = item.color !== null ? -1 : monoCursor++;
        return {
          key: item.key,
          code: item.currencyCode || item.label,
          percent: item.percent,
          resolvedColor: resolveDonutSegmentColor(
            { color: item.color, monoIndex },
            colors.isDark,
          ),
        };
      });
  }, [colors.isDark, data.currencySummary.breakdown]);

  const expenseLineColor = colors.isDark ? '#E5E7EB' : '#111827';
  const balanceAccentColor = colors.isDark ? '#60A5FA' : '#2563EB';
  const balanceDelta = data.balanceSummary.periodDelta;
  const balanceDeltaPercent = data.balanceSummary.periodDeltaPercent;
  const balanceDeltaColor =
    balanceDelta > 0.004
      ? colors.income
      : balanceDelta < -0.004
        ? '#FF4D5E'
        : pagePalette.textSecondary;
  const balanceDeltaText = `${formatReportAmount(
    balanceDelta,
    data.targetCurrency,
    { signed: true },
  )}${
    balanceDeltaPercent !== null
      ? ` (${balanceDeltaPercent >= 0 ? '+' : ''}${balanceDeltaPercent}%)`
      : ''
  }`;

  const squareCardSize = Math.floor(
    (windowWidth - SCREEN_HORIZONTAL_PADDING * 2 - SQUARE_GAP) / 2,
  );
  const squareChartWidth = Math.max(100, squareCardSize - 28);
  const squareChartHeight = Math.min(86, Math.max(64, squareCardSize - 88));
  const cashflowSquareChartHeight = Math.min(
    76,
    Math.max(56, squareCardSize - 100),
  );
  const rectChartWidth = Math.min(
    176,
    Math.max(132, Math.round(windowWidth * 0.42)),
  );
  const rectChartHeight = Math.max(110, squareCardSize - 24);
  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(insets.bottom + 16, 28)
      : Math.max(insets.bottom, 20) + 12;

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />

      <Animated.ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: scrollBottomPadding,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing}
            onRefresh={() => {
              void data.handleRefresh();
            }}
            progressViewOffset={headerHeight}
            tintColor={pagePalette.textSecondary}
            colors={[pagePalette.textPrimary]}
          />
        }
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
            Аналитика
          </Text>
        </Animated.View>

        <View style={styles.periodWrap}>
          <ReportPeriodStrip
            value={data.periodPreset}
            onChange={setPeriodPreset}
            onOpenCalendar={() => router.push('/report/period')}
          />
        </View>

        <View style={styles.bodyPad}>
          {!data.isLoading && !data.hasAnyOperations && data.accounts.length === 0 ? (
            <SurfaceCard variant="solid" contentStyle={styles.emptyCard}>
              <View
                style={[styles.emptyIconCircle, { backgroundColor: chipBg }]}
              >
                <Ionicons
                  name="pie-chart-outline"
                  size={28}
                  color={pagePalette.textPrimary}
                />
              </View>
              <Text
                style={[styles.emptyTitle, { color: pagePalette.textPrimary }]}
              >
                Пока нет данных для отчётов
              </Text>
              <Text
                style={[
                  styles.emptySubtitle,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Добавьте первую операцию, чтобы увидеть графики расходов, доходов, денежного потока и баланса
              </Text>
              <Pressable
                onPress={handleAddFirstOperation}
                accessibilityRole="button"
                accessibilityLabel="Добавить операцию"
                style={({ pressed }) => [
                  styles.emptyCta,
                  { backgroundColor: ctaBg },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.emptyCtaText, { color: ctaFg }]}>
                  Добавить операцию
                </Text>
              </Pressable>
            </SurfaceCard>
          ) : (
            <View style={styles.cardsStack}>
              {/* Expenses Rectangle Card */}
              <Pressable
                onPress={() => openDetail('expense')}
                accessibilityRole="button"
                accessibilityLabel="Открыть отчёт расходов"
                style={({ pressed }) => pressed && styles.cardPressed}
              >
                <SurfaceCard
                  variant="solid"
                  contentStyle={[
                    styles.rectCardContent,
                    { height: squareCardSize },
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View
                      style={[
                        styles.cardMetricCol,
                        { height: rectChartHeight },
                      ]}
                    >
                      <View>
                        <Text
                          style={[
                            styles.cardLabel,
                            { color: pagePalette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          Расходы
                        </Text>
                        <Text
                          style={[
                            styles.squareCardValue,
                            { color: pagePalette.textPrimary },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.68}
                        >
                          {formatReportAmount(
                            data.totalExpense,
                            data.targetCurrency,
                          )}
                        </Text>
                        {data.expenseOps.length > 0 ? (
                          <Text
                            style={[
                              styles.cardMetaSubtle,
                              { color: pagePalette.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {formatOperationsCountRu(data.expenseOps.length)}
                          </Text>
                        ) : null}
                      </View>

                      {topExpenseCategories.length > 0 ? (
                        <View style={styles.topCategoriesCol}>
                          {topExpenseCategories.map(cat => (
                            <View key={cat.key} style={styles.topCatRow}>
                              <View
                                style={[
                                  styles.topCatDot,
                                  { backgroundColor: cat.resolvedColor },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.topCatLabel,
                                  { color: pagePalette.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {cat.label}
                              </Text>
                              <Text
                                style={[
                                  styles.topCatPercent,
                                  { color: pagePalette.textSecondary },
                                ]}
                              >
                                {` · ${cat.percent}%`}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.cardChartSide}>
                      {expenseChartKind === 'line' ? (
                        <OverviewLinePreview
                          series={data.expenseLine}
                          width={rectChartWidth}
                          height={rectChartHeight}
                          color={expenseLineColor}
                        />
                      ) : expenseChartKind === 'donut' ? (
                        <OverviewDonutPreview
                          segments={expenseDonutSegments}
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      ) : (
                        <OverviewBarPreview
                          buckets={data.buckets}
                          mode="expense"
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      )}
                    </View>
                  </View>
                </SurfaceCard>
              </Pressable>

              <View style={styles.squareCardsRow}>
                {/* Net Cash Flow Square Card */}
                <Pressable
                  onPress={() => openDetail('cashflow')}
                  accessibilityRole="button"
                  accessibilityLabel="Открыть чистый денежный поток"
                  style={({ pressed }) => [
                    styles.squareCardPressable,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <SurfaceCard
                    variant="solid"
                    contentStyle={[
                      styles.squareCardContent,
                      { height: squareCardSize },
                    ]}
                  >
                    <View style={styles.squareCardHeader}>
                      <Text
                        style={[
                          styles.cardLabel,
                          { color: pagePalette.textSecondary },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                      >
                        Чистый денежный поток
                      </Text>
                      <Text
                        style={[
                          styles.squareCardValue,
                          { color: pagePalette.textPrimary },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.68}
                      >
                        {formatReportAmount(
                          data.netCashFlow,
                          data.targetCurrency,
                          { signed: true },
                        )}
                      </Text>
                      <View style={styles.cashflowMiniMetaRow}>
                        <View style={styles.cashflowMiniPill}>
                          <Ionicons
                            name="add-circle"
                            size={12}
                            color={colors.income}
                          />
                          <Text
                            style={[
                              styles.cashflowMiniAmount,
                              { color: colors.income },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {formatReportAmount(
                              data.totalIncome,
                              data.targetCurrency,
                            )}
                          </Text>
                        </View>
                        <View style={styles.cashflowMiniPill}>
                          <Ionicons
                            name="remove-circle"
                            size={12}
                            color="#FF4D5E"
                          />
                          <Text
                            style={[
                              styles.cashflowMiniAmount,
                              { color: '#FF4D5E' },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {formatReportAmount(
                              data.totalExpense,
                              data.targetCurrency,
                            )}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.squareCardChart}>
                      <OverviewBarPreview
                        buckets={data.buckets}
                        mode="cashflow"
                        width={squareChartWidth}
                        height={cashflowSquareChartHeight}
                      />
                    </View>
                  </SurfaceCard>
                </Pressable>

                {/* Income Square Card */}
                <Pressable
                  onPress={() => openDetail('income')}
                  accessibilityRole="button"
                  accessibilityLabel="Открыть отчёт доходов"
                  style={({ pressed }) => [
                    styles.squareCardPressable,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <SurfaceCard
                    variant="solid"
                    contentStyle={[
                      styles.squareCardContent,
                      { height: squareCardSize },
                    ]}
                  >
                    <View style={styles.squareCardHeader}>
                      <Text
                        style={[
                          styles.cardLabel,
                          { color: pagePalette.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        Доходы
                      </Text>
                      <Text
                        style={[
                          styles.squareCardValue,
                          { color: pagePalette.textPrimary },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.68}
                      >
                        {formatReportAmount(
                          data.totalIncome,
                          data.targetCurrency,
                        )}
                      </Text>
                    </View>

                    <View style={styles.squareCardChart}>
                      {incomeChartKind === 'line' ? (
                        <OverviewLinePreview
                          series={data.incomeLine}
                          width={squareChartWidth}
                          height={squareChartHeight}
                          color="#22C55E"
                        />
                      ) : incomeChartKind === 'donut' ? (
                        <OverviewDonutPreview
                          segments={incomeDonutSegments}
                          width={squareChartWidth}
                          height={squareChartHeight}
                        />
                      ) : (
                        <OverviewBarPreview
                          buckets={data.buckets}
                          mode="income"
                          width={squareChartWidth}
                          height={squareChartHeight}
                        />
                      )}
                    </View>
                  </SurfaceCard>
                </Pressable>
              </View>

              {/* Balance Rectangle Card */}
              <Pressable
                onPress={() => openDetail('balance')}
                accessibilityRole="button"
                accessibilityLabel="Открыть отчёт баланса"
                style={({ pressed }) => pressed && styles.cardPressed}
              >
                <SurfaceCard
                  variant="solid"
                  contentStyle={[
                    styles.rectCardContent,
                    { height: squareCardSize },
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View
                      style={[
                        styles.cardMetricCol,
                        { height: rectChartHeight },
                      ]}
                    >
                      <View>
                        <Text
                          style={[
                            styles.cardLabel,
                            { color: pagePalette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          Баланс
                        </Text>
                        <Text
                          style={[
                            styles.squareCardValue,
                            { color: pagePalette.textPrimary },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.68}
                        >
                          {formatReportAmount(
                            data.balanceSummary.currentBalance,
                            data.targetCurrency,
                          )}
                        </Text>
                        <Text
                          style={[
                            styles.cardMetaDelta,
                            { color: balanceDeltaColor },
                          ]}
                          numberOfLines={1}
                        >
                          {balanceDeltaText}
                        </Text>
                      </View>

                      {data.selectedAccountId === null &&
                      topBalanceAccounts.length > 0 ? (
                        <View style={styles.topCategoriesCol}>
                          {topBalanceAccounts.map(acc => (
                            <View key={acc.key} style={styles.topCatRow}>
                              <View
                                style={[
                                  styles.topCatDot,
                                  { backgroundColor: acc.resolvedColor },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.topCatLabel,
                                  { color: pagePalette.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {acc.label}
                              </Text>
                              <Text
                                style={[
                                  styles.topCatPercent,
                                  { color: pagePalette.textSecondary },
                                ]}
                              >
                                {` · ${acc.percent}%`}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <View style={styles.topCategoriesCol}>
                          <Text
                            style={[
                              styles.topCatLabel,
                              { color: pagePalette.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {`Начало · ${formatReportAmount(
                              data.balanceSummary.startBalance,
                              data.targetCurrency,
                            )}`}
                          </Text>
                          <Text
                            style={[
                              styles.topCatLabel,
                              { color: pagePalette.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {`Макс · ${formatReportAmount(
                              data.balanceSummary.maxBalance,
                              data.targetCurrency,
                            )}`}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.cardChartSide}>
                      {balanceChartKind === 'bar' ? (
                        <OverviewBarPreview
                          buckets={data.buckets}
                          mode="balance"
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      ) : balanceChartKind === 'donut' ? (
                        <OverviewDonutPreview
                          segments={balanceDonutSegments}
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      ) : (
                        <OverviewLinePreview
                          series={data.balanceSummary.line}
                          width={rectChartWidth}
                          height={rectChartHeight}
                          color={balanceAccentColor}
                        />
                      )}
                    </View>
                  </View>
                </SurfaceCard>
              </Pressable>

              {/* Currencies Rectangle Card */}
              <Pressable
                onPress={() => openDetail('currencies')}
                accessibilityRole="button"
                accessibilityLabel="Открыть отчёт по валютам"
                style={({ pressed }) => pressed && styles.cardPressed}
              >
                <SurfaceCard
                  variant="solid"
                  contentStyle={[
                    styles.rectCardContent,
                    { height: squareCardSize },
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View
                      style={[
                        styles.cardMetricCol,
                        { height: rectChartHeight },
                      ]}
                    >
                      <View>
                        <Text
                          style={[
                            styles.cardLabel,
                            { color: pagePalette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          Валюты
                        </Text>
                        <Text
                          style={[
                            styles.squareCardValue,
                            { color: pagePalette.textPrimary },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.68}
                        >
                          {formatReportAmount(
                            data.currencySummary.totalBalance,
                            data.targetCurrency,
                          )}
                        </Text>
                        <Text
                          style={[
                            styles.cardMetaSubtle,
                            { color: pagePalette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {`${formatCurrenciesCountRu(data.currencySummary.currencyCount)} · ${formatAccountsCountRu(data.currencySummary.accountCount)}`}
                        </Text>
                      </View>

                      {topCurrencies.length > 0 ? (
                        <View style={styles.topCategoriesCol}>
                          {topCurrencies.map(curr => (
                            <View key={curr.key} style={styles.topCatRow}>
                              <View
                                style={[
                                  styles.topCatDot,
                                  { backgroundColor: curr.resolvedColor },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.topCatLabel,
                                  { color: pagePalette.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {curr.code}
                              </Text>
                              <Text
                                style={[
                                  styles.topCatPercent,
                                  { color: pagePalette.textSecondary },
                                ]}
                              >
                                {` · ${curr.percent}%`}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.cardChartSide}>
                      {currenciesChartKind === 'bar' ? (
                        <OverviewBarPreview
                          buckets={data.currencySummary.currencyBuckets}
                          mode="balance"
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      ) : currenciesChartKind === 'line' ? (
                        <OverviewMultiLinePreview
                          lines={data.currencySummary.balanceLines}
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      ) : (
                        <OverviewDonutPreview
                          segments={currencyDonutSegments}
                          width={rectChartWidth}
                          height={rectChartHeight}
                        />
                      )}
                    </View>
                  </View>
                </SurfaceCard>
              </Pressable>
            </View>
          )}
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
                tint={
                  colors.isDark
                    ? 'systemChromeMaterialDark'
                    : 'systemChromeMaterialLight'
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
          <Text
            style={[styles.compactTitle, { color: pagePalette.textPrimary }]}
          >
            Аналитика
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
          <ReportAccountSelector
            variant="chip"
            accounts={data.accounts}
            selectedAccountId={data.selectedAccountId}
            onSelect={setSelectedAccountId}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 0,
  },
  largeTitleWrap: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    transformOrigin: 'left center',
    marginBottom: 10,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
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
    paddingHorizontal: Platform.OS === 'ios' ? 0 : 120,
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  androidHeaderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  periodWrap: {
    marginBottom: 12,
  },
  bodyPad: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  cardsStack: {
    gap: SQUARE_GAP,
  },
  squareCardsRow: {
    flexDirection: 'row',
    gap: SQUARE_GAP,
  },
  squareCardPressable: {
    flex: 1,
    minWidth: 0,
  },
  squareCardContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  squareCardHeader: {
    minWidth: 0,
  },
  squareCardValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  squareCardChart: {
    alignItems: 'center',
  },
  rectCardContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    overflow: 'hidden',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardMetricCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
  },
  topCategoriesCol: {
    gap: 3,
  },
  topCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  topCatDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 5,
    flexShrink: 0,
  },
  topCatLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  topCatPercent: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  cardLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.08,
  },
  cardChartSide: {
    flexShrink: 0,
  },
  cardMetaSubtle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.08,
    marginTop: 2,
  },
  cardMetaDelta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: -0.1,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  cashflowMiniMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
  },
  cashflowMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
    minWidth: 0,
  },
  cashflowMiniAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  emptyCard: {
    paddingHorizontal: 22,
    paddingVertical: 28,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  emptyCta: {
    width: '100%',
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardPressed: {
    opacity: 0.86,
  },
  pressed: {
    opacity: 0.76,
  },
});

export default ReportsOverviewScreen;
