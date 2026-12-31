import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { encodeOperationModalParam } from '@/entities/operation/navigationPayload';
import { SurfaceCard } from '@/components/SurfaceCard';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { HistoryItem } from '@/utils/operationHelpers';
import { CashflowAmbientGlow } from '../components/CashflowAmbientGlow';
import { ReportBarChart } from '../components/ReportBarChart';
import { ReportBreakdownList } from '../components/ReportBreakdownList';
import {
  ReportCurrencyFilterStrip,
  type CurrencyFilterChipItem,
} from '../components/ReportCurrencyFilterStrip';
import { ReportDonutChart } from '../components/ReportDonutChart';
import {
  ReportAccountSelector,
  ReportChartModeSwitcher,
} from '../components/ReportGlassControls';
import {
  GROUP_BAR_HEIGHT,
  ReportGroupByTabs,
} from '../components/ReportGroupByTabs';
import { ReportLineChart } from '../components/ReportLineChart';
import { ReportMultiLineChart } from '../components/ReportMultiLineChart';
import { ReportPeriodStrip } from '../components/ReportPeriodStrip';
import {
  buildDonutSegments,
  buildReportBreakdown,
  computeBarBucketAverage,
  formatAccountsCountRu,
  formatCurrenciesCountRu,
  formatReportAmount,
  resolveCashflowGlowTone,
  resolveStackSegmentColor,
  toggleCurrencyFilterSelection,
} from '../domain/reportSelectors';
import type {
  ReportBreakdownItem,
  ReportBucketPoint,
  ReportDonutSegment,
  ReportMetric,
} from '../domain/reportTypes';
import { useReportData } from '../hooks/useReportData';
import { useReportFilterStore } from '../store/reportFilterStore';

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const HERO_FADE_START = 12;
const HERO_FADE_END = 56;
const HEADER_REVEAL_START = 28;
const HEADER_REVEAL_END = 64;
const DONUT_HEADER_REVEAL_START = 135;
const DONUT_HEADER_REVEAL_END = 185;

export interface ReportDetailScreenProps {
  metric: ReportMetric;
  periodPathname?: '/report/period' | '/report-period';
}

const HeaderChartModeSwitcher = React.memo(function HeaderChartModeSwitcherInner({
  metric,
  revealProgress,
  onChange,
}: {
  metric: 'expense' | 'income' | 'balance' | 'currencies';
  revealProgress: SharedValue<number>;
  onChange: (kind: 'line' | 'bar' | 'donut') => void;
}) {
  const chartKind = useReportFilterStore(s => s.chartKindByMetric[metric]);
  const [isHidden, setIsHidden] = useState(false);

  useAnimatedReaction(
    () => revealProgress.value > 0.65,
    (next, prev) => {
      if (next !== prev) {
        scheduleOnRN(setIsHidden, next);
      }
    },
    [revealProgress],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      revealProgress.value,
      [0, 0.75],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          revealProgress.value,
          [0, 0.75],
          [1, 0.92],
          Extrapolation.CLAMP,
        ),
      },
      {
        translateY: interpolate(
          revealProgress.value,
          [0, 0.75],
          [0, -4],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  return (
    <Animated.View
      pointerEvents={isHidden ? 'none' : 'auto'}
      style={animatedStyle}
    >
      <ReportChartModeSwitcher value={chartKind} onChange={onChange} />
    </Animated.View>
  );
});

const AndroidAnimatedHeaderTitle = React.memo(
  function AndroidAnimatedHeaderTitleInner({
    progress,
    amountText,
    subtitleText,
    textPrimary,
    textSecondary,
  }: {
    progress: SharedValue<number>;
    amountText: string;
    subtitleText: string;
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
          {amountText}
        </Text>
        <Text
          style={[styles.compactSubtitle, { color: textSecondary }]}
          numberOfLines={1}
        >
          {subtitleText}
        </Text>
      </Animated.View>
    );
  },
);

export function ReportDetailScreen({
  metric,
  periodPathname = '/report/period',
}: ReportDetailScreenProps) {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const isDark = colors.isDark;

  const data = useReportData();
  const chartKind = useReportFilterStore(s =>
    metric === 'cashflow' ? 'bar' : s.chartKindByMetric[metric],
  );
  const groupBy = useReportFilterStore(s => s.groupBy);
  const hydrateChartKinds = useReportFilterStore(s => s.hydrateChartKinds);
  const setSelectedAccountId = useReportFilterStore(s => s.setSelectedAccountId);
  const setPeriodPreset = useReportFilterStore(s => s.setPeriodPreset);
  const setChartKind = useReportFilterStore(s => s.setChartKind);
  const setGroupBy = useReportFilterStore(s => s.setGroupBy);

  useEffect(() => {
    void hydrateChartKinds();
  }, [hydrateChartKinds]);

  const [selectedBreakdownKey, setSelectedBreakdownKey] = useState<string | null>(
    null,
  );
  const [selectedCashflowDirection, setSelectedCashflowDirection] = useState<
    'income' | 'expense' | null
  >(null);
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);
  const [currencyViewMode, setCurrencyViewMode] = useState<
    'balance' | 'expense' | 'income'
  >('balance');
  const [selectedCurrencyCodes, setSelectedCurrencyCodes] = useState<
    string[] | null
  >(null);
  const [isScreenFocused, setIsScreenFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => {
        setIsScreenFocused(false);
      };
    }, []),
  );

  useEffect(() => {
    setSelectedBucketKey(null);
    setSelectedBreakdownKey(null);
    setSelectedCashflowDirection(null);
  }, [data.periodPreset, data.periodRange.startMs, data.periodRange.endMs]);

  const isCashflow = metric === 'cashflow';
  const isBalance = metric === 'balance';
  const isCurrencies = metric === 'currencies';
  const metricLabel =
    metric === 'expense'
      ? 'Расходы'
      : metric === 'income'
        ? 'Доходы'
        : metric === 'balance'
          ? 'Баланс'
          : metric === 'currencies'
            ? 'Валюты'
            : 'Чистый денежный поток';

  const balanceAccentColor = isDark ? '#60A5FA' : '#2563EB';

  const activeCurrencyBreakdown = useMemo(
    () =>
      currencyViewMode === 'balance'
        ? data.currencySummary.breakdown
        : currencyViewMode === 'income'
          ? data.currencySummary.incomeBreakdown
          : data.currencySummary.expenseBreakdown,
    [
      currencyViewMode,
      data.currencySummary.breakdown,
      data.currencySummary.expenseBreakdown,
      data.currencySummary.incomeBreakdown,
    ],
  );

  const currencyFilterItems = useMemo<CurrencyFilterChipItem[]>(
    () =>
      activeCurrencyBreakdown.map((item, idx) => {
        const code = (item.currencyCode || item.label).toUpperCase();
        return {
          code,
          label: item.currencyCode || item.label,
          color: item.color ?? resolveStackSegmentColor(code, idx),
        };
      }),
    [activeCurrencyBreakdown],
  );

  const currencyColorByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of currencyFilterItems) {
      map.set(item.code, item.color);
    }
    return map;
  }, [currencyFilterItems]);

  const effectiveSelectedCurrencyCodes = useMemo<string[] | null>(() => {
    if (selectedCurrencyCodes === null) return null;
    const validCodes = new Set(currencyFilterItems.map(item => item.code));
    const filtered = selectedCurrencyCodes
      .map(code => code.trim().toUpperCase())
      .filter(code => validCodes.has(code));
    if (
      filtered.length === 0 ||
      filtered.length >= currencyFilterItems.length
    ) {
      return null;
    }
    return filtered;
  }, [currencyFilterItems, selectedCurrencyCodes]);

  const handleToggleCurrencyFilter = useCallback(
    (code: string) => {
      const allCodes = currencyFilterItems.map(item => item.code);
      setSelectedCurrencyCodes(prev =>
        toggleCurrencyFilterSelection(prev, code, allCodes),
      );
      setSelectedBreakdownKey(null);
    },
    [currencyFilterItems],
  );

  const activeCurrencyBuckets = useMemo(
    () =>
      currencyViewMode === 'balance'
        ? data.currencySummary.currencyBuckets
        : currencyViewMode === 'income'
          ? data.currencySummary.incomeCurrencyBuckets
          : data.currencySummary.expenseCurrencyBuckets,
    [
      currencyViewMode,
      data.currencySummary.currencyBuckets,
      data.currencySummary.expenseCurrencyBuckets,
      data.currencySummary.incomeCurrencyBuckets,
    ],
  );

  const filteredCurrencyBuckets = useMemo(() => {
    if (effectiveSelectedCurrencyCodes === null) {
      return activeCurrencyBuckets;
    }
    const selectedSet = new Set(effectiveSelectedCurrencyCodes);
    return activeCurrencyBuckets.map(bucket => {
      const filteredSegments = (bucket.stackSegments ?? []).filter(seg =>
        selectedSet.has(seg.key.toUpperCase()),
      );
      const filteredTotal = filteredSegments.reduce(
        (sum, seg) => sum + seg.amount,
        0,
      );
      return {
        ...bucket,
        stackSegments: filteredSegments,
        closingBalance:
          currencyViewMode === 'balance'
            ? filteredTotal
            : bucket.closingBalance,
        income: currencyViewMode === 'income' ? filteredTotal : bucket.income,
        expense:
          currencyViewMode === 'expense' ? filteredTotal : bucket.expense,
        net: filteredTotal,
      };
    });
  }, [activeCurrencyBuckets, currencyViewMode, effectiveSelectedCurrencyCodes]);

  const filteredCurrencyLines = useMemo(() => {
    const rawLines =
      currencyViewMode === 'balance'
        ? data.currencySummary.balanceLines
        : currencyViewMode === 'income'
          ? data.currencySummary.incomeLines
          : data.currencySummary.expenseLines;
    const withStableColors = rawLines.map(line => {
      const code = line.label.toUpperCase();
      return {
        ...line,
        color: line.color ?? currencyColorByCode.get(code) ?? null,
      };
    });
    if (effectiveSelectedCurrencyCodes === null) {
      return withStableColors;
    }
    const selectedSet = new Set(effectiveSelectedCurrencyCodes);
    return withStableColors.filter(line =>
      selectedSet.has(line.label.toUpperCase()),
    );
  }, [
    currencyColorByCode,
    currencyViewMode,
    data.currencySummary.balanceLines,
    data.currencySummary.expenseLines,
    data.currencySummary.incomeLines,
    effectiveSelectedCurrencyCodes,
  ]);

  const activeBucket = useMemo<ReportBucketPoint | null>(() => {
    if (!selectedBucketKey) return null;
    const pool =
      isCurrencies && chartKind === 'bar'
        ? filteredCurrencyBuckets
        : data.buckets;
    return pool.find(b => b.key === selectedBucketKey) ?? null;
  }, [
    chartKind,
    data.buckets,
    filteredCurrencyBuckets,
    isCurrencies,
    selectedBucketKey,
  ]);

  const displayedIncome = activeBucket ? activeBucket.income : data.totalIncome;
  const displayedExpense = activeBucket
    ? activeBucket.expense
    : data.totalExpense;
  const displayedNet = activeBucket ? activeBucket.net : data.netCashFlow;
  const displayedRangeLabel = activeBucket
    ? activeBucket.rangeLabel
    : data.periodSubtitle;

  const scopedOps = useMemo(() => {
    if (isCashflow || isBalance) {
      return activeBucket ? activeBucket.operations : data.filteredOps;
    }
    const base = metric === 'income' ? data.incomeOps : data.expenseOps;
    if (!activeBucket || chartKind !== 'bar') return base;
    return base.filter(
      op =>
        op.timestamp >= activeBucket.startMs &&
        op.timestamp <= activeBucket.endMs,
    );
  }, [
    activeBucket,
    chartKind,
    data.expenseOps,
    data.filteredOps,
    data.incomeOps,
    isBalance,
    isCashflow,
    metric,
  ]);

  const currencyModeTotal = useMemo(
    () =>
      currencyViewMode === 'balance'
        ? data.currencySummary.totalBalance
        : activeCurrencyBreakdown.reduce((sum, item) => sum + item.amount, 0),
    [
      activeCurrencyBreakdown,
      currencyViewMode,
      data.currencySummary.totalBalance,
    ],
  );

  const currencyDominant = useMemo(() => {
    const pos = activeCurrencyBreakdown.filter(item => item.amount > 0.004);
    const first = pos[0] ?? activeCurrencyBreakdown[0] ?? null;
    if (!first) return { code: '—', percent: 0, othersPercent: 0 };
    const othersPercent = Math.max(0, 100 - first.percent);
    return {
      code: first.currencyCode || first.label,
      percent: first.percent,
      othersPercent,
    };
  }, [activeCurrencyBreakdown]);

  const singleDisplayedTotal = useMemo(() => {
    if (isCashflow) return displayedNet;
    if (isBalance) {
      if (activeBucket && chartKind === 'bar') {
        return activeBucket.closingBalance ?? data.balanceSummary.currentBalance;
      }
      if (chartKind === 'donut') {
        return Math.max(0, data.balanceSummary.currentBalance);
      }
      return data.balanceSummary.endBalance;
    }
    if (isCurrencies) {
      if (activeBucket && chartKind === 'bar') {
        if (currencyViewMode === 'balance') {
          return activeBucket.closingBalance ?? data.currencySummary.totalBalance;
        }
        return currencyViewMode === 'income'
          ? activeBucket.income
          : activeBucket.expense;
      }
      const baseTotal =
        effectiveSelectedCurrencyCodes !== null
          ? activeCurrencyBreakdown.reduce((sum, item) => {
              const code = (item.currencyCode || item.label).toUpperCase();
              return effectiveSelectedCurrencyCodes.includes(code)
                ? sum + item.amount
                : sum;
            }, 0)
          : currencyModeTotal;
      return chartKind === 'donut' ? Math.max(0, baseTotal) : baseTotal;
    }
    return scopedOps.reduce((sum, op) => sum + op.amount, 0);
  }, [
    activeBucket,
    activeCurrencyBreakdown,
    chartKind,
    currencyModeTotal,
    currencyViewMode,
    data.balanceSummary.currentBalance,
    data.balanceSummary.endBalance,
    data.currencySummary.totalBalance,
    displayedNet,
    effectiveSelectedCurrencyCodes,
    isBalance,
    isCashflow,
    isCurrencies,
    scopedOps,
  ]);

  const barAverage = useMemo(
    () =>
      !isCashflow && !isBalance && !isCurrencies && chartKind === 'bar'
        ? computeBarBucketAverage(data.buckets, metric)
        : null,
    [chartKind, data.buckets, isBalance, isCashflow, isCurrencies, metric],
  );
  const showBarAverage = Boolean(barAverage && barAverage.average > 0.004);
  const avgAccentColor = isDark ? '#5B9BFF' : '#2563EB';

  const breakdownItems = useMemo(() => {
    if (isCashflow) return [];
    if (isBalance) return data.balanceSummary.accountBreakdown;
    if (isCurrencies) return activeCurrencyBreakdown;
    return buildReportBreakdown(scopedOps, groupBy, data.accountsById);
  }, [
    activeCurrencyBreakdown,
    data.accountsById,
    data.balanceSummary.accountBreakdown,
    groupBy,
    isBalance,
    isCashflow,
    isCurrencies,
    scopedOps,
  ]);

  const donutSegments = useMemo(() => {
    if (isCashflow || chartKind !== 'donut') return [];
    if (isBalance) {
      return buildDonutSegments(
        breakdownItems.filter(item => item.amount > 0.004),
      );
    }
    if (isCurrencies) {
      const selectedSet =
        effectiveSelectedCurrencyCodes !== null
          ? new Set(effectiveSelectedCurrencyCodes)
          : null;
      const filtered = breakdownItems
        .filter(item => {
          if (item.amount <= 0.004) return false;
          if (!selectedSet) return true;
          const code = (item.currencyCode || item.label).toUpperCase();
          return selectedSet.has(code);
        })
        .map(item => {
          const code = (item.currencyCode || item.label).toUpperCase();
          return {
            ...item,
            color: item.color ?? currencyColorByCode.get(code) ?? null,
          };
        });
      return buildDonutSegments(filtered);
    }
    return buildDonutSegments(breakdownItems);
  }, [
    breakdownItems,
    chartKind,
    currencyColorByCode,
    effectiveSelectedCurrencyCodes,
    isBalance,
    isCashflow,
    isCurrencies,
  ]);

  const cashflowIncomeBreakdown = useMemo(
    () =>
      isCashflow
        ? buildReportBreakdown(
            scopedOps.filter(op => op.direction === 'income'),
            'category',
            data.accountsById,
          )
        : [],
    [data.accountsById, isCashflow, scopedOps],
  );

  const cashflowExpenseBreakdown = useMemo(
    () =>
      isCashflow
        ? buildReportBreakdown(
            scopedOps.filter(op => op.direction === 'expense'),
            'category',
            data.accountsById,
          )
        : [],
    [data.accountsById, isCashflow, scopedOps],
  );

  const selectedBreakdownItem = useMemo<ReportBreakdownItem | null>(() => {
    if (!selectedBreakdownKey) return null;
    if (isCashflow) {
      if (selectedCashflowDirection === 'income') {
        return (
          cashflowIncomeBreakdown.find(i => i.key === selectedBreakdownKey) ??
          null
        );
      }
      if (selectedCashflowDirection === 'expense') {
        return (
          cashflowExpenseBreakdown.find(i => i.key === selectedBreakdownKey) ??
          null
        );
      }
      return null;
    }
    const segMatch = donutSegments.find(s => s.key === selectedBreakdownKey);
    if (segMatch) return segMatch.item;
    return breakdownItems.find(i => i.key === selectedBreakdownKey) ?? null;
  }, [
    breakdownItems,
    cashflowExpenseBreakdown,
    cashflowIncomeBreakdown,
    donutSegments,
    isCashflow,
    selectedBreakdownKey,
    selectedCashflowDirection,
  ]);

  const handleOpenOperation = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/transactions/new',
        params: {
          operation: encodeOperationModalParam(item, data.accountsById),
          edit: '1',
        },
      });
    },
    [data.accountsById, router],
  );

  const handleClearSelection = useCallback(() => {
    setSelectedBreakdownKey(null);
    setSelectedCashflowDirection(null);
  }, []);

  const handleSelectDonutSegment = useCallback(
    (segment: ReportDonutSegment | null) => {
      setSelectedBreakdownKey(segment ? segment.key : null);
    },
    [],
  );

  const handleChangePeriod = useCallback(
    (preset: '1w' | '1m' | '6m' | '1y' | 'max') => {
      setPeriodPreset(preset);
      setSelectedBucketKey(null);
      setSelectedBreakdownKey(null);
      setSelectedCashflowDirection(null);
    },
    [setPeriodPreset],
  );

  const handleChangeChartKind = useCallback(
    (kind: 'line' | 'bar' | 'donut') => {
      if (metric === 'cashflow') return;
      setChartKind(metric, kind);
      setSelectedBucketKey(null);
      setSelectedBreakdownKey(null);
    },
    [metric, setChartKind],
  );

  const handleChangeGroupBy = useCallback(
    (nextGroup: typeof groupBy) => {
      setGroupBy(nextGroup);
      setSelectedBreakdownKey(null);
    },
    [setGroupBy],
  );

  const handleSelectBucket = useCallback(
    (bucket: ReportBucketPoint | null) => {
      setSelectedBucketKey(bucket ? bucket.key : null);
      setSelectedBreakdownKey(null);
      setSelectedCashflowDirection(null);
    },
    [],
  );

  const isDonutMode = !isCashflow && chartKind === 'donut';
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const headerFeatherHeight = headerHeight + 40;

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);
  const revealStartSV = useSharedValue(
    isDonutMode ? DONUT_HEADER_REVEAL_START : HEADER_REVEAL_START,
  );
  const revealEndSV = useSharedValue(
    isDonutMode ? DONUT_HEADER_REVEAL_END : HEADER_REVEAL_END,
  );

  useEffect(() => {
    const start = isDonutMode ? DONUT_HEADER_REVEAL_START : HEADER_REVEAL_START;
    const end = isDonutMode ? DONUT_HEADER_REVEAL_END : HEADER_REVEAL_END;
    revealStartSV.value = start;
    revealEndSV.value = end;
    unifiedRevealProgress.value = interpolate(
      scrollY.value,
      [start, end],
      [0, 1],
      Extrapolation.CLAMP,
    );
  }, [isDonutMode, revealEndSV, revealStartSV, scrollY, unifiedRevealProgress]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      unifiedRevealProgress.value = interpolate(
        y,
        [revealStartSV.value, revealEndSV.value],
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

  const compactAmountValue =
    isDonutMode && selectedBreakdownItem
      ? selectedBreakdownItem.amount
      : singleDisplayedTotal;
  const compactAmountText = formatReportAmount(
    compactAmountValue,
    data.targetCurrency,
    { signed: isCashflow },
  );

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

  const iosHeaderOptions = useMemo(() => {
    if (isCashflow) {
      return {
        title: '',
        unstable_headerRightItems: () => [],
      };
    }

    return {
      title: '',
      unstable_headerRightItems: () => [
        {
          type: 'custom' as const,
          element: (
            <HeaderChartModeSwitcher
              metric={metric}
              revealProgress={unifiedRevealProgress}
              onChange={handleChangeChartKind}
            />
          ),
          hidesSharedBackground: true,
        },
      ],
    };
  }, [handleChangeChartKind, isCashflow, metric, unifiedRevealProgress]);

  const headerOptions = useMemo(() => {
    if (Platform.OS === 'ios') {
      return iosHeaderOptions;
    }

    return {
      title: '',
      headerTitle: () => (
        <AndroidAnimatedHeaderTitle
          progress={unifiedRevealProgress}
          amountText={compactAmountText}
          subtitleText={metricLabel}
          textPrimary={pagePalette.textPrimary}
          textSecondary={pagePalette.textSecondary}
        />
      ),
      headerRight: isCashflow
        ? undefined
        : () => (
            <View style={styles.androidHeaderRight}>
              <HeaderChartModeSwitcher
                metric={metric}
                revealProgress={unifiedRevealProgress}
                onChange={handleChangeChartKind}
              />
            </View>
          ),
    };
  }, [
    compactAmountText,
    handleChangeChartKind,
    iosHeaderOptions,
    isCashflow,
    metric,
    metricLabel,
    pagePalette.textPrimary,
    pagePalette.textSecondary,
    unifiedRevealProgress,
  ]);

  const ambientColors = useMemo<[string, string, string]>(() => {
    if (isDonutMode) {
      return isDark
        ? [
            'rgba(38, 44, 56, 0.28)',
            'rgba(20, 24, 32, 0.10)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(203, 213, 225, 0.26)',
            'rgba(203, 213, 225, 0.10)',
            'rgba(245, 246, 250, 0)',
          ];
    }

    if (metric === 'income') {
      return isDark
        ? [
            'rgba(22, 112, 76, 0.44)',
            'rgba(16, 62, 44, 0.20)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(34, 197, 94, 0.16)',
            'rgba(34, 197, 94, 0.06)',
            'rgba(245, 246, 250, 0)',
          ];
    }

    if (metric === 'balance') {
      return isDark
        ? [
            'rgba(37, 99, 235, 0.36)',
            'rgba(24, 52, 118, 0.16)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(59, 130, 246, 0.14)',
            'rgba(59, 130, 246, 0.05)',
            'rgba(245, 246, 250, 0)',
          ];
    }

    return isDark
      ? [
          'rgba(78, 86, 104, 0.48)',
          'rgba(44, 50, 62, 0.24)',
          'rgba(0, 0, 0, 0)',
        ]
      : [
          'rgba(203, 213, 225, 0.28)',
          'rgba(203, 213, 225, 0.10)',
          'rgba(245, 246, 250, 0)',
        ];
  }, [isDark, isDonutMode, metric]);

  const cashflowTone = resolveCashflowGlowTone(displayedNet);
  const ambientBackdropHeight = insets.top + (isDonutMode ? 360 : 470);

  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(insets.bottom + 16, 28)
      : Math.max(insets.bottom, 20) + 12;

  const accountName = data.selectedAccount?.name || 'Все счета';
  const lineSeries =
    metric === 'balance' ||
    (metric === 'currencies' && currencyViewMode === 'balance')
      ? data.balanceSummary.line
      : metric === 'income'
        ? data.incomeLine
        : data.expenseLine;
  const currencySubtitle =
    currencyViewMode === 'balance'
      ? `${formatCurrenciesCountRu(data.currencySummary.currencyCount)} · ${formatAccountsCountRu(data.currencySummary.accountCount)}`
      : `${formatCurrenciesCountRu(activeCurrencyBreakdown.length)} · ${displayedRangeLabel}`;
  const activeBalanceDelta =
    activeBucket && chartKind === 'bar'
      ? activeBucket.net
      : data.balanceSummary.periodDelta;
  const activeBalanceDeltaPercent =
    activeBucket && chartKind === 'bar'
      ? null
      : data.balanceSummary.periodDeltaPercent;
  const balanceDeltaColor =
    activeBalanceDelta > 0.004
      ? '#22C55E'
      : activeBalanceDelta < -0.004
        ? '#FF4D5E'
        : pagePalette.textSecondary;
  const balanceDeltaLabel = `${formatReportAmount(
    activeBalanceDelta,
    data.targetCurrency,
    { signed: true },
  )}${
    activeBalanceDeltaPercent !== null
      ? ` (${activeBalanceDeltaPercent >= 0 ? '+' : ''}${activeBalanceDeltaPercent}%)`
      : ''
  }`;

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
        {isCashflow ? (
          <CashflowAmbientGlow
            tone={cashflowTone}
            height={ambientBackdropHeight}
            isDark={isDark}
            animateShimmer={isScreenFocused}
          />
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={ambientColors}
            locations={[0, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
        )}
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
            paddingTop:
              Platform.OS === 'ios'
                ? isDonutMode
                  ? headerHeight + 10
                  : headerHeight + 14
                : isDonutMode
                  ? 10
                  : 22,
            paddingBottom: scrollBottomPadding,
          },
        ]}
      >
        {/* Metric summary header (hidden above Donut since Donut displays it in the center) */}
        {isCashflow || chartKind !== 'donut' ? (
          <Animated.View style={[styles.heroHeader, heroHeaderAnimatedStyle]}>
            <ReportAccountSelector
              prefix={metricLabel}
              accounts={data.accounts}
              selectedAccountId={data.selectedAccountId}
              onSelect={id => {
                setSelectedAccountId(id);
                setSelectedBucketKey(null);
                setSelectedBreakdownKey(null);
                setSelectedCashflowDirection(null);
              }}
            />

            <Text
              style={[styles.heroAmount, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {formatReportAmount(singleDisplayedTotal, data.targetCurrency, {
                signed: isCashflow,
              })}
            </Text>

            {isCashflow ? (
              <View style={styles.cashflowMetaRow}>
                <View style={styles.cashflowDotItem}>
                  <Ionicons name="add-circle" size={14} color="#22C55E" />
                  <Text style={styles.cashflowIncomeText}>
                    {formatReportAmount(displayedIncome, data.targetCurrency)}
                  </Text>
                </View>
                <View style={styles.cashflowDotItem}>
                  <Ionicons name="remove-circle" size={14} color="#FF4D5E" />
                  <Text style={styles.cashflowExpenseText}>
                    {formatReportAmount(displayedExpense, data.targetCurrency)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.heroSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {`· ${displayedRangeLabel}`}
                </Text>
              </View>
            ) : isBalance ? (
              <View style={styles.averageMetaRow}>
                <Text
                  style={[styles.averageText, { color: balanceDeltaColor }]}
                  numberOfLines={1}
                >
                  {balanceDeltaLabel}
                </Text>
                <Text
                  style={[
                    styles.heroSubtitle,
                    styles.heroSubtitleFlex,
                    { color: pagePalette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {`· ${displayedRangeLabel}`}
                </Text>
              </View>
            ) : isCurrencies ? (
              <Text
                style={[
                  styles.heroSubtitle,
                  { color: pagePalette.textSecondary },
                ]}
                numberOfLines={1}
              >
                {currencySubtitle}
              </Text>
            ) : showBarAverage && barAverage ? (
              <View style={styles.averageMetaRow}>
                <Ionicons
                  name="stats-chart"
                  size={12}
                  color={avgAccentColor}
                />
                <Text
                  style={[styles.averageText, { color: avgAccentColor }]}
                  numberOfLines={1}
                >
                  {`В среднем ${formatReportAmount(barAverage.average, data.targetCurrency)} ${barAverage.unitLabel}`}
                </Text>
                <Text
                  style={[
                    styles.heroSubtitle,
                    styles.heroSubtitleFlex,
                    { color: pagePalette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {`· ${displayedRangeLabel}`}
                </Text>
              </View>
            ) : (
              <Text
                style={[
                  styles.heroSubtitle,
                  { color: pagePalette.textSecondary },
                ]}
                numberOfLines={1}
              >
                {displayedRangeLabel}
              </Text>
            )}
          </Animated.View>
        ) : null}

        {/* Primary visualization */}
        <View
          style={
            isCashflow || chartKind !== 'donut'
              ? styles.chartWrapFullBleed
              : styles.chartWrap
          }
        >
          {isCashflow ? (
            <ReportBarChart
              buckets={data.buckets}
              mode="cashflow"
              selectedBucketKey={selectedBucketKey}
              onSelectBucket={handleSelectBucket}
              currencyCode={data.targetCurrency}
            />
          ) : chartKind === 'line' ? (
            isCurrencies ? (
              <ReportMultiLineChart
                lines={filteredCurrencyLines}
                currencyCode={data.targetCurrency}
              />
            ) : (
              <ReportLineChart
                series={lineSeries}
                metricLabel={metricLabel}
                currencyCode={data.targetCurrency}
                accentColor={isBalance ? balanceAccentColor : undefined}
              />
            )
          ) : chartKind === 'bar' ? (
            <ReportBarChart
              buckets={isCurrencies ? filteredCurrencyBuckets : data.buckets}
              mode={isCurrencies ? currencyViewMode : isBalance ? 'balance' : metric}
              selectedBucketKey={selectedBucketKey}
              onSelectBucket={handleSelectBucket}
              currencyCode={data.targetCurrency}
              averageValue={
                showBarAverage && barAverage ? barAverage.average : null
              }
            />
          ) : (
            <ReportDonutChart
              segments={donutSegments}
              selectedKey={selectedBreakdownKey}
              onSelectSegment={handleSelectDonutSegment}
              totalAmount={singleDisplayedTotal}
              currencyCode={data.targetCurrency}
              headerText={`${metricLabel} · ${accountName}`}
              periodSubtitle={
                isBalance
                  ? 'Распределение по счетам'
                  : isCurrencies
                    ? currencyViewMode === 'balance'
                      ? 'Баланс по валютам'
                      : currencyViewMode === 'income'
                        ? `Доходы по валютам · ${data.periodSubtitle}`
                        : `Расходы по валютам · ${data.periodSubtitle}`
                    : data.periodSubtitle
              }
            />
          )}
        </View>

        {isCurrencies && currencyFilterItems.length > 0 ? (
          <View style={styles.currencyFilterWrap}>
            <ReportCurrencyFilterStrip
              items={currencyFilterItems}
              selectedCodes={effectiveSelectedCurrencyCodes}
              onToggleCode={handleToggleCurrencyFilter}
            />
          </View>
        ) : null}

        {/* Full-bleed gliding Liquid Glass period capsule strip */}
        <View style={styles.periodWrap}>
          <ReportPeriodStrip
            value={data.periodPreset}
            onChange={handleChangePeriod}
            onOpenCalendar={() => router.push(periodPathname)}
          />
        </View>

        {/* Breakdown / Drill-down content */}
        {isCashflow ? (
          selectedBreakdownItem && selectedCashflowDirection ? (
            <View style={styles.sectionBlock}>
              <ReportBreakdownList
                items={[]}
                groupBy="category"
                currencyCode={data.targetCurrency}
                direction={selectedCashflowDirection}
                accountsById={data.accountsById}
                selectedItem={selectedBreakdownItem}
                onClearSelection={handleClearSelection}
                onPressOperation={handleOpenOperation}
              />
            </View>
          ) : (
            <View style={styles.cashflowSections}>
              {cashflowIncomeBreakdown.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      Поступления
                    </Text>
                    <Text
                      style={[
                        styles.sectionTotal,
                        { color: pagePalette.textSecondary },
                      ]}
                    >
                      {formatReportAmount(
                        displayedIncome,
                        data.targetCurrency,
                        { signed: true },
                      )}
                    </Text>
                  </View>
                  <ReportBreakdownList
                    items={cashflowIncomeBreakdown}
                    groupBy="category"
                    currencyCode={data.targetCurrency}
                    direction="income"
                    accountsById={data.accountsById}
                    onSelectItem={item => {
                      setSelectedCashflowDirection('income');
                      setSelectedBreakdownKey(item.key);
                    }}
                    onPressOperation={handleOpenOperation}
                  />
                </View>
              ) : null}

              {cashflowExpenseBreakdown.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      Расходы
                    </Text>
                    <Text
                      style={[
                        styles.sectionTotal,
                        { color: pagePalette.textSecondary },
                      ]}
                    >
                      {formatReportAmount(
                        displayedExpense,
                        data.targetCurrency,
                        { forceMinus: true },
                      )}
                    </Text>
                  </View>
                  <ReportBreakdownList
                    items={cashflowExpenseBreakdown}
                    groupBy="category"
                    currencyCode={data.targetCurrency}
                    direction="expense"
                    accountsById={data.accountsById}
                    onSelectItem={item => {
                      setSelectedCashflowDirection('expense');
                      setSelectedBreakdownKey(item.key);
                    }}
                    onPressOperation={handleOpenOperation}
                  />
                </View>
              ) : null}

              {cashflowIncomeBreakdown.length === 0 &&
              cashflowExpenseBreakdown.length === 0 ? (
                <View style={styles.sectionBlock}>
                  <ReportBreakdownList
                    items={[]}
                    groupBy="category"
                    currencyCode={data.targetCurrency}
                    direction="expense"
                    accountsById={data.accountsById}
                    onPressOperation={handleOpenOperation}
                  />
                </View>
              ) : null}
            </View>
          )
        ) : isBalance ? (
          selectedBreakdownItem ? (
            <View style={styles.sectionBlock}>
              <ReportBreakdownList
                items={breakdownItems}
                groupBy="account"
                currencyCode={data.targetCurrency}
                direction="balance"
                coloredIcons={chartKind === 'donut'}
                accountsById={data.accountsById}
                selectedItem={selectedBreakdownItem}
                onClearSelection={handleClearSelection}
                onPressOperation={handleOpenOperation}
              />
            </View>
          ) : (
            <View style={styles.cashflowSections}>
              <View style={styles.sectionBlock}>
                <SurfaceCard
                  variant="solid"
                  contentStyle={styles.balanceStatsRow}
                >
                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Начало
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {formatReportAmount(
                        data.balanceSummary.startBalance,
                        data.targetCurrency,
                      )}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.balanceStatDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />

                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Минимум
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {formatReportAmount(
                        data.balanceSummary.minBalance,
                        data.targetCurrency,
                      )}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.balanceStatDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />

                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Максимум
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {formatReportAmount(
                        data.balanceSummary.maxBalance,
                        data.targetCurrency,
                      )}
                    </Text>
                  </View>
                </SurfaceCard>
              </View>

              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: pagePalette.textPrimary },
                    ]}
                  >
                    {data.selectedAccountId === null ? 'Счета' : 'Счёт'}
                  </Text>
                  <Text
                    style={[
                      styles.sectionTotal,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    {formatReportAmount(
                      data.balanceSummary.currentBalance,
                      data.targetCurrency,
                    )}
                  </Text>
                </View>
                <ReportBreakdownList
                  items={breakdownItems}
                  groupBy="account"
                  currencyCode={data.targetCurrency}
                  direction="balance"
                  coloredIcons={chartKind === 'donut'}
                  accountsById={data.accountsById}
                  onSelectItem={item => setSelectedBreakdownKey(item.key)}
                  onPressOperation={handleOpenOperation}
                  emptyTitle="Нет счетов"
                />
              </View>
            </View>
          )
        ) : isCurrencies ? (
          selectedBreakdownItem ? (
            <View style={styles.sectionBlock}>
              <ReportBreakdownList
                items={breakdownItems}
                groupBy="account"
                currencyCode={data.targetCurrency}
                direction={currencyViewMode}
                coloredIcons
                accountsById={data.accountsById}
                selectedItem={selectedBreakdownItem}
                onClearSelection={handleClearSelection}
                onPressOperation={handleOpenOperation}
              />
            </View>
          ) : (
            <>
              <View style={styles.currencyModeWrap}>
                <NativeSegmentedControl
                  values={['Баланс', 'Расходы', 'Доходы']}
                  selectedIndex={
                    currencyViewMode === 'balance'
                      ? 0
                      : currencyViewMode === 'expense'
                        ? 1
                        : 2
                  }
                  appearance={isDark ? 'dark' : 'light'}
                  onChange={event => {
                    const idx = event.nativeEvent.selectedSegmentIndex;
                    const nextMode =
                      idx === 0 ? 'balance' : idx === 1 ? 'expense' : 'income';
                    if (nextMode === currencyViewMode) return;
                    Haptics.selectionAsync().catch(() => {});
                    setCurrencyViewMode(nextMode);
                    setSelectedBucketKey(null);
                    setSelectedBreakdownKey(null);
                    setSelectedCurrencyCodes(null);
                  }}
                  style={styles.segmentedControl}
                />
              </View>

              <View style={styles.cashflowSections}>

              <View style={styles.sectionBlock}>
                <SurfaceCard
                  variant="solid"
                  contentStyle={styles.balanceStatsRow}
                >
                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Валют
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {String(activeCurrencyBreakdown.length)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.balanceStatDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />

                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Основная
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {currencyDominant.percent > 0
                        ? `${currencyDominant.code} · ${currencyDominant.percent}%`
                        : currencyDominant.code}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.balanceStatDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />

                  <View style={styles.balanceStatCol}>
                    <Text
                      style={[
                        styles.balanceStatLabel,
                        { color: pagePalette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      Прочие
                    </Text>
                    <Text
                      style={[
                        styles.balanceStatValue,
                        { color: pagePalette.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {`${currencyDominant.othersPercent}%`}
                    </Text>
                  </View>
                </SurfaceCard>
              </View>

              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: pagePalette.textPrimary },
                    ]}
                  >
                    {currencyViewMode === 'balance'
                      ? 'Валюты счетов'
                      : currencyViewMode === 'income'
                        ? 'Валюты доходов'
                        : 'Валюты расходов'}
                  </Text>
                  <Text
                    style={[
                      styles.sectionTotal,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    {formatReportAmount(
                      currencyModeTotal,
                      data.targetCurrency,
                      {
                        signed: currencyViewMode === 'income',
                        forceMinus: currencyViewMode === 'expense',
                      },
                    )}
                  </Text>
                </View>
                <ReportBreakdownList
                  items={breakdownItems}
                  groupBy="account"
                  currencyCode={data.targetCurrency}
                  direction={currencyViewMode}
                  coloredIcons
                  accountsById={data.accountsById}
                  onSelectItem={item => setSelectedBreakdownKey(item.key)}
                  onPressOperation={handleOpenOperation}
                  emptyTitle={
                    currencyViewMode === 'balance'
                      ? 'Нет валют'
                      : currencyViewMode === 'income'
                        ? 'Нет доходов'
                        : 'Нет расходов'
                  }
                />
              </View>
            </View>
            </>
          )
        ) : selectedBreakdownItem ? (
          <View style={styles.sectionBlock}>
            <ReportBreakdownList
              items={breakdownItems}
              groupBy={groupBy}
              currencyCode={data.targetCurrency}
              direction={metric === 'income' ? 'income' : 'expense'}
              coloredIcons={chartKind === 'donut'}
              accountsById={data.accountsById}
              selectedItem={selectedBreakdownItem}
              onClearSelection={handleClearSelection}
              onPressOperation={handleOpenOperation}
            />
          </View>
        ) : (
          <>
            <View style={styles.groupTabsWrap}>
              <ReportGroupByTabs
                value={groupBy}
                onChange={handleChangeGroupBy}
              />
            </View>
            <View style={styles.sectionBlock}>
              <ReportBreakdownList
                items={breakdownItems}
                groupBy={groupBy}
                currencyCode={data.targetCurrency}
                direction={metric === 'income' ? 'income' : 'expense'}
                coloredIcons={chartKind === 'donut'}
                accountsById={data.accountsById}
                onSelectItem={item => setSelectedBreakdownKey(item.key)}
                onPressOperation={handleOpenOperation}
              />
            </View>
          </>
        )}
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
                paddingLeft: 64,
                paddingRight: 64,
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
                {compactAmountText}
              </Text>
              <Text
                style={[
                  styles.compactSubtitle,
                  { color: pagePalette.textSecondary },
                ]}
                numberOfLines={1}
              >
                {metricLabel}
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
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 0,
  },
  androidHeaderRight: {
    paddingRight: 8,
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
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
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
  heroHeader: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    marginTop: 12,
    marginBottom: 12,
    gap: 4,
  },
  heroAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  heroSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
  },
  heroSubtitleFlex: {
    flexShrink: 1,
  },
  averageMetaRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 5,
    height: 19,
  },
  averageText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  cashflowMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  cashflowDotItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cashflowIncomeText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
    color: '#22C55E',
    fontVariant: ['tabular-nums'],
  },
  cashflowExpenseText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
    color: '#FF4D5E',
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    paddingHorizontal: 0,
    marginBottom: 10,
  },
  chartWrapFullBleed: {
    paddingHorizontal: 0,
    marginBottom: 10,
  },
  periodWrap: {
    marginBottom: 20,
  },
  currencyFilterWrap: {
    marginBottom: 12,
  },
  groupTabsWrap: {
    marginBottom: 8,
  },
  currencyModeWrap: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    height: GROUP_BAR_HEIGHT,
    justifyContent: 'center',
    marginBottom: 8,
  },
  sectionBlock: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  cashflowSections: {
    gap: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  sectionTotal: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
  },
  balanceStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  balanceStatCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  balanceStatDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  balanceStatLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  balanceStatValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.25,
    fontVariant: ['tabular-nums'],
  },
  segmentedControl: {
    width: '100%',
    height: 36,
  },
});

export default ReportDetailScreen;
