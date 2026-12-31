import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Extrapolation,
  LayoutAnimationConfig,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import type { SearchBarCommands } from 'react-native-screens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useDeleteAccountMutation } from '@/entities/account/queries';
import {
  useDeleteOperationMutation,
  usePatchOperationMutation,
} from '@/entities/operation/queries';
import { encodeOperationModalParam } from '@/entities/operation/navigationPayload';
import {
  FIRST_OPERATION_TOUR_STEPS,
  SpotlightTourOverlay,
  getTourStepProgress,
  useFirstOperationTourStore,
} from '@/features/onboarding';
import {
  useDashboardData,
  useMainScreenSettingsStore,
} from '@/features/dashboard';
import { useReportFilterStore } from '@/features/reports';
import { useTabScrollToTop } from '@/shared/hooks/useTabScrollToTop';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import { useMainAccountSelectionStore } from '@/shared/navigation/mainAccountSelectionStore';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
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
import {
  BalanceSlider,
  type BalanceSliderHandle,
} from './screens/main/components/BalanceSlider';
import { HeroParallaxHeader } from './screens/main/components/HeroParallaxHeader';
import {
  MAIN_HEADER_BOTTOM_PADDING,
  MAIN_HEADER_ROW_HEIGHT,
  MAIN_HEADER_TOP_PADDING,
  MAIN_SEARCH_ACTIVE_HEIGHT,
  MainHeaderBar,
} from './screens/main/components/MainHeaderBar';
import { MainSearchOverlay } from './screens/main/components/MainSearchOverlay';
import {
  QuickActions,
  type QuickActionItem,
} from './screens/main/components/QuickActions';
import { MonthlySpendingChart } from './screens/main/components/MonthlySpendingChart';
import { AccountGroupsSummary } from './screens/main/components/AccountGroupsSummary';
import { MainWidgetContextMenu } from './screens/main/components/MainWidgetContextMenu';
import {
  MainOperationContextMenu,
  OPERATION_ROW_ENTERING,
  OPERATION_ROW_EXITING,
  OPERATION_ROW_LAYOUT,
} from './screens/main/components/MainOperationContextMenu';
import { SlideDissolveContainer } from './screens/main/components/SlideDissolveContainer';
import type { AccountResponse } from './types/account';
import type { HistoryItem } from './utils/operationHelpers';
import { formatCurrency, getCurrencySymbol } from './utils/currency';

const HERO_HEIGHT = 1000;
const DEFAULT_MAIN_BACKDROP_COLOR = '#22252A';

type MainSearchChromeProps = {
  searchOverlayTopOffset: number;
  accounts: readonly AccountResponse[];
  operations: readonly HistoryItem[];
  accountsById: Record<number, AccountResponse>;
  formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
  onOpenProfile: () => void;
  onImportStatement: () => void;
  onOpenScreenSettings: () => void;
  onSelectAccount: (account: AccountResponse) => void;
  onSelectOperation: (item: HistoryItem) => void;
  onOpenAllOperations: () => void;
  onSearchActiveChange?: (active: boolean) => void;
};

const MainSearchChrome = React.memo(function MainSearchChrome({
  searchOverlayTopOffset,
  accounts,
  operations,
  accountsById,
  formatCurrency: formatCurrencyFn,
  onOpenProfile,
  onImportStatement,
  onOpenScreenSettings,
  onSelectAccount,
  onSelectOperation,
  onOpenAllOperations,
  onSearchActiveChange,
}: MainSearchChromeProps) {
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchBarRef = useRef<SearchBarCommands | null>(null);
  const refocusingAfterSubmitRef = useRef(false);

  useEffect(() => {
    onSearchActiveChange?.(isSearchActive);
    useTabBarVisibilityStore.getState().setHidden(isSearchActive);
    return () => {
      onSearchActiveChange?.(false);
      useTabBarVisibilityStore.getState().setHidden(false);
    };
  }, [isSearchActive, onSearchActiveChange]);

  const handleOpenSearch = useCallback(() => {
    refocusingAfterSubmitRef.current = false;
    setIsSearchActive(true);
  }, []);

  const handleSearchSubmit = useCallback(() => {
    refocusingAfterSubmitRef.current = true;
  }, []);

  const handleSearchBlur = useCallback(() => {
    if (refocusingAfterSubmitRef.current) {
      refocusingAfterSubmitRef.current = false;
      searchBarRef.current?.focus();
      return;
    }
    setIsSearchActive(false);
    setSearchQuery('');
  }, []);

  const handleCloseFromNative = useCallback(() => {
    refocusingAfterSubmitRef.current = false;
    setIsSearchActive(false);
    setSearchQuery('');
  }, []);

  const handleProgrammaticClose = useCallback(() => {
    refocusingAfterSubmitRef.current = false;
    if (Platform.OS === 'ios') {
      searchBarRef.current?.cancelSearch();
    }
    Keyboard.dismiss();
    setIsSearchActive(false);
    setSearchQuery('');
  }, []);

  const handleSelectAccount = useCallback(
    (account: AccountResponse) => {
      handleProgrammaticClose();
      onSelectAccount(account);
    },
    [handleProgrammaticClose, onSelectAccount],
  );

  const handleSelectOperation = useCallback(
    (item: HistoryItem) => {
      handleProgrammaticClose();
      onSelectOperation(item);
    },
    [handleProgrammaticClose, onSelectOperation],
  );

  const handleOpenAllOperations = useCallback(() => {
    handleProgrammaticClose();
    onOpenAllOperations();
  }, [handleProgrammaticClose, onOpenAllOperations]);

  return (
    <>
      <MainHeaderBar
        searchBarRef={searchBarRef}
        isSearchActive={isSearchActive}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        onOpenSearch={handleOpenSearch}
        onCloseSearch={handleCloseFromNative}
        onSearchBlur={handleSearchBlur}
        onSearchSubmit={handleSearchSubmit}
        onOpenProfile={onOpenProfile}
        onImportStatement={onImportStatement}
        onOpenScreenSettings={onOpenScreenSettings}
      />

      <MainSearchOverlay
        visible={isSearchActive}
        topOffset={searchOverlayTopOffset}
        query={searchQuery}
        accounts={accounts}
        operations={operations}
        accountsById={accountsById}
        formatCurrency={formatCurrencyFn}
        onSelectAccount={handleSelectAccount}
        onSelectOperation={handleSelectOperation}
        onOpenAllOperations={handleOpenAllOperations}
        onClose={handleProgrammaticClose}
      />
    </>
  );
});

const MainScreen = () => {
  const router = useRouter();
  const insets = useStableSafeAreaInsets();
  const colorScheme = useResolvedColorScheme();
  const themeColors = useThemeColors();
  const deleteAccountMutation = useDeleteAccountMutation();
  const patchOperationMutation = usePatchOperationMutation();
  const deleteOperationMutation = useDeleteOperationMutation();
  const screenSettings = useMainScreenSettingsStore(s => s.settings);
  const hydrateScreenSettings = useMainScreenSettingsStore(s => s.hydrate);
  const setBlockVisible = useMainScreenSettingsStore(s => s.setBlockVisible);
  const setOperationsMaxCount = useMainScreenSettingsStore(
    s => s.setOperationsMaxCount,
  );
  const hideOperation = useMainScreenSettingsStore(s => s.hideOperation);

  const activeTourStep = useFirstOperationTourStore(s => s.activeStep);
  const setTourHasOperationsBlock = useFirstOperationTourStore(
    s => s.setHasOperationsBlock,
  );
  const advanceTourStep = useFirstOperationTourStore(s => s.advanceStep);
  const enterTransactionTourPhase = useFirstOperationTourStore(
    s => s.enterTransactionPhase,
  );
  const dismissTour = useFirstOperationTourStore(s => s.dismissTour);

  const tourRootRef = useRef<ComponentRef<typeof View>>(null);
  const balanceAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const quickActionsRowRef = useRef<ComponentRef<typeof View>>(null);
  const topupActionRef = useRef<ComponentRef<typeof View>>(null);
  const operationsCardAnchorRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    void hydrateScreenSettings();
  }, [hydrateScreenSettings]);

  const { width: windowWidth } = useWindowDimensions();
  const operationsRowWidth = useMemo(
    () =>
      Math.max(
        240,
        windowWidth - SCREEN_HORIZONTAL_PADDING * 2 - StyleSheet.hairlineWidth * 2,
      ),
    [windowWidth],
  );
  const {
    mainCurrencyCode,
    mainCurrencySymbol,
    walletBalance,
    accountsList,
    accountsById,
    allHistorySections,
    sliderData,
    activeSlideIndex,
    setActiveSlideIndex,
    refreshing,
    handleRefresh,
    isInitialAccountsLoading,
    isAccountsError,
    isInitialOperationsLoading,
    hasRatesLoaded,
    hasAccounts,
    historyTotals,
    monthMeta,
    monthlyExpenseTrend,
    accountGroups,
    latestOperationsBySlide,
    hasMoreOperationsBySlide,
    monthlyExpenseTotalsBySlide,
    monthlyExpenseTrendsBySlide,
  } = useDashboardData({
    sliderStatsPeriod: screenSettings.sliderStatsPeriod,
    operationsMaxCount: screenSettings.operationsMaxCount,
    hiddenOperationIds: screenSettings.hiddenOperationIds,
  });

  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const profileNavigatingRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      profileNavigatingRef.current = false;
      return () => {
        setIsScreenFocused(false);
      };
    }, []),
  );

  const iosNativeHeaderInset =
    Platform.OS === 'ios' ? insets.top + MAIN_HEADER_ROW_HEIGHT : 0;
  const scrollRef = useRef<ComponentRef<typeof Reanimated.ScrollView>>(null);
  const balanceSliderRef = useRef<BalanceSliderHandle>(null);
  const scrollY = useSharedValue(-iosNativeHeaderInset);
  const topRestOffsetRef = useRef(-iosNativeHeaderInset);
  const hasUserScrolledSV = useSharedValue(false);
  const lastTopRestSV = useSharedValue(-iosNativeHeaderInset);
  const slideProgress = useSharedValue(0);
  const isSearchActiveSV = useSharedValue(false);
  const heroBottomYSV = useSharedValue(340);
  const swipeStartXSV = useSharedValue(0);
  const swipeStartYSV = useSharedValue(0);
  const swipeStartTimeSV = useSharedValue(0);

  const handleSearchActiveChange = useCallback(
    (active: boolean) => {
      isSearchActiveSV.value = active;
    },
    [isSearchActiveSV],
  );

  const handleHeroLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const bottomY =
        event.nativeEvent.layout.y +
        event.nativeEvent.layout.height +
        iosNativeHeaderInset;
      if (Number.isFinite(bottomY) && bottomY > 0) {
        heroBottomYSV.value = bottomY;
      }
    },
    [heroBottomYSV, iosNativeHeaderInset],
  );

  const headerTotalHeight =
    insets.top +
    MAIN_HEADER_TOP_PADDING +
    MAIN_HEADER_ROW_HEIGHT +
    MAIN_HEADER_BOTTOM_PADDING;
  const androidHeaderVeilHeight = headerTotalHeight + 36;
  const androidHeaderVeilAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [4, 36], [0, 1], Extrapolation.CLAMP),
  }));
  const androidHeaderVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      themeColors.isDark
        ? [
            'rgba(11, 13, 16, 0.94)',
            'rgba(11, 13, 16, 0.86)',
            'rgba(11, 13, 16, 0.64)',
            'rgba(11, 13, 16, 0.3)',
            'rgba(11, 13, 16, 0.08)',
            'rgba(11, 13, 16, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.94)',
            'rgba(245, 246, 250, 0.86)',
            'rgba(245, 246, 250, 0.64)',
            'rgba(245, 246, 250, 0.3)',
            'rgba(245, 246, 250, 0.08)',
            'rgba(245, 246, 250, 0)',
          ],
    [themeColors.isDark],
  );
  const searchOverlayTopOffset =
    insets.top +
    MAIN_HEADER_TOP_PADDING +
    MAIN_SEARCH_ACTIVE_HEIGHT +
    MAIN_HEADER_BOTTOM_PADDING;

  const recordTopRestOffset = useCallback((y: number) => {
    topRestOffsetRef.current = y;
  }, []);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      if (
        Platform.OS === 'ios' &&
        !hasUserScrolledSV.value &&
        y < 0 &&
        Math.abs(y - lastTopRestSV.value) > 0.5
      ) {
        lastTopRestSV.value = y;
        scheduleOnRN(recordTopRestOffset, y);
      }
    },
    onBeginDrag: () => {
      hasUserScrolledSV.value = true;
    },
  });

  const handleScrollToTop = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (Platform.OS !== 'ios') return;
      const y = event.nativeEvent?.contentOffset?.y;
      if (typeof y === 'number' && Number.isFinite(y) && y < 0) {
        topRestOffsetRef.current = y;
        lastTopRestSV.value = y;
      }
    },
    [lastTopRestSV],
  );

  const getTabScrollTopOffset = useCallback(() => topRestOffsetRef.current, []);

  useTabScrollToTop(scrollRef, undefined, getTabScrollTopOffset);

  const allOperations = useMemo(
    () => allHistorySections.flatMap(sec => sec.items),
    [allHistorySections],
  );

  const slidePalettes = useMemo(
    () =>
      sliderData.map(slide =>
        buildFlowlyPalette(slide.color || DEFAULT_MAIN_BACKDROP_COLOR, colorScheme),
      ),
    [sliderData, colorScheme],
  );

  const slidePrimaryColors = useMemo(
    () => slidePalettes.map(p => p.primary),
    [slidePalettes],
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

  const pendingAccountSelection = useMainAccountSelectionStore(
    s => s.pendingSelection,
  );
  const clearPendingSelection = useMainAccountSelectionStore(
    s => s.clearPendingSelection,
  );
  const syncStoreActiveAccountId = useMainAccountSelectionStore(
    s => s.setActiveAccountId,
  );

  useEffect(() => {
    syncStoreActiveAccountId(activeSlideAccountId);
  }, [activeSlideAccountId, syncStoreActiveAccountId]);

  useEffect(() => {
    if (!pendingAccountSelection) return;
    const slideIdx = sliderData.findIndex(
      s => s.accountId === pendingAccountSelection.accountId,
    );
    clearPendingSelection();
    scrollRef.current?.scrollTo({ y: -iosNativeHeaderInset, animated: false });
    if (slideIdx >= 0) {
      balanceSliderRef.current?.scrollToIndex(slideIdx, true);
    }
  }, [
    clearPendingSelection,
    iosNativeHeaderInset,
    pendingAccountSelection,
    sliderData,
  ]);
  const showEmptyAccountsCta =
    !isInitialAccountsLoading && !isAccountsError && !hasAccounts;
  const slideKeys = useMemo(() => sliderData.map(slide => slide.key), [sliderData]);
  const operationsSlideSignatures = useMemo(
    () =>
      sliderData.map((_, idx) => {
        const items = latestOperationsBySlide[idx] ?? [];
        if (items.length === 0) return 'empty';
        return items.map(item => item.id).join(',');
      }),
    [latestOperationsBySlide, sliderData],
  );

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

  const handleOpenSliderReport = useCallback(
    (metric: 'income' | 'expense', accountId: number | null) => {
      void Haptics.selectionAsync().catch(() => {});
      useReportFilterStore.getState().setSelectedAccountId(accountId);
      router.push({
        pathname: '/report-detail',
        params: { metric },
      });
    },
    [router],
  );

  const handleDeleteOperation = useCallback(
    async (item: HistoryItem) => {
      const targetId =
        (item.type === 'transfer' || Boolean(item.transferId)) &&
        item.transferOperationIds &&
        item.transferOperationIds.length > 0
          ? item.transferOperationIds[0]
          : item.id;
      try {
        void Haptics.selectionAsync().catch(() => {});
        await deleteOperationMutation.mutateAsync(targetId);
      } catch (e: unknown) {
        Alert.alert(
          'Ошибка удаления',
          e instanceof Error ? e.message : 'Не удалось удалить операцию',
        );
      }
    },
    [deleteOperationMutation],
  );

  const handleTogglePinOperation = useCallback(
    async (item: HistoryItem) => {
      const isTransfer = item.type === 'transfer' || Boolean(item.transferId);
      const targetId =
        isTransfer &&
        item.transferOperationIds &&
        item.transferOperationIds.length > 0
          ? item.transferOperationIds[0]
          : item.id;
      try {
        void Haptics.selectionAsync().catch(() => {});
        await patchOperationMutation.mutateAsync({
          id: targetId,
          payload: { isPinned: !item.isPinned },
        });
      } catch (e: unknown) {
        Alert.alert(
          'Ошибка',
          e instanceof Error
            ? e.message
            : 'Не удалось изменить закрепление операции',
        );
      }
    },
    [patchOperationMutation],
  );

  const handleDuplicateOperation = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/transactions/new',
        params: {
          operation: encodeOperationModalParam(item, accountsById),
          duplicate: '1',
        },
      });
    },
    [accountsById, router],
  );

  const handleHideOperation = useCallback(
    (item: HistoryItem) => {
      void Haptics.selectionAsync().catch(() => {});
      hideOperation(item.id);
    },
    [hideOperation],
  );

  const renderOperationsSlide = useCallback(
    (index: number, isSlideActive: boolean) => {
      const items = latestOperationsBySlide[index] ?? [];
      const hasMore = hasMoreOperationsBySlide[index] ?? false;
      const emptyMutedColor = themeColors.isDark
        ? 'rgba(255, 255, 255, 0.42)'
        : 'rgba(15, 23, 42, 0.42)';
      return (
        <View>
          <LayoutAnimationConfig skipEntering skipExiting>
            {items.length === 0 ? (
              <Reanimated.View
                key="empty-operations"
                layout={isSlideActive ? OPERATION_ROW_LAYOUT : undefined}
                entering={isSlideActive ? OPERATION_ROW_ENTERING : undefined}
                exiting={isSlideActive ? OPERATION_ROW_EXITING : undefined}
                style={styles.emptyRow}
              >
                <Ionicons name="time" size={22} color={emptyMutedColor} />
                <Text style={[styles.emptyTitle, { color: emptyMutedColor }]}>
                  Нет операций
                </Text>
              </Reanimated.View>
            ) : (
              items.map((item, idx) => (
                <MainOperationContextMenu
                  key={item.id}
                  item={item}
                  accountsById={accountsById}
                  displayAttributes={screenSettings.operationAttributes}
                  operationsMaxCount={screenSettings.operationsMaxCount}
                  isSlideActive={isSlideActive}
                  rowWidth={operationsRowWidth}
                  onPress={openOperationInModal}
                  onChangeMaxCount={setOperationsMaxCount}
                  onTogglePin={handleTogglePinOperation}
                  onDuplicate={handleDuplicateOperation}
                  onHide={handleHideOperation}
                  onDelete={handleDeleteOperation}
                  showDivider={idx < items.length - 1}
                  dividerColor={themeColors.divider}
                />
              ))
            )}
            {hasMore ? (
              <Reanimated.View
                key="view-all-operations"
                layout={isSlideActive ? OPERATION_ROW_LAYOUT : undefined}
                entering={isSlideActive ? OPERATION_ROW_ENTERING : undefined}
                exiting={isSlideActive ? OPERATION_ROW_EXITING : undefined}
              >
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
              </Reanimated.View>
            ) : null}
          </LayoutAnimationConfig>
        </View>
      );
    },
    [
      accountsById,
      handleDeleteOperation,
      handleDuplicateOperation,
      handleHideOperation,
      handleTogglePinOperation,
      hasMoreOperationsBySlide,
      latestOperationsBySlide,
      openAllOperations,
      openOperationInModal,
      operationsRowWidth,
      screenSettings.operationAttributes,
      screenSettings.operationsMaxCount,
      setOperationsMaxCount,
      themeColors.actionLink,
      themeColors.divider,
      themeColors.isDark,
    ],
  );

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
              balanceSliderRef.current?.scrollToIndex(0, false);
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
    setActiveSlideIndex,
  ]);

  const handleAddAccount = useCallback(() => {
    router.push('/transactions/new/account-new');
  }, [router]);

  const handleOpenAccounts = useCallback(() => {
    router.push('/accounts');
  }, [router]);

  const handleOpenProfile = useCallback(() => {
    if (profileNavigatingRef.current) return;
    profileNavigatingRef.current = true;
    router.push('/profile');
  }, [router]);

  const openProfileFromSwipe = useCallback(() => {
    if (profileNavigatingRef.current) return;
    profileNavigatingRef.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push('/profile');
  }, [router]);

  const handleSelectSlide = useCallback(
    (idx: number) => {
      setActiveSlideIndex(idx);
    },
    [setActiveSlideIndex],
  );

  const openProfileGesture = useMemo(
    () =>
      Gesture.Pan()
        .manualActivation(true)
        .onTouchesDown((e, manager) => {
          const touch = e.changedTouches[0];
          if (!touch) return;
          const x = touch.x;
          const y = touch.y;
          swipeStartXSV.value = x;
          swipeStartYSV.value = y;
          swipeStartTimeSV.value = Date.now();
          if (
            isSearchActiveSV.value ||
            (slideProgress.value > 0.15 && x > 36 && y < heroBottomYSV.value)
          ) {
            manager.fail();
          }
        })
        .onTouchesMove((e, manager) => {
          const touch = e.changedTouches[0];
          if (!touch) return;
          if (Date.now() - swipeStartTimeSV.value > 260) {
            manager.fail();
            return;
          }
          const dx = touch.x - swipeStartXSV.value;
          const dy = touch.y - swipeStartYSV.value;
          if ((Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) || dx < -10) {
            manager.fail();
            return;
          }
          if (dx > 24 && dx > Math.abs(dy) * 1.4) {
            manager.activate();
          }
        })
        .onEnd(e => {
          if (
            e.translationX > 65 ||
            (e.translationX > 32 && e.velocityX > 450)
          ) {
            scheduleOnRN(openProfileFromSwipe);
          }
        }),
    [
      heroBottomYSV,
      isSearchActiveSV,
      openProfileFromSwipe,
      slideProgress,
      swipeStartTimeSV,
      swipeStartXSV,
      swipeStartYSV,
    ],
  );

  const handleImportStatement = useCallback(() => {
    router.push('/statement-import');
  }, [router]);

  const handleOpenScreenSettings = useCallback(() => {
    router.push('/main-screen-settings');
  }, [router]);

  const handleRemoveSpendingChart = useCallback(() => {
    setBlockVisible('spendingChart', false);
  }, [setBlockVisible]);

  const handleRemoveAccountGroups = useCallback(() => {
    setBlockVisible('accountGroups', false);
  }, [setBlockVisible]);

  const visibleOrderedBlocks = useMemo(
    () =>
      screenSettings.blockOrder.filter(
        id => id === 'operations' || screenSettings.visibleBlocks[id],
      ),
    [screenSettings.blockOrder, screenSettings.visibleBlocks],
  );

  const handleSelectSearchAccount = useCallback(
    (account: AccountResponse) => {
      const slideIdx = sliderData.findIndex(s => s.accountId === account.id);
      scrollRef.current?.scrollTo({ y: -iosNativeHeaderInset, animated: true });
      if (slideIdx >= 0) {
        balanceSliderRef.current?.scrollToIndex(slideIdx, true);
      }
    },
    [iosNativeHeaderInset, sliderData],
  );

  const handleSelectSearchOperation = useCallback(
    (item: HistoryItem) => {
      Keyboard.dismiss();
      openOperationInModal(item);
    },
    [openOperationInModal],
  );

  const handleOpenAllOperationsFromSearch = useCallback(() => {
    router.push('/all-accounts');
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

  const mainTourMeta =
    activeTourStep &&
    FIRST_OPERATION_TOUR_STEPS[activeTourStep].phase === 'main'
      ? FIRST_OPERATION_TOUR_STEPS[activeTourStep]
      : null;

  const hasOperationsTourBlock =
    !showEmptyAccountsCta && visibleOrderedBlocks.includes('operations');

  useEffect(() => {
    setTourHasOperationsBlock(hasOperationsTourBlock);
  }, [hasOperationsTourBlock, setTourHasOperationsBlock]);

  useEffect(() => {
    if (!mainTourMeta || !isScreenFocused) return;
    if (mainTourMeta.step === 'main-balance') {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [isScreenFocused, mainTourMeta]);

  const handleTourOpenFirstOperation = useCallback(() => {
    enterTransactionTourPhase();
    router.push({
      pathname: '/transactions/new',
      params:
        activeSlideAccountId !== null
          ? { type: 'income', accountId: String(activeSlideAccountId) }
          : { type: 'income', skipDefaultAccount: '1' },
    });
  }, [activeSlideAccountId, enterTransactionTourPhase, router]);

  const activeMainTourTargetRef = useMemo(() => {
    if (!mainTourMeta) return balanceAnchorRef;
    switch (mainTourMeta.step) {
      case 'main-balance':
        return balanceAnchorRef;
      case 'main-quick-actions':
        return quickActionsRowRef;
      case 'main-operations':
        return operationsCardAnchorRef;
      case 'main-create-operation':
        return topupActionRef;
      default:
        return balanceAnchorRef;
    }
  }, [mainTourMeta]);

  const mainTourProgress = mainTourMeta
    ? getTourStepProgress(mainTourMeta.step, hasOperationsTourBlock)
    : { current: 1, total: 8 };

  return (
    <View
      ref={tourRootRef}
      collapsable={false}
      style={[styles.safe, { backgroundColor: palette.baseSurface }]}
    >
      <StatusBar barStyle={palette.isDark ? 'light-content' : 'dark-content'} />

      <GestureDetector gesture={openProfileGesture}>
        <View style={styles.root}>
        {Platform.OS !== 'ios' ? (
          <HeroParallaxHeader
            scrollY={scrollY}
            scrollOffset={iosNativeHeaderInset}
            palettes={slidePalettes}
            slideProgress={slideProgress}
            height={HERO_HEIGHT}
            fadeDistance={880}
            minOpacity={0.22}
            animateShimmer={isScreenFocused}
          />
        ) : null}

        <Reanimated.ScrollView
          ref={scrollRef}
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          alwaysBounceVertical
          bounces
          overScrollMode="always"
          contentInsetAdjustmentBehavior={
            Platform.OS === 'ios' ? 'automatic' : 'never'
          }
          scrollToOverflowEnabled={Platform.OS === 'ios'}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScrollToTop={handleScrollToTop}
          onScroll={scrollHandler}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={palette.heroTextMain}
              colors={[palette.primary]}
              progressViewOffset={
                Platform.OS === 'ios' ? 0 : headerTotalHeight
              }
            />
          }
        >
          <View
            onLayout={handleHeroLayout}
            style={[
              styles.heroContent,
              {
                paddingTop:
                  Platform.OS === 'ios' ? 0 : insets.top + MAIN_HEADER_ROW_HEIGHT,
              },
            ]}
          >
            {isInitialAccountsLoading ? (
              <MainScreenHeroSkeleton />
            ) : (
              <View ref={balanceAnchorRef} collapsable={false}>
                <BalanceSlider
                  ref={balanceSliderRef}
                  slides={sliderData}
                  activeIndex={activeSlideIndex}
                  slideProgress={slideProgress}
                  onSelectSlide={handleSelectSlide}
                  historyTotals={historyTotals}
                  showStats={screenSettings.showSliderStats}
                  statsPeriod={screenSettings.sliderStatsPeriod}
                  isTotalsLoading={isInitialOperationsLoading}
                  hasRatesLoaded={hasRatesLoaded}
                  isFocused={isScreenFocused}
                  formatCurrency={formatCurrency}
                  getCurrencySymbol={getCurrencySymbol}
                  palette={palette}
                  onOpenAccounts={handleOpenAccounts}
                  onPressStat={handleOpenSliderReport}
                />
              </View>
            )}
            <QuickActions
              actions={quickActions}
              rowRef={quickActionsRowRef}
              firstActionRef={topupActionRef}
            />
          </View>

          <View style={styles.contentWrapper}>
            {isAccountsError ? (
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
                    name="cloud-offline-outline"
                    size={26}
                    color={palette.textSecondary}
                  />
                </View>
                <Text
                  style={[
                    styles.emptyAccountsTitle,
                    { color: themeColors.textMain },
                  ]}
                >
                  Нет связи с сервером
                </Text>
                <Text
                  style={[
                    styles.emptyAccountsSubtitle,
                    { color: palette.textSecondary },
                  ]}
                >
                  Не удалось загрузить данные. Проверьте подключение и попробуйте снова.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    void handleRefresh();
                  }}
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
                    Повторить
                  </Text>
                </TouchableOpacity>
              </SurfaceCard>
            ) : showEmptyAccountsCta ? (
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
                {visibleOrderedBlocks.map((blockId, idx) => {
                  const blockMarginBottom =
                    idx < visibleOrderedBlocks.length - 1 ? 14 : 0;
                  const spacingStyle =
                    blockMarginBottom > 0 ? styles.cardSpacing : undefined;

                  if (blockId === 'operations') {
                    return (
                      <View
                        key="operations"
                        ref={operationsCardAnchorRef}
                        collapsable={false}
                        style={spacingStyle}
                      >
                        <SurfaceCard contentStyle={styles.historyCardContent}>
                          {isInitialOperationsLoading ? (
                            <MainScreenOperationsSkeleton
                              count={screenSettings.operationsMaxCount}
                            />
                          ) : (
                            <SlideDissolveContainer
                              slideProgress={slideProgress}
                              activeIndex={activeSlideIndex}
                              slideKeys={slideKeys}
                              contentSignatures={operationsSlideSignatures}
                              renderSlide={renderOperationsSlide}
                            />
                          )}
                        </SurfaceCard>
                      </View>
                    );
                  }

                  if (blockId === 'spendingChart') {
                    if (isInitialOperationsLoading) {
                      return (
                        <View key="spendingChart" style={spacingStyle}>
                          <MainScreenChartSkeleton />
                        </View>
                      );
                    }
                    return (
                      <MainWidgetContextMenu
                        key="spendingChart"
                        title="График расходов"
                        onRemove={handleRemoveSpendingChart}
                        marginBottom={blockMarginBottom}
                      >
                        <MonthlySpendingChart
                          style={styles.noBottomMargin}
                          slideProgress={slideProgress}
                          activeSlideIndex={activeSlideIndex}
                          slideKeys={slideKeys}
                          totalsBySlide={monthlyExpenseTotalsBySlide}
                          trendsBySlide={monthlyExpenseTrendsBySlide}
                          primaryColorsBySlide={slidePrimaryColors}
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
                      </MainWidgetContextMenu>
                    );
                  }

                  if (isInitialAccountsLoading) {
                    return (
                      <View key="accountGroups" style={spacingStyle}>
                        <MainScreenAccountGroupsSkeleton />
                      </View>
                    );
                  }
                  return (
                    <MainWidgetContextMenu
                      key="accountGroups"
                      title="Общее состояние"
                      onRemove={handleRemoveAccountGroups}
                      marginBottom={blockMarginBottom}
                    >
                      <AccountGroupsSummary
                        totalBalance={walletBalance}
                        currency={mainCurrencyCode}
                        currencySymbol={mainCurrencySymbol}
                        groups={accountGroups}
                        formatCurrency={formatCurrency}
                      />
                    </MainWidgetContextMenu>
                  );
                })}
              </>
            )}
          </View>
        </Reanimated.ScrollView>

        {Platform.OS === 'ios' ? (
          <HeroParallaxHeader
            scrollY={scrollY}
            scrollOffset={iosNativeHeaderInset}
            palettes={slidePalettes}
            slideProgress={slideProgress}
            height={HERO_HEIGHT}
            fadeDistance={880}
            minOpacity={0.22}
            animateShimmer={isScreenFocused}
          />
        ) : null}

        {Platform.OS !== 'ios' ? (
          <Reanimated.View
            pointerEvents="none"
            style={[
              styles.androidHeaderVeil,
              { height: androidHeaderVeilHeight },
              androidHeaderVeilAnimatedStyle,
            ]}
          >
            <LinearGradient
              pointerEvents="none"
              colors={androidHeaderVeilColors}
              locations={[0, 0.45, 0.66, 0.8, 0.91, 1]}
              style={StyleSheet.absoluteFill}
            />
          </Reanimated.View>
        ) : null}

        <MainSearchChrome
          searchOverlayTopOffset={searchOverlayTopOffset}
          accounts={accountsList}
          operations={allOperations}
          accountsById={accountsById}
          formatCurrency={formatCurrency}
          onOpenProfile={handleOpenProfile}
          onImportStatement={handleImportStatement}
          onOpenScreenSettings={handleOpenScreenSettings}
          onSelectAccount={handleSelectSearchAccount}
          onSelectOperation={handleSelectSearchOperation}
          onOpenAllOperations={handleOpenAllOperationsFromSearch}
          onSearchActiveChange={handleSearchActiveChange}
        />
        </View>
      </GestureDetector>

      {mainTourMeta ? (
        <SpotlightTourOverlay
          visible={Boolean(isScreenFocused && !isInitialAccountsLoading)}
          containerRef={tourRootRef}
          targetRef={activeMainTourTargetRef}
          stepKey={mainTourMeta.step}
          stepNumber={mainTourProgress.current}
          totalSteps={mainTourProgress.total}
          title={mainTourMeta.title}
          body={mainTourMeta.body}
          primaryLabel={mainTourMeta.primaryLabel}
          sfSymbol={mainTourMeta.sfSymbol}
          ionicon={mainTourMeta.ionicon}
          borderRadius={mainTourMeta.borderRadius}
          padding={mainTourMeta.padding}
          preferredPlacement={mainTourMeta.preferredPlacement}
          topInset={insets.top + 8}
          bottomInset={Math.max(insets.bottom, 16) + 74}
          onPrimaryPress={
            mainTourMeta.step === 'main-create-operation'
              ? handleTourOpenFirstOperation
              : advanceTourStep
          }
          onTargetPress={
            mainTourMeta.step === 'main-create-operation'
              ? handleTourOpenFirstOperation
              : undefined
          }
          onDismiss={dismissTour}
        />
      ) : null}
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
    zIndex: 1,
  },
  androidHeaderVeil: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingBottom: Platform.OS === 'ios' ? 0 : 8,
  },
  heroContent: {
    paddingBottom: 12,
  },
  contentWrapper: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 0,
    paddingBottom: 20,
  },
  cardSpacing: {
    marginBottom: 14,
  },
  noBottomMargin: {
    marginBottom: 0,
  },
  historyCardContent: {
    paddingVertical: 6,
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 19,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.25,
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
