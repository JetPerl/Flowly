import React, { startTransition, useCallback, useMemo, useRef } from 'react';
import {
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
import { encodeOperationModalParam } from '@/entities/operation/navigationPayload';
import { useDashboardData } from '@/features/dashboard';
import {
  APP_FONT_FAMILY,
  buildFlowlyPalette,
  FLOWLY_PRESET_ORDER,
  useResolvedColorScheme,
  useThemeColors,
} from '@/shared/theme';
import { SurfaceCard } from '@/shared/ui';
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

const MainScreen = () => {
  const router = useRouter();
  const colorScheme = useResolvedColorScheme();
  const themeColors = useThemeColors();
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
    historyTotals,
    monthMeta,
    monthlyExpenseTrend,
    accountGroups,
    latestOperations,
  } = useDashboardData();

  const scrollY = useRef(new Animated.Value(0)).current;
  const slideProgress = useSharedValue(0);

  const slidePalettes = useMemo(
    () =>
      sliderData.map((slide, idx) => {
        const fallbackPreset = FLOWLY_PRESET_ORDER[idx % FLOWLY_PRESET_ORDER.length];
        return buildFlowlyPalette(slide.color || fallbackPreset, colorScheme);
      }),
    [sliderData, colorScheme],
  );

  const palette =
    slidePalettes[activeSlideIndex] ??
    slidePalettes[0] ??
    buildFlowlyPalette('emerald', colorScheme);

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

  const quickActions = useMemo<QuickActionItem[]>(
    () => [
      {
        key: 'topup',
        label: 'Пополнить',
        icon: { family: 'material', name: 'add', size: 26 },
        onPress: () => router.push({ pathname: '/transactions/new', params: { type: 'income' } }),
      },
      {
        key: 'transfer',
        label: 'Перевод',
        icon: { family: 'fa6', name: 'shuffle', size: 20 },
        onPress: () =>
          router.push({ pathname: '/transactions/new', params: { type: 'transfer' } }),
      },
      {
        key: 'requisites',
        label: 'Реквизиты',
        icon: { family: 'ionicons', name: 'business-outline' },
        onPress: () => router.push('/all-accounts'),
      },
      {
        key: 'more',
        label: 'Еще',
        icon: { family: 'ionicons', name: 'ellipsis-horizontal' },
        onPress: () => router.push('/all-accounts'),
      },
    ],
    [router],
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
            <QuickActions actions={quickActions} />
          </View>

          <View style={styles.contentWrapper}>
            <SurfaceCard
              style={styles.cardSpacing}
              contentStyle={styles.historyCardContent}
            >
              {latestOperations.length > 0 ? (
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
                      onPress={() => router.push('/all-accounts')}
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

            <AccountGroupsSummary
              totalBalance={walletBalance}
              currency={mainCurrencyCode}
              currencySymbol={mainCurrencySymbol}
              groups={accountGroups}
              formatCurrency={formatCurrency}
            />
          </View>
        </Animated.ScrollView>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.fab, { backgroundColor: palette.primary }]}
          onPress={() => router.push('/transactions/new')}
        >
          <Text style={styles.fabPlus}>＋</Text>
        </TouchableOpacity>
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
  fab: {
    position: 'absolute',
    marginBottom: 64,
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fabPlus: {
    fontFamily: APP_FONT_FAMILY,
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 28,
    fontWeight: '600',
  },
});

export default MainScreen;
