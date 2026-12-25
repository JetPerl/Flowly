import React, {
  startTransition,
  useCallback,
  useMemo,
  useRef,
  type ComponentRef,
} from 'react';
import {
  Alert,
  Animated,
  Platform,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useDeleteAccountMutation } from '@/entities/account/queries';
import { encodeOperationModalParam } from '@/entities/operation/navigationPayload';
import { useDashboardData } from '@/features/dashboard';
import { useTabScrollToTop } from '@/shared/hooks/useTabScrollToTop';
import {
  APP_FONT_FAMILY,
  buildFlowlyPalette,
  useResolvedColorScheme,
  useThemeColors,
} from '@/shared/theme';
import {
  MainScreenAccountGroupsSkeleton,
  MainScreenChartSkeleton,
  MainScreenHeroSkeleton,
  MainScreenOperationsSkeleton,
  SurfaceCard,
} from '@/shared/ui';
import { BalanceSlider } from './screens/main/components/BalanceSlider';
import { HeroParallaxHeader } from './screens/main/components/HeroParallaxHeader';
import { QuickActions, type QuickActionItem } from './screens/main/components/QuickActions';
import { MonthlySpendingChart } from './screens/main/components/MonthlySpendingChart';
import { AccountGroupsSummary } from './screens/main/components/AccountGroupsSummary';
import { OperationRow } from './components/operations';
import type { HistoryItem } from './utils/operationHelpers';
import { formatCurrency, getCurrencySymbol } from './utils/currency';

const HERO_HEIGHT = 1000;
const REFRESH_OFFSET = Platform.OS === 'ios' ? 64 : 0;
const DEFAULT_MAIN_BACKDROP_COLOR = '#22252A';

const MainScreen = () => {
  const router = useRouter();
  const colorScheme = useResolvedColorScheme();
  const themeColors = useThemeColors();
  const deleteAccountMutation = useDeleteAccountMutation();
  const {
    mainCurrencyCode,
    mainCurrencySymbol,
    walletBalance,
    accountsById,
    sliderData,
    activeSlideIndex,
    setActiveSlideIndex,
    setActiveAccountId,
    refreshing,
    handleRefresh,
    isInitialAccountsLoading,
    isInitialOperationsLoading,
    hasAccounts,
    historyTotals,
    monthMeta,
    monthlyExpenseTrend,
    accountGroups,
    latestOperations,
  } = useDashboardData();

  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const slideProgress = useSharedValue(0);

  useTabScrollToTop(scrollRef);

  const slidePalettes = useMemo(
    () =>
      sliderData.map(slide =>
        buildFlowlyPalette(slide.color || DEFAULT_MAIN_BACKDROP_COLOR, colorScheme),
      ),
    [sliderData, colorScheme],
  );

  const palette =
    slidePalettes[activeSlideIndex] ??
    slidePalettes[0] ??
    buildFlowlyPalette(DEFAULT_MAIN_BACKDROP_COLOR, colorScheme);

  const openOperationInModal = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/transactions/new',
        params: {
          operation: encodeOperationModalParam(item, accountsById),
          edit: '1',
        },
      });
    },
    [accountsById, router],
  );

  const activeSlideAccountId = sliderData[activeSlideIndex]?.accountId ?? null;
  const activeSlideAccount =
    activeSlideAccountId !== null ? (accountsById[activeSlideAccountId] ?? null) : null;
  const showEmptyAccountsCta = !isInitialAccountsLoading && !hasAccounts;

  const openAllOperations = useCallback(() => {
    router.push(
      activeSlideAccountId !== null
        ? {
            pathname: '/all-accounts',
            params: { accountId: String(activeSlideAccountId) },
          }
        : '/all-accounts',
    );
  }, [activeSlideAccountId, router]);

  const handleEditActiveAccount = useCallback(() => {
    if (activeSlideAccountId === null) return;
    router.push({
      pathname: '/transactions/new/account-new',
      params: { id: String(activeSlideAccountId) },
    });
  }, [activeSlideAccountId, router]);

  const handleDeleteActiveAccount = useCallback(() => {
    if (activeSlideAccountId === null) return;
    Alert.alert(
      'Удалить счёт?',
      `Счёт «${activeSlideAccount?.name?.trim() || 'без названия'}» будет удалён без возможности восстановления.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccountMutation.mutateAsync(activeSlideAccountId);
              setActiveSlideIndex(0);
              setActiveAccountId(null);
            } catch (e: unknown) {
              Alert.alert(
                'Ошибка удаления',
                e instanceof Error ? e.message : 'Не удалось удалить счёт',
              );
            }
          },
        },
      ],
    );
  }, [
    activeSlideAccount?.name,
    activeSlideAccountId,
    deleteAccountMutation,
    setActiveAccountId,
    setActiveSlideIndex,
  ]);

  const handleAddAccount = useCallback(() => {
    router.push('/transactions/new/account-new');
  }, [router]);

  const quickActions = useMemo<QuickActionItem[]>(
    () => [
      {
        key: 'topup',
        label: 'Пополнить',
        icon: { family: 'material', name: 'add', size: 26 },
        onPress: () =>
          router.push({
            pathname: '/transactions/new',
            params:
              activeSlideAccountId !== null
                ? { type: 'income', accountId: String(activeSlideAccountId) }
                : { type: 'income', skipDefaultAccount: '1' },
          }),
      },
      {
        key: 'transfer',
        label: 'Перевод',
        icon: { family: 'fa6', name: 'shuffle', size: 20 },
        onPress: () =>
          router.push({
            pathname: '/transactions/new',
            params:
              activeSlideAccountId !== null
                ? {
                    type: 'transfer',
                    accountId: String(activeSlideAccountId),
                    skipDefaultTargetAccount: '1',
                  }
                : {
                    type: 'transfer',
                    skipDefaultAccount: '1',
                    skipDefaultTargetAccount: '1',
                  },
          }),
      },
      {
        key: 'operations',
        label: 'Операции',
        icon: { family: 'ionicons', name: 'receipt-outline' },
        onPress: openAllOperations,
      },
      {
        key: 'more',
        label: 'Еще',
        icon: { family: 'ionicons', name: 'ellipsis-horizontal' },
        menuSections: [
          [
            {
              key: 'statement',
              label: 'Выписка (скоро)',
              systemImage: 'doc.text',
              disabled: true,
              onPress: () => {},
            },
            {
              key: 'converter',
              label: 'Конвертер',
              systemImage: 'dollarsign.arrow.circlepath',
              onPress: () => router.push('/converter'),
            },
            ...(activeSlideAccountId !== null
              ? [
                  {
                    key: 'edit-account',
                    label: 'Изменить счёт',
                    systemImage: 'paintpalette' as const,
                    onPress: handleEditActiveAccount,
                  },
                  {
                    key: 'delete-account',
                    label: 'Удалить счёт',
                    systemImage: 'trash' as const,
                    role: 'destructive' as const,
                    onPress: handleDeleteActiveAccount,
                  },
                ]
              : []),
          ],
          [
            {
              key: 'add-account',
              label: 'Добавить счёт',
              systemImage: 'plus',
              onPress: handleAddAccount,
            },
          ],
        ],
      },
    ],
    [
      activeSlideAccountId,
      handleAddAccount,
      handleDeleteActiveAccount,
      handleEditActiveAccount,
      openAllOperations,
      router,
    ],
  );

  return (
    <View style={[styles.safe, { backgroundColor: palette.baseSurface }]}>
      <StatusBar barStyle={palette.isDark ? 'light-content' : 'dark-content'} />

      <View style={styles.root}>
        <HeroParallaxHeader
          scrollY={scrollY}
          palettes={slidePalettes}
          slideProgress={slideProgress}
          height={HERO_HEIGHT}
          fadeDistance={880}
          minOpacity={0.22}
          animateShimmer
        />

        <Animated.ScrollView
          ref={scrollRef}
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          alwaysBounceVertical
          bounces
          overScrollMode="always"
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true },
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={palette.heroTextMain}
              colors={[palette.primary]}
              progressViewOffset={REFRESH_OFFSET}
            />
          }
        >
          <View style={styles.heroContent}>
            {isInitialAccountsLoading ? (
              <MainScreenHeroSkeleton />
            ) : (
              <BalanceSlider
                slides={sliderData}
                activeIndex={activeSlideIndex}
                slideProgress={slideProgress}
                onSelectSlide={(idx, accId) => {
                  setActiveSlideIndex(idx);
                  startTransition(() => {
                    setActiveAccountId(accId);
                  });
                }}
                historyTotals={historyTotals}
                formatCurrency={formatCurrency}
                getCurrencySymbol={getCurrencySymbol}
                palette={palette}
              />
            )}
            <QuickActions actions={quickActions} />
          </View>

          <View style={styles.contentWrapper}>
            {showEmptyAccountsCta ? (
              <SurfaceCard
                style={styles.cardSpacing}
                contentStyle={styles.emptyAccountsCard}
              >
                <View
                  style={[
                    styles.emptyAccountsIcon,
                    { backgroundColor: themeColors.iconSurface },
                  ]}
                >
                  <Ionicons
                    name="wallet-outline"
                    size={26}
                    color={palette.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.emptyAccountsTitle,
                    { color: themeColors.textMain },
                  ]}
                >
                  Создайте первый счёт
                </Text>
                <Text
                  style={[
                    styles.emptyAccountsSubtitle,
                    { color: palette.textSecondary },
                  ]}
                >
                  Добавьте карту, наличные или накопительный счёт, чтобы вести учёт операций и видеть баланс.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleAddAccount}
                  style={[
                    styles.emptyAccountsButton,
                    {
                      backgroundColor: themeColors.isDark
                        ? '#FFFFFF'
                        : '#0B0D10',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.emptyAccountsButtonText,
                      {
                        color: themeColors.isDark ? '#0B0D10' : '#FFFFFF',
                      },
                    ]}
                  >
                    Создать счёт
                  </Text>
                </TouchableOpacity>
              </SurfaceCard>
            ) : (
              <>
                <SurfaceCard
                  style={styles.cardSpacing}
                  contentStyle={styles.historyCardContent}
                >
                  {isInitialOperationsLoading ? (
                    <MainScreenOperationsSkeleton count={4} />
                  ) : latestOperations.length > 0 ? (
                    <>
                      {latestOperations.map((item, idx) => (
                        <OperationRow
                          key={item.id}
                          item={item}
                          accountsById={accountsById}
                          onPress={openOperationInModal}
                          showDivider={idx < latestOperations.length - 1}
                          dateDisplay="full"
                        />
                      ))}
                      {latestOperations.length >= 5 ? (
                        <TouchableOpacity
                          activeOpacity={0.7}
                          style={[
                            styles.viewAllButton,
                            { borderTopColor: themeColors.divider },
                          ]}
                          onPress={openAllOperations}
                        >
                          <Text
                            style={[
                              styles.viewAllText,
                              { color: themeColors.actionLink },
                            ]}
                          >
                            Еще
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </>
                  ) : (
                    <View style={styles.emptyRow}>
                      <Ionicons
                        name="calendar-outline"
                        size={24}
                        color={palette.textSecondary}
                      />
                      <Text style={[styles.emptyTitle, { color: palette.textMain }]}>
                        Операции отсутствуют
                      </Text>
                    </View>
                  )}
                </SurfaceCard>

                {isInitialOperationsLoading ? (
                  <MainScreenChartSkeleton />
                ) : (
                  <MonthlySpendingChart
                    monthLabel={monthMeta.label}
                    monthStartMs={monthMeta.startMs}
                    total={monthlyExpenseTrend.total}
                    points={monthlyExpenseTrend.data}
                    peak={monthlyExpenseTrend.peak}
                    labelDays={monthlyExpenseTrend.labelDays}
                    currency={mainCurrencyCode}
                    formatCurrency={formatCurrency}
                    primaryColor={palette.primary}
                    textSecondaryColor={palette.textSecondary}
                    textMainColor={palette.textMain}
                  />
                )}

                {isInitialAccountsLoading ? (
                  <MainScreenAccountGroupsSkeleton />
                ) : (
                  <AccountGroupsSummary
                    totalBalance={walletBalance}
                    currency={mainCurrencyCode}
                    currencySymbol={mainCurrencySymbol}
                    groups={accountGroups}
                    formatCurrency={formatCurrency}
                  />
                )}
              </>
            )}
          </View>
        </Animated.ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 0,
    paddingBottom: 84,
  },
  heroContent: {
    paddingTop: 108,
    paddingBottom: 24,
  },
  contentWrapper: {
    paddingHorizontal: 16,
    marginTop: -24,
    paddingTop: 12,
    paddingBottom: 24,
  },
  cardSpacing: {
    marginBottom: 14,
  },
  historyCardContent: {
    paddingVertical: 6,
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  viewAllButton: {
    marginHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  viewAllText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.23,
  },
  emptyAccountsCard: {
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
  },
  emptyAccountsIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyAccountsTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  emptyAccountsSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  emptyAccountsButton: {
    width: '100%',
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAccountsButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});

export default MainScreen;
