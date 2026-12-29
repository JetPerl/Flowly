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
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Sortable, {
  type SortableGridDragEndCallback,
  type SortableGridRenderItem,
} from 'react-native-sortables';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from './components/CategoryIcon';
import { ACCOUNT_TYPE_LABELS } from './components/crud/entityConstants';
import { useMainCurrency } from './currency/CurrencyContext';
import {
  useAccountsQuery,
  useDeleteAccountMutation,
  useReorderAccountsMutation,
} from './entities/account/queries';
import { useRatesQuery } from './entities/rates/queries';
import { computeWalletSummary } from './features/dashboard/domain/dashboardSelectors';
import { useStableSafeAreaInsets } from './shared/hooks/useStableSafeAreaInsets';
import {
  formatAccountsCountLabel,
  useMainAccountSelectionStore,
} from './shared/navigation/mainAccountSelectionStore';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
  type ThemeColors,
} from './shared/theme';
import {
  getModalSaveAccentColor,
  PickerListSkeleton,
  useToast,
} from './shared/ui';
import type { AccountResponse } from './types/account';
import { DEFAULT_MAIN_CURRENCY, formatCurrency, getCurrencySymbol } from './utils/currency';

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;
const EDIT_TRANSITION_MS = 220;
const EDIT_EASING = Easing.out(Easing.cubic);

function getAccountCircleBg(
  accountColor: string | null | undefined,
  isDark: boolean,
  fallbackBg: string,
): string {
  const trimmed = accountColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `${trimmed}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

function formatAccountBalance(
  value: number | string | null | undefined,
  currency?: string,
) {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return { label: '—', value: null as number | null };
  }
  const absFormatted = Math.abs(num).toLocaleString('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const symbol = currency ? getCurrencySymbol(currency) : '';
  const sign = num < 0 ? '− ' : '';
  const label = symbol ? `${sign}${absFormatted} ${symbol}` : `${sign}${absFormatted}`;
  return { label, value: num };
}

interface AccountItemRowProps {
  account: AccountResponse;
  isSelected: boolean;
  isEditing: boolean;
  editProgress: SharedValue<number>;
  colors: ThemeColors;
  cardBg: string;
  textPrimary: string;
  textSecondary: string;
  onPress: (account: AccountResponse) => void;
  onLongPress: (account: AccountResponse) => void;
  onDelete: (account: AccountResponse) => void;
}

const AccountItemRow = memo(function AccountItemRowInner({
  account,
  isSelected,
  isEditing,
  editProgress,
  colors,
  cardBg,
  textPrimary,
  textSecondary,
  onPress,
  onLongPress,
  onDelete,
}: AccountItemRowProps) {
  const label = account.name || 'Счёт';
  const balance = formatAccountBalance(account.balance, account.currency);
  const balanceColor =
    typeof balance.value === 'number' && balance.value < 0
      ? colors.danger
      : textPrimary;
  const subtitleParts = [
    account.type ? ACCOUNT_TYPE_LABELS[account.type] : null,
    account.currency ? account.currency.toUpperCase() : null,
  ].filter(Boolean);
  const iconCircleBg = getAccountCircleBg(
    account.color,
    colors.isDark,
    colors.iconSurface,
  );
  const selectedRowBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 23, 42, 0.04)';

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
    onPress(account);
  }, [account, isEditing, onPress]);

  const handleLongPress = useCallback(() => {
    if (isEditing) return;
    onLongPress(account);
  }, [account, isEditing, onLongPress]);

  const handleDeletePress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onDelete(account);
  }, [account, onDelete]);

  return (
    <TouchableOpacity
      style={[
        styles.row,
        isSelected && !isEditing && { backgroundColor: selectedRowBg },
      ]}
      activeOpacity={isEditing ? 1 : 0.7}
      onPress={handlePress}
      onLongPress={handleLongPress}
    >
      <View style={styles.rowLeft}>
        <Animated.View
          pointerEvents={isEditing ? 'auto' : 'none'}
          style={[styles.deleteSlot, deleteSlotStyle]}
        >
          <TouchableOpacity
            onPress={handleDeletePress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Удалить ${label}`}
            style={styles.deleteButton}
          >
            <Ionicons name="remove-circle" size={22} color={colors.danger} />
          </TouchableOpacity>
        </Animated.View>

        <View style={styles.iconBadgeHost}>
          <View style={[styles.iconCircle, { backgroundColor: iconCircleBg }]}>
            <CategoryIcon
              name={account.icon || 'wallet'}
              color={account.color || colors.iconPrimary}
              backgroundColor="transparent"
              size={30}
            />
          </View>
          {isSelected && !isEditing ? (
            <View style={[styles.selectedBadgeRing, { backgroundColor: cardBg }]}>
              <View
                style={[styles.selectedBadgeInner, { backgroundColor: textPrimary }]}
              >
                <FontAwesome6 name="check" size={8} color={cardBg} />
              </View>
            </View>
          ) : null}
        </View>
        <View style={styles.rowTextWrap}>
          <Text style={[styles.rowTitle, { color: textPrimary }]} numberOfLines={1}>
            {label}
          </Text>
          {subtitleParts.length > 0 ? (
            <Text
              style={[styles.rowSubtitle, { color: textSecondary }]}
              numberOfLines={1}
            >
              {subtitleParts.join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.rowRight}>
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
                  color={textSecondary}
                />
              </View>
            </Sortable.Handle>
          </Animated.View>
        ) : (
          <Text style={[styles.rowBalance, { color: balanceColor }]} numberOfLines={1}>
            {balance.label}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

const AccountsScreen = () => {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const { showToast } = useToast();
  const { mainCurrency } = useMainCurrency();

  const mainCurrencyCode = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();
  const accountsQuery = useAccountsQuery();
  const ratesQuery = useRatesQuery();
  const reorderAccountsMutation = useReorderAccountsMutation();
  const deleteAccountMutation = useDeleteAccountMutation();

  const activeAccountId = useMainAccountSelectionStore(s => s.activeAccountId);
  const requestSelectAccount = useMainAccountSelectionStore(
    s => s.requestSelectAccount,
  );

  const [isEditing, setIsEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const reorderChainRef = useRef<Promise<void>>(Promise.resolve());

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);
  const editProgress = useSharedValue(0);

  useEffect(() => {
    editProgress.value = withTiming(isEditing ? 1 : 0, {
      duration: EDIT_TRANSITION_MS,
      easing: EDIT_EASING,
    });
  }, [editProgress, isEditing]);

  const accounts = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );

  useEffect(() => {
    if (isEditing && accounts.length === 0) {
      setIsEditing(false);
    }
  }, [accounts.length, isEditing]);

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      BYN: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object' ? ratesQuery.data : {}),
    }),
    [ratesQuery.data],
  );
  const { walletBalance } = useMemo(
    () => computeWalletSummary(accounts, ratesMap, mainCurrencyCode),
    [accounts, mainCurrencyCode, ratesMap],
  );

  const loading = accountsQuery.isLoading && accounts.length === 0;
  const isAccountsError = accountsQuery.isError && accounts.length === 0;
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const screenBg = pagePalette.background;
  const cardBg = pagePalette.block;
  const secondaryTextColor = pagePalette.textSecondary;
  const blurTint = colors.isDark ? 'dark' : 'default';
  const pillBg = colors.isDark ? '#FFFFFF' : '#18181B';
  const pillFg = colors.isDark ? '#18181B' : '#FFFFFF';
  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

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

  const handleOpenCreate = useCallback(() => {
    router.push('/transactions/new/account-new');
  }, [router]);

  const handleToggleEdit = useCallback(() => {
    setIsEditing(prev => !prev);
  }, []);

  const handleSelectAllAccounts = useCallback(() => {
    requestSelectAccount(null);
    router.back();
  }, [requestSelectAccount, router]);

  const confirmDeleteAccount = useCallback(
    (account: AccountResponse) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const name = account.name?.trim() || 'без названия';
      Alert.alert(
        'Удалить счёт?',
        `Счёт «${name}» будет удалён без возможности восстановления.`,
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: () => {
              void deleteAccountMutation
                .mutateAsync(account.id)
                .then(() => {
                  if (activeAccountId === account.id) {
                    requestSelectAccount(null);
                  }
                })
                .catch((e: unknown) => {
                  const msg =
                    e instanceof Error ? e.message : 'Не удалось удалить счёт';
                  showToast({ message: msg, tone: 'error' });
                });
            },
          },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    },
    [
      activeAccountId,
      colors.isDark,
      deleteAccountMutation,
      requestSelectAccount,
      showToast,
    ],
  );

  const handleAccountPress = useCallback(
    (account: AccountResponse) => {
      if (isEditing) return;
      requestSelectAccount(account.id);
      router.back();
    },
    [isEditing, requestSelectAccount, router],
  );

  const handleAccountLongPress = useCallback(
    (account: AccountResponse) => {
      if (isEditing) return;
      confirmDeleteAccount(account);
    },
    [confirmDeleteAccount, isEditing],
  );

  const handleDeleteAccount = useCallback(
    (account: AccountResponse) => {
      confirmDeleteAccount(account);
    },
    [confirmDeleteAccount],
  );

  const handleReorder = useCallback<SortableGridDragEndCallback<AccountResponse>>(
    ({ data, fromIndex, toIndex }) => {
      if (fromIndex === toIndex || data.length === 0) return;

      const items = data.map((acc, index) => ({
        id: acc.id,
        sortOrder: index + 1,
      }));

      reorderChainRef.current = reorderChainRef.current
        .then(async () => {
          await reorderAccountsMutation.mutateAsync(items);
        })
        .catch((e: unknown) => {
          const msg =
            e instanceof Error ? e.message : 'Не удалось сохранить порядок счетов';
          showToast({ message: msg, tone: 'error' });
        });
    },
    [reorderAccountsMutation, showToast],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([accountsQuery.refetch(), ratesQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  }, [accountsQuery, ratesQuery]);

  const headerRightOptions = useMemo(() => {
    if (Platform.OS !== 'ios') {
      return { headerShown: false };
    }

    if (isEditing) {
      return {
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
      unstable_headerRightItems: () => [
        ...(accounts.length > 0
          ? [
              {
                type: 'button' as const,
                label: 'Фильтры',
                icon: {
                  type: 'sfSymbol' as const,
                  name: 'line.3.horizontal.decrease' as const,
                },
                onPress: handleToggleEdit,
              },
            ]
          : []),
        {
          type: 'button' as const,
          label: 'Добавить',
          icon: {
            type: 'sfSymbol' as const,
            name: 'plus' as const,
          },
          variant: 'prominent' as const,
          tintColor: pillBg,
          onPress: handleOpenCreate,
        },
      ],
    };
  }, [
    accounts.length,
    handleOpenCreate,
    handleToggleEdit,
    isEditing,
    pillBg,
    saveAccentColor,
  ]);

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

  const keyExtractor = useCallback((item: AccountResponse) => String(item.id), []);

  const renderSortableItem = useCallback<SortableGridRenderItem<AccountResponse>>(
    ({ item }) => (
      <AccountItemRow
        account={item}
        isSelected={false}
        isEditing={isEditing}
        editProgress={editProgress}
        colors={colors}
        cardBg={cardBg}
        textPrimary={pagePalette.textPrimary}
        textSecondary={secondaryTextColor}
        onPress={handleAccountPress}
        onLongPress={handleAccountLongPress}
        onDelete={handleDeleteAccount}
      />
    ),
    [
      cardBg,
      colors,
      editProgress,
      handleAccountLongPress,
      handleAccountPress,
      handleDeleteAccount,
      isEditing,
      pagePalette.textPrimary,
      secondaryTextColor,
    ],
  );

  const subtitleLabel =
    walletBalance !== null && accounts.length > 0
      ? `Всего · ${formatCurrency(walletBalance, true, mainCurrencyCode)}`
      : 'Выберите счёт для отображения на главном экране';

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
            paddingBottom: Math.max(insets.bottom, 24) + 16,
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
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: colors.textMain }]}>
            Счета
          </Text>
          <Text style={[styles.subtitle, { color: secondaryTextColor }]}>
            {subtitleLabel}
          </Text>
        </Animated.View>

        {loading ? (
          <PickerListSkeleton rows={5} showSubtitle showTrailing />
        ) : isAccountsError ? (
          <View
            style={[
              styles.card,
              styles.emptyCard,
              { backgroundColor: cardBg, borderColor: colors.cardBorder },
            ]}
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.iconSurface },
              ]}
            >
              <Ionicons
                name="cloud-offline-outline"
                size={26}
                color={secondaryTextColor}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: pagePalette.textPrimary }]}>
              Нет связи с сервером
            </Text>
            <Text style={[styles.emptySubtitle, { color: secondaryTextColor }]}>
              Не удалось загрузить счета. Проверьте подключение и попробуйте снова.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                void handleRefresh();
              }}
              style={[styles.emptyButton, { backgroundColor: pillBg }]}
            >
              <Text style={[styles.emptyButtonText, { color: pillFg }]}>
                Повторить
              </Text>
            </TouchableOpacity>
          </View>
        ) : accounts.length === 0 ? (
          <View
            style={[
              styles.card,
              styles.emptyCard,
              { backgroundColor: cardBg, borderColor: colors.cardBorder },
            ]}
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.iconSurface },
              ]}
            >
              <Ionicons name="wallet-outline" size={26} color={colors.iconPrimary} />
            </View>
            <Text style={[styles.emptyTitle, { color: pagePalette.textPrimary }]}>
              Счетов пока нет
            </Text>
            <Text style={[styles.emptySubtitle, { color: secondaryTextColor }]}>
              Создайте первый счёт, чтобы отслеживать баланс и операции.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleOpenCreate}
              style={[styles.emptyButton, { backgroundColor: pillBg }]}
            >
              <Text style={[styles.emptyButtonText, { color: pillFg }]}>
                Добавить счёт
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.sections}>
            {!isEditing ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: cardBg, borderColor: colors.cardBorder },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.row,
                    activeAccountId === null && {
                      backgroundColor: colors.isDark
                        ? 'rgba(255, 255, 255, 0.06)'
                        : 'rgba(15, 23, 42, 0.04)',
                    },
                  ]}
                  activeOpacity={0.7}
                  onPress={handleSelectAllAccounts}
                >
                  <View style={styles.rowLeft}>
                    <View style={styles.iconBadgeHost}>
                      <View
                        style={[
                          styles.iconCircle,
                          { backgroundColor: colors.iconSurface },
                        ]}
                      >
                        <Ionicons
                          name="wallet-outline"
                          size={22}
                          color={colors.iconPrimary}
                        />
                      </View>
                      {activeAccountId === null ? (
                        <View
                          style={[
                            styles.selectedBadgeRing,
                            { backgroundColor: cardBg },
                          ]}
                        >
                          <View
                            style={[
                              styles.selectedBadgeInner,
                              { backgroundColor: pagePalette.textPrimary },
                            ]}
                          >
                            <FontAwesome6 name="check" size={8} color={cardBg} />
                          </View>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.rowTextWrap}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: pagePalette.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        Все счета
                      </Text>
                      <Text
                        style={[
                          styles.rowSubtitle,
                          { color: secondaryTextColor },
                        ]}
                        numberOfLines={1}
                      >
                        {formatAccountsCountLabel(accounts.length)} · {mainCurrencyCode}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.rowBalance,
                      {
                        color:
                          walletBalance !== null && walletBalance < 0
                            ? colors.danger
                            : pagePalette.textPrimary,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {walletBalance !== null
                      ? formatCurrency(walletBalance, true, mainCurrencyCode)
                      : '—'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: colors.cardBorder },
              ]}
            >
              {isEditing ? (
                <Sortable.Grid
                  columns={1}
                  data={accounts}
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
              ) : (
                accounts.map(account => (
                  <AccountItemRow
                    key={account.id}
                    account={account}
                    isSelected={account.id === activeAccountId}
                    isEditing={false}
                    editProgress={editProgress}
                    colors={colors}
                    cardBg={cardBg}
                    textPrimary={pagePalette.textPrimary}
                    textSecondary={secondaryTextColor}
                    onPress={handleAccountPress}
                    onLongPress={handleAccountLongPress}
                    onDelete={handleDeleteAccount}
                  />
                ))
              )}
            </View>
          </View>
        )}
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
          style={[styles.compactNavRow, { paddingTop: insets.top, height: headerHeight }]}
        >
          <Text style={[styles.compactTitle, { color: colors.textMain }]}>
            Счета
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
              pressed && styles.pressedFallback,
            ]}
          >
            <Ionicons name="arrow-back" size={22} color={colors.textMain} />
          </Pressable>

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
              {accounts.length > 0 ? (
                <Pressable
                  onPress={handleToggleEdit}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Изменить порядок и удалить счета"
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
              ) : null}
              <Pressable
                onPress={handleOpenCreate}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Добавить счёт"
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
    paddingBottom: 20,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  sections: {
    gap: 14,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 16,
    gap: 12,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  iconBadgeHost: {
    position: 'relative',
    marginRight: 14,
    flexShrink: 0,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeRing: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    marginTop: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  rowBalance: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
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
  emptyCard: {
    paddingHorizontal: 22,
    paddingVertical: 28,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    lineHeight: 24,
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
  emptyButton: {
    width: '100%',
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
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
    paddingHorizontal: Platform.OS === 'ios' ? 0 : 104,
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
    opacity: 0.72,
  },
});

export default AccountsScreen;

