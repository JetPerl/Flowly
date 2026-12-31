import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { useTabScrollToTop } from '@/shared/hooks/useTabScrollToTop';
import Sortable, {
  type SortableGridDragEndCallback,
  type SortableGridRenderItem,
} from 'react-native-sortables';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/auth/AuthContext';
import { useMainCurrency } from '@/currency/CurrencyContext';
import {
  useConverterCurrenciesQuery,
  useCurrenciesQuery,
  useRemoveConverterCurrencyMutation,
  useReorderConverterCurrenciesMutation,
} from '@/entities/currency/queries';
import { useRateHistoryQuery, useRatesQuery } from '@/entities/rates/queries';
import {
  CurrencyPairIcon,
  buildRateHistoryLineSeries,
  convertConverterAmount,
  formatConverterExpression,
  formatConverterValue,
  formatExchangeRate,
  formatRateDeltaPercentOnly,
  resolveDefaultChartPair,
  useConverterStore,
} from '@/features/converter';
import { OverviewLinePreview } from '@/features/reports/components/ReportOverviewMiniCharts';
import {
  AMOUNT_KEYPAD_HEIGHT,
  AmountKeypad,
} from '@/features/transactions/components/AmountKeypad';
import {
  applyCalculatorKey,
  evaluateAmountExpression,
  expressionHasOperator,
  type KeypadKey,
} from '@/features/transactions/domain/amountCalculator';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  ConverterRowsSkeleton,
  getModalSaveAccentColor,
  Skeleton,
  SkeletonGroup,
} from '@/shared/ui';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import {
  getCurrencyName,
  getCurrencySymbol,
} from '@/utils/currency';

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;
const EDIT_TRANSITION_MS = 220;
const EDIT_EASING = Easing.out(Easing.cubic);

interface ConverterCurrencyRowProps {
  code: string;
  displayValue: string;
  isFocused: boolean;
  isEditing: boolean;
  canDelete: boolean;
  loadingValue?: boolean;
  editProgress: SharedValue<number>;
  textMain: string;
  secondaryTextColor: string;
  iconSurface: string;
  dangerColor: string;
  underlineDefaultColor: string;
  underlineActiveColor: string;
  onPress: (code: string) => void;
  onLongPress: (code: string) => void;
  onDelete: (code: string) => void;
}

const ConverterCurrencyRow = memo(function ConverterCurrencyRowInner({
  code,
  displayValue,
  isFocused,
  isEditing,
  canDelete,
  loadingValue = false,
  editProgress,
  textMain,
  secondaryTextColor,
  iconSurface,
  dangerColor,
  underlineDefaultColor,
  underlineActiveColor,
  onPress,
  onLongPress,
  onDelete,
}: ConverterCurrencyRowProps) {
  const name = getCurrencyName(code);
  const symbol = getCurrencySymbol(code);

  const deleteSlotStyle = useAnimatedStyle(() => {
    const p = editProgress.value;
    return {
      opacity: p,
      width: 32 * p,
      overflow: 'hidden',
    };
  });

  const handleWrapStyle = useAnimatedStyle(() => {
    const p = editProgress.value;
    return {
      opacity: p,
      width: 32 * p,
      overflow: 'hidden',
    };
  });

  const handlePress = useCallback(() => {
    if (isEditing) return;
    onPress(code);
  }, [code, isEditing, onPress]);

  const handleLongPress = useCallback(() => {
    if (isEditing) return;
    onLongPress(code);
  }, [code, isEditing, onLongPress]);

  const handleDeletePress = useCallback(() => {
    if (!canDelete) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    onDelete(code);
  }, [canDelete, code, onDelete]);

  return (
    <TouchableOpacity
      activeOpacity={isEditing ? 1 : 0.7}
      onPress={handlePress}
      onLongPress={handleLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${name} (${code}), значение ${displayValue}`}
      accessibilityState={{ selected: isFocused }}
      style={styles.currencyRow}
    >
      <Animated.View
        pointerEvents={isEditing && canDelete ? 'auto' : 'none'}
        style={[styles.deleteSlot, deleteSlotStyle]}
      >
        <TouchableOpacity
          onPress={handleDeletePress}
          disabled={!canDelete}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Удалить ${name}`}
          style={[styles.deleteButton, !canDelete && styles.deleteButtonDisabled]}
        >
          <Ionicons name="remove-circle" size={22} color={dangerColor} />
        </TouchableOpacity>
      </Animated.View>

      <CountryFlagIcon
        currencyCode={code}
        size={40}
        backgroundColor={iconSurface}
        fallbackText={symbol}
        fallbackTextStyle={[styles.flagFallbackSymbol, { color: textMain }]}
        style={styles.flagIcon}
      />

      <View style={styles.currencyMeta}>
        <Text
          numberOfLines={1}
          style={[styles.currencyName, { color: textMain }]}
        >
          {name}
        </Text>
        <Text style={[styles.currencyCode, { color: secondaryTextColor }]}>
          {code}
        </Text>
      </View>

      {isEditing ? (
        <Animated.View
          style={[styles.handleWrap, handleWrapStyle]}
          pointerEvents="auto"
        >
          <Sortable.Handle>
            <View style={styles.dragHandle}>
              <Ionicons
                name="reorder-three-outline"
                size={24}
                color={secondaryTextColor}
              />
            </View>
          </Sortable.Handle>
        </Animated.View>
      ) : loadingValue && !isFocused ? (
        <View style={styles.valueSkeletonWrap}>
          <Skeleton width={68} height={22} borderRadius={6} />
        </View>
      ) : (
        <View
          style={[
            styles.valueUnderlineWrap,
            {
              borderBottomColor: isFocused
                ? underlineActiveColor
                : underlineDefaultColor,
              borderBottomWidth: isFocused ? 1.5 : 1,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
            style={[styles.valueText, { color: textMain }]}
          >
            {displayValue}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
});

const ConverterScreen = () => {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const { isAuthenticated } = useAuth();
  const { mainCurrency } = useMainCurrency();
  const normalizedMainCurrency = useMemo(
    () => (mainCurrency ? mainCurrency.toUpperCase() : 'BYN'),
    [mainCurrency],
  );
  const ratesQuery = useRatesQuery();
  const currenciesQuery = useCurrenciesQuery();
  const converterCurrenciesQuery = useConverterCurrenciesQuery(
    normalizedMainCurrency,
    isAuthenticated,
  );
  const removeConverterCurrencyMutation = useRemoveConverterCurrencyMutation();
  const reorderConverterCurrenciesMutation =
    useReorderConverterCurrenciesMutation();

  const currencies = useConverterStore(s => s.currencies);
  const hydrated = useConverterStore(s => s.hydrated);
  const lastAddedCurrency = useConverterStore(s => s.lastAddedCurrency);
  const hydrate = useConverterStore(s => s.hydrate);
  const setFromServer = useConverterStore(s => s.setFromServer);
  const removeCurrency = useConverterStore(s => s.removeCurrency);
  const reorderCurrencies = useConverterStore(s => s.reorderCurrencies);
  const clearLastAdded = useConverterStore(s => s.clearLastAdded);

  useEffect(() => {
    void hydrate(normalizedMainCurrency);
  }, [hydrate, normalizedMainCurrency]);

  useEffect(() => {
    if (
      isAuthenticated &&
      Array.isArray(converterCurrenciesQuery.data) &&
      converterCurrenciesQuery.data.length > 0
    ) {
      setFromServer(converterCurrenciesQuery.data);
    }
  }, [converterCurrenciesQuery.data, isAuthenticated, setFromServer]);

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      BYN: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object'
        ? ratesQuery.data
        : {}),
    }),
    [ratesQuery.data],
  );

  const [activeCurrency, setActiveCurrency] = useState<string>(
    normalizedMainCurrency,
  );
  const [expression, setExpression] = useState<string>('');
  const [keypadVisible, setKeypadVisible] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  useEffect(() => {
    useTabBarVisibilityStore.getState().setHidden(keypadVisible);
    return () => {
      useTabBarVisibilityStore.getState().setHidden(false);
    };
  }, [keypadVisible]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setKeypadVisible(false);
        useTabBarVisibilityStore.getState().setHidden(false);
      };
    }, []),
  );

  const expressionRef = useRef<string>(expression);
  expressionRef.current = expression;
  const freshFocusRef = useRef<boolean>(true);
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  useTabScrollToTop(scrollableRef);

  useEffect(() => {
    if (!hydrated || currencies.length === 0) return;
    if (!currencies.includes(activeCurrency)) {
      setActiveCurrency(currencies[0]);
      expressionRef.current = '';
      setExpression('');
      freshFocusRef.current = true;
    }
  }, [activeCurrency, currencies, hydrated]);

  useEffect(() => {
    if (!lastAddedCurrency) return;
    clearLastAdded();
    if (currencies.length > 0 && !currencies.includes(activeCurrency)) {
      setActiveCurrency(currencies[0]);
    }
  }, [activeCurrency, clearLastAdded, currencies, lastAddedCurrency]);

  const reducedMotion = Boolean(useReducedMotion());
  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);
  const bottomDockProgress = useSharedValue(0);
  const editProgress = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(bottomDockProgress);
      bottomDockProgress.value = keypadVisible ? 1 : 0;
      return;
    }
    bottomDockProgress.value = withTiming(keypadVisible ? 1 : 0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [bottomDockProgress, keypadVisible, reducedMotion]);

  useEffect(() => {
    return () => {
      cancelAnimation(bottomDockProgress);
    };
  }, [bottomDockProgress]);

  useEffect(() => {
    editProgress.value = withTiming(isEditing ? 1 : 0, {
      duration: EDIT_TRANSITION_MS,
      easing: EDIT_EASING,
    });
  }, [editProgress, isEditing]);

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const bottomSafePadding = Math.max(insets.bottom + 4, 14);
  const totalKeypadDockHeight = AMOUNT_KEYPAD_HEIGHT + bottomSafePadding;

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

  const keypadDockAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (1 - bottomDockProgress.value) * totalKeypadDockHeight },
    ],
  }));

  const chartPair = useMemo(
    () =>
      resolveDefaultChartPair(currencies, activeCurrency, normalizedMainCurrency),
    [activeCurrency, currencies, normalizedMainCurrency],
  );
  const chartHistoryQuery = useRateHistoryQuery(
    chartPair.from,
    chartPair.to,
    '1m',
    hydrated,
  );
  const chartFallbackRate = useMemo(
    () => convertConverterAmount(1, chartPair.from, chartPair.to, ratesMap),
    [chartPair.from, chartPair.to, ratesMap],
  );
  const chartSparklineSeries = useMemo(
    () =>
      buildRateHistoryLineSeries(
        chartHistoryQuery.data,
        chartFallbackRate,
        '1m',
      ),
    [chartFallbackRate, chartHistoryQuery.data],
  );
  const chartDeltaPct = chartHistoryQuery.data?.changePercent ?? null;
  const chartDisplayRate =
    chartHistoryQuery.data && chartHistoryQuery.data.currentRate > 0
      ? chartHistoryQuery.data.currentRate
      : chartFallbackRate;
  const chartAccentColor =
    chartDeltaPct !== null && chartDeltaPct > 1e-6
      ? '#22C55E'
      : chartDeltaPct !== null && chartDeltaPct < -1e-6
        ? '#FF4D5E'
        : colors.isDark
          ? '#60A5FA'
          : '#2563EB';
  const chartDeltaBadgeBg =
    chartDeltaPct !== null && chartDeltaPct > 1e-6
      ? colors.isDark
        ? 'rgba(34, 197, 94, 0.16)'
        : 'rgba(34, 197, 94, 0.12)'
      : chartDeltaPct !== null && chartDeltaPct < -1e-6
        ? colors.isDark
          ? 'rgba(255, 77, 94, 0.16)'
          : 'rgba(255, 77, 94, 0.12)'
        : colors.isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)';

  const handleOpenRateChart = useCallback(() => {
    setKeypadVisible(false);
    Haptics.selectionAsync().catch(() => {});
    router.push({
      pathname: '/converter/chart',
      params: { from: chartPair.from, to: chartPair.to },
    });
  }, [chartPair.from, chartPair.to, router]);

  const handleOpenAddSheet = useCallback(() => {
    setKeypadVisible(false);
    router.push('/converter-add');
  }, [router]);

  const handleToggleEdit = useCallback(() => {
    setKeypadVisible(false);
    setIsEditing(prev => !prev);
  }, []);

  const handleSelectRow = useCallback(
    (code: string) => {
      if (isEditing) return;
      Haptics.selectionAsync().catch(() => { });
      if (code !== activeCurrency) {
        const currentValue = evaluateAmountExpression(expressionRef.current);
        let nextExpression = '';
        if (currentValue !== null && currentValue > 0) {
          const converted = convertConverterAmount(
            currentValue,
            activeCurrency,
            code,
            ratesMap,
          );
          if (converted !== null && converted > 0) {
            const rounded = Math.round(converted * 100) / 100;
            nextExpression = rounded > 0 ? String(rounded) : '';
          }
        }
        setActiveCurrency(code);
        expressionRef.current = nextExpression;
        setExpression(nextExpression);
      }
      freshFocusRef.current = true;
      setKeypadVisible(true);
    },
    [activeCurrency, isEditing, ratesMap],
  );

  const confirmRemoveCurrency = useCallback(
    (code: string) => {
      if (currencies.length <= 1) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
      const name = getCurrencyName(code) || code;
      Alert.alert(
        'Удалить валюту?',
        `Удалить «${name} (${code})» из конвертера?`,
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: () => {
              removeCurrency(code);
              if (isAuthenticated) {
                removeConverterCurrencyMutation.mutate(code, {
                  onError: err => {
                    console.warn(
                      'Не удалось удалить валюту конвертера на сервере',
                      err,
                    );
                  },
                });
              }
            },
          },
        ],
        {
          userInterfaceStyle: colors.isDark ? 'dark' : 'light',
        },
      );
    },
    [
      colors.isDark,
      currencies.length,
      isAuthenticated,
      removeConverterCurrencyMutation,
      removeCurrency,
    ],
  );

  const handleLongPressRow = useCallback(
    (code: string) => {
      if (isEditing) return;
      confirmRemoveCurrency(code);
    },
    [confirmRemoveCurrency, isEditing],
  );

  const handleDeleteRow = useCallback(
    (code: string) => {
      confirmRemoveCurrency(code);
    },
    [confirmRemoveCurrency],
  );

  const handleReorder = useCallback<SortableGridDragEndCallback<string>>(
    ({ data }) => {
      reorderCurrencies(data);
      if (isAuthenticated) {
        reorderConverterCurrenciesMutation.mutate(data, {
          onError: err => {
            console.warn(
              'Не удалось сохранить порядок валют конвертера на сервере',
              err,
            );
          },
        });
      }
    },
    [isAuthenticated, reorderConverterCurrenciesMutation, reorderCurrencies],
  );

  const handleDismissKeypad = useCallback(() => {
    if (keypadVisible) {
      setKeypadVisible(false);
    }
  }, [keypadVisible]);

  const handleKeypadPress = useCallback((key: KeypadKey) => {
    const isDigitOrDot =
      key === '.' || (key.length === 1 && key >= '0' && key <= '9');

    if (freshFocusRef.current) {
      if (isDigitOrDot) {
        freshFocusRef.current = false;
        const result = applyCalculatorKey('', key);
        expressionRef.current = result.expression;
        setExpression(result.expression);
        return;
      }
      freshFocusRef.current = false;
    }

    const result = applyCalculatorKey(expressionRef.current, key);
    if (result.rejected) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => { },
      );
    }
    if (result.expression !== expressionRef.current) {
      expressionRef.current = result.expression;
      setExpression(result.expression);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        ratesQuery.refetch(),
        currenciesQuery.refetch(),
        ...(isAuthenticated ? [converterCurrenciesQuery.refetch()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [converterCurrenciesQuery, currenciesQuery, isAuthenticated, ratesQuery]);

  const activeAmount = useMemo(() => {
    if (!expression.trim()) return 0;
    const evaluated = evaluateAmountExpression(expression);
    return evaluated === null ? 0 : evaluated;
  }, [expression]);

  const activeHasOperator = useMemo(
    () => expressionHasOperator(expression),
    [expression],
  );

  const getDisplayValueForCode = useCallback(
    (code: string): string => {
      if (code === activeCurrency) {
        return activeHasOperator
          ? formatConverterExpression(expression)
          : expression
            ? formatConverterExpression(expression)
            : '0';
      }
      const converted = convertConverterAmount(
        activeAmount,
        activeCurrency,
        code,
        ratesMap,
      );
      return formatConverterValue(converted);
    },
    [activeAmount, activeCurrency, activeHasOperator, expression, ratesMap],
  );

  const screenBg = pagePalette.background;
  const cardBg = pagePalette.block;
  const secondaryTextColor = pagePalette.textSecondary;
  const blurTint = colors.isDark
    ? 'systemChromeMaterialDark'
    : 'systemChromeMaterialLight';
  const pillBg = colors.isDark ? '#FFFFFF' : '#18181B';
  const pillFg = colors.isDark ? '#18181B' : '#FFFFFF';
  const saveAccentColor = getModalSaveAccentColor(colors.isDark);
  const canDelete = currencies.length > 1;

  const underlineDefaultColor = colors.isDark
    ? 'rgba(255, 255, 255, 0.42)'
    : 'rgba(15, 23, 42, 0.45)';
  const underlineActiveColor = colors.isDark ? '#3B82F6' : '#2563EB';

  const headerRightOptions = useMemo(() => {
    if (Platform.OS !== 'ios') {
      return { headerShown: false };
    }

    if (isEditing) {
      return {
        title: '',
        headerTitle: '',
        unstable_headerRightItems: () => [
          {
            type: 'button' as const,
            label: 'Готово',
            icon: {
              type: 'sfSymbol' as const,
              name: 'checkmark' as const,
            },
            variant: 'prominent' as const,
            tintColor: saveAccentColor,
            onPress: handleToggleEdit,
          },
        ],
      };
    }

    return {
      title: '',
      headerTitle: '',
      unstable_headerRightItems: () => [
        {
          type: 'button' as const,
          label: 'Фильтры',
          icon: {
            type: 'sfSymbol' as const,
            name: 'line.3.horizontal.decrease' as const,
          },
          onPress: handleToggleEdit,
        },
        {
          type: 'button' as const,
          label: 'Добавить',
          icon: {
            type: 'sfSymbol' as const,
            name: 'plus' as const,
          },
          variant: 'prominent' as const,
          tintColor: pillBg,
          onPress: handleOpenAddSheet,
        },
      ],
    };
  }, [handleOpenAddSheet, handleToggleEdit, isEditing, pillBg, saveAccentColor]);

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

  const keyExtractor = useCallback((code: string) => code, []);
  const isRatesLoading = ratesQuery.isLoading && !ratesQuery.data;

  const renderSortableItem = useCallback<SortableGridRenderItem<string>>(
    ({ item: code }) => (
      <ConverterCurrencyRow
        code={code}
        displayValue={getDisplayValueForCode(code)}
        isFocused={false}
        isEditing={isEditing}
        canDelete={canDelete}
        loadingValue={isRatesLoading}
        editProgress={editProgress}
        textMain={colors.textMain}
        secondaryTextColor={secondaryTextColor}
        iconSurface={colors.iconSurface}
        dangerColor={colors.danger}
        underlineDefaultColor={underlineDefaultColor}
        underlineActiveColor={underlineActiveColor}
        onPress={handleSelectRow}
        onLongPress={handleLongPressRow}
        onDelete={handleDeleteRow}
      />
    ),
    [
      canDelete,
      colors.danger,
      colors.iconSurface,
      colors.textMain,
      editProgress,
      getDisplayValueForCode,
      handleDeleteRow,
      handleLongPressRow,
      handleSelectRow,
      isEditing,
      isRatesLoading,
      secondaryTextColor,
      underlineActiveColor,
      underlineDefaultColor,
    ],
  );

  const scrollBottomPadding = keypadVisible
    ? AMOUNT_KEYPAD_HEIGHT + bottomSafePadding + 24
    : Platform.OS === 'ios'
      ? Math.max(insets.bottom + 110, 132)
      : Math.max(insets.bottom, 24);

  return (
    <View style={[styles.container, { backgroundColor: screenBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerRightOptions} />

      <Animated.ScrollView
        ref={scrollableRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: scrollBottomPadding,
          },
        ]}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        refreshControl={
          isEditing ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void handleRefresh();
              }}
              progressViewOffset={headerHeight}
              tintColor={secondaryTextColor}
              colors={[pagePalette.textPrimary]}
            />
          )
        }
      >
        <Pressable onPress={handleDismissKeypad} style={styles.dismissArea}>
          <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
            <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
              Конвертер
            </Text>
            <Text style={[styles.subtitle, { color: secondaryTextColor }]}>
              Воспользуйтесь конвертером, чтобы сравнить текущую стоимость
            </Text>
          </Animated.View>

          <View
            style={[
              styles.currenciesCard,
              {
                backgroundColor: cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            {!hydrated ? (
              <ConverterRowsSkeleton count={4} />
            ) : isEditing ? (
              <Sortable.Grid
                columns={1}
                data={currencies}
                keyExtractor={keyExtractor}
                renderItem={renderSortableItem}
                scrollableRef={scrollableRef}
                customHandle
                sortEnabled
                itemEntering={null}
                itemExiting={null}
                dragActivationDelay={0}
                activeItemScale={1.01}
                activeItemOpacity={0.96}
                hapticsEnabled
                onDragEnd={handleReorder}
              />
            ) : isRatesLoading ? (
              <SkeletonGroup tone="surface">
                {currencies.map(code => (
                  <ConverterCurrencyRow
                    key={code}
                    code={code}
                    displayValue={getDisplayValueForCode(code)}
                    isFocused={code === activeCurrency && keypadVisible}
                    isEditing={false}
                    canDelete={canDelete}
                    loadingValue
                    editProgress={editProgress}
                    textMain={colors.textMain}
                    secondaryTextColor={secondaryTextColor}
                    iconSurface={colors.iconSurface}
                    dangerColor={colors.danger}
                    underlineDefaultColor={underlineDefaultColor}
                    underlineActiveColor={underlineActiveColor}
                    onPress={handleSelectRow}
                    onLongPress={handleLongPressRow}
                    onDelete={handleDeleteRow}
                  />
                ))}
              </SkeletonGroup>
            ) : (
              currencies.map(code => (
                <ConverterCurrencyRow
                  key={code}
                  code={code}
                  displayValue={getDisplayValueForCode(code)}
                  isFocused={code === activeCurrency && keypadVisible}
                  isEditing={false}
                  canDelete={canDelete}
                  editProgress={editProgress}
                  textMain={colors.textMain}
                  secondaryTextColor={secondaryTextColor}
                  iconSurface={colors.iconSurface}
                  dangerColor={colors.danger}
                  underlineDefaultColor={underlineDefaultColor}
                  underlineActiveColor={underlineActiveColor}
                  onPress={handleSelectRow}
                  onLongPress={handleLongPressRow}
                  onDelete={handleDeleteRow}
                />
              ))
            )}
          </View>

          {!isEditing && hydrated ? (
            <Pressable
              onPress={handleOpenRateChart}
              accessibilityRole="button"
              accessibilityLabel={`Открыть график курса ${chartPair.from} к ${chartPair.to}`}
              style={({ pressed }) => [
                styles.rateChartCard,
                {
                  backgroundColor: cardBg,
                  borderColor: colors.cardBorder,
                },
                pressed && styles.pressedFallback,
              ]}
            >
              <View style={styles.rateChartLeft}>
                <View style={styles.rateChartPairRow}>
                  <CurrencyPairIcon
                    fromCurrency={chartPair.from}
                    toCurrency={chartPair.to}
                    size={36}
                    flagSize={20}
                    ringColor={cardBg}
                  />
                  <Text
                    style={[
                      styles.rateChartPairLabel,
                      { color: secondaryTextColor },
                    ]}
                    numberOfLines={1}
                  >
                    {`${chartPair.from} → ${chartPair.to}`}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={secondaryTextColor}
                  />
                </View>

                <Text
                  style={[
                    styles.rateChartValue,
                    { color: pagePalette.textPrimary },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {chartDisplayRate !== null && chartDisplayRate > 0
                    ? `${formatExchangeRate(chartDisplayRate)} ${chartPair.to}`
                    : '—'}
                </Text>

                <View style={styles.rateChartMetaRow}>
                  {chartDeltaPct !== null ? (
                    <View
                      style={[
                        styles.rateChartDeltaBadge,
                        { backgroundColor: chartDeltaBadgeBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rateChartDeltaText,
                          { color: chartAccentColor },
                        ]}
                      >
                        {formatRateDeltaPercentOnly(chartDeltaPct)}
                      </Text>
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.rateChartPeriodHint,
                      { color: secondaryTextColor },
                    ]}
                  >
                    1 мес.
                  </Text>
                </View>
              </View>

              <View style={styles.rateChartSparkline}>
                <OverviewLinePreview
                  series={chartSparklineSeries}
                  width={132}
                  height={74}
                  color={chartAccentColor}
                />
              </View>
            </Pressable>
          ) : null}
        </Pressable>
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
            Конвертер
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
          {isEditing ? (
            <Pressable
              onPress={handleToggleEdit}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Готово"
              style={({ pressed }) => [
                styles.androidIconCircle,
                { backgroundColor: saveAccentColor },
                pressed && styles.pressedFallback,
              ]}
            >
              <Ionicons name="checkmark" size={20} color="#FFFFFF" />
            </Pressable>
          ) : (
            <View style={styles.androidHeaderRightRow}>
              <Pressable
                onPress={handleToggleEdit}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Изменить порядок и удалить валюты"
                style={({ pressed }) => [
                  styles.androidIconCircle,
                  {
                    backgroundColor: colors.isDark
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'rgba(15, 23, 42, 0.08)',
                  },
                  pressed && styles.pressedFallback,
                ]}
              >
                <Ionicons name="filter" size={18} color={colors.textMain} />
              </Pressable>
              <Pressable
                onPress={handleOpenAddSheet}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Добавить валюту"
                style={({ pressed }) => [
                  styles.androidIconCircle,
                  { backgroundColor: pillBg },
                  pressed && styles.pressedFallback,
                ]}
              >
                <Ionicons name="add" size={22} color={pillFg} />
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      {/* Docked custom calculator keypad from the operations modal */}
      <Animated.View
        pointerEvents={keypadVisible ? 'box-none' : 'none'}
        style={[
          styles.keypadDock,
          {
            height: totalKeypadDockHeight,
            paddingBottom: bottomSafePadding,
            backgroundColor: screenBg,
          },
          keypadDockAnimatedStyle,
        ]}
      >
        <AmountKeypad visible={keypadVisible} onKeyPress={handleKeypadPress} />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  dismissArea: {
    flexGrow: 1,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
    marginBottom: 20,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  currenciesCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  deleteSlot: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  deleteButton: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteButtonDisabled: {
    opacity: 0.3,
  },
  flagIcon: {
    marginRight: 12,
  },
  flagFallbackSymbol: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
  },
  currencyMeta: {
    flex: 1,
    minWidth: 0,
    marginRight: 12,
  },
  currencyName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  currencyCode: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    marginTop: 1,
  },
  handleWrap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueUnderlineWrap: {
    maxWidth: 148,
    paddingBottom: 2,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  valueSkeletonWrap: {
    minWidth: 68,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  valueText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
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
    paddingHorizontal: Platform.OS === 'ios' ? 0 : 104,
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
  androidHeaderRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  keypadDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  rateChartCard: {
    marginTop: 14,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rateChartLeft: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  rateChartPairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rateChartPairLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  rateChartValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.35,
    fontVariant: ['tabular-nums'],
  },
  rateChartMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rateChartDeltaBadge: {
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  rateChartDeltaText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rateChartPeriodHint: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
  },
  rateChartSparkline: {
    width: 132,
    height: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ConverterScreen;
