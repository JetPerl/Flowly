import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { encodeOperationModalParam } from '@/entities/operation/navigationPayload';
import {
  useDeleteOperationMutation,
  usePatchOperationMutation,
} from '@/entities/operation/queries';
import { useMainScreenSettingsStore } from '@/features/dashboard';
import {
  MONTH_BAR_HEIGHT,
  OperationsMonthStrip,
  PINNED_MONTH_KEY,
  buildMeasuredSectionBottoms,
  computeSectionTopOffset,
  formatOperationOrgAndNote,
  formatOperationTimeHHMM,
  resolveTopSectionAtScrollOffset,
  resolveTopSectionIndexFromBottoms,
  setOperationsFilterSession,
  useOperationsFeed,
  type DayFeedSection,
  type MonthTabItem,
} from '@/features/operations';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  OperationsListFooterSkeleton,
  OperationsListSkeleton,
  SearchEmptyStateCard,
} from '@/shared/ui';
import { OperationIcon } from './components/operations';
import { MainOperationContextMenu } from './screens/main/components/MainOperationContextMenu';
import { getOperationTitle, type HistoryItem } from './utils';

const NAV_ROW_HEIGHT = 44;
const LIST_TOP_GAP = 6;
const SF_PRO_FONT = APP_FONT_FAMILY;
// Phase 1: filter fades out while search capsule collapses vertically (height)
const FILTER_FADE_START = 0;
const FILTER_FADE_END = 28;
const SEARCH_COLLAPSE_START = 0;
const SEARCH_COLLAPSE_END = 42;
const SEARCH_CONTENT_FADE_START = 4;
const SEARCH_CONTENT_FADE_END = 24;
const SEARCH_FADE_START = 22;
const SEARCH_FADE_END = 42;
// Phase 2: large title collapses and unified header (compact title + month capsules) opens as one piece
const LARGE_TITLE_FADE_START = 30;
const LARGE_TITLE_FADE_END = 62;
const UNIFIED_HEADER_START = 38;
const UNIFIED_HEADER_END = 72;
const UNIFIED_HEADER_INTERACTIVE_Y = 48;

const AllAccountsScreen = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ accountId?: string | string[] }>();
  const initialAccountIds = useMemo<number[] | null>(() => {
    const raw = Array.isArray(params.accountId)
      ? params.accountId[0]
      : params.accountId;
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return [parsed];
  }, [params.accountId]);
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const rowWidth = Math.max(
    240,
    Math.round(
      windowWidth - SCREEN_HORIZONTAL_PADDING * 2 - StyleSheet.hairlineWidth * 2,
    ),
  );
  const liquidGlassEnabled = useMemo(
    () => Platform.OS === 'ios' && isLiquidGlassAvailable(),
    [],
  );
  const [contextMenuReady, setContextMenuReady] = useState(Platform.OS !== 'ios');

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let done = false;
    const markReady = () => {
      if (done) return;
      done = true;
      setContextMenuReady(true);
    };
    const nav = navigation as unknown as {
      addListener?: (
        event: 'transitionEnd',
        callback: (e: { data?: { closing?: boolean } }) => void,
      ) => () => void;
    };
    const unsubscribe =
      typeof nav.addListener === 'function'
        ? nav.addListener('transitionEnd', event => {
            if (!event?.data?.closing) {
              markReady();
            }
          })
        : undefined;
    const fallbackTimer = setTimeout(markReady, 450);
    return () => {
      unsubscribe?.();
      clearTimeout(fallbackTimer);
    };
  }, [navigation]);

  const hiddenOperationIds = useMainScreenSettingsStore(
    s => s.settings.hiddenOperationIds,
  );
  const hydrateScreenSettings = useMainScreenSettingsStore(s => s.hydrate);
  const hideOperation = useMainScreenSettingsStore(s => s.hideOperation);
  const deleteOperationMutation = useDeleteOperationMutation();
  const patchOperationMutation = usePatchOperationMutation();

  useEffect(() => {
    void hydrateScreenSettings();
  }, [hydrateScreenSettings]);

  const {
    accountsList,
    accountsById,
    sections,
    monthTabs,
    selectedAccountIds,
    setSelectedAccountIds,
    loading,
    loadingMore,
    loadMoreError,
    hasNextPage,
    refreshing,
    searchQuery,
    setSearchQuery,
    hasQuery,
    handleRefresh,
    handleLoadMore,
  } = useOperationsFeed(100, initialAccountIds, hiddenOperationIds);

  const [unifiedHeaderVisible, setUnifiedHeaderVisible] = useState(false);
  const [activeMonthKey, setActiveMonthKey] = useState<string | null>(null);

  const flatListRef = useRef<FlatList<DayFeedSection>>(null);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const sectionsRef = useRef<DayFeedSection[]>(sections);
  const sectionHeightsRef = useRef<Record<string, number>>({});
  const listHeaderHeightRef = useRef(0);
  const activeDayIdRef = useRef<string | null>(null);
  const activeMonthKeyRef = useRef<string | null>(null);
  const unifiedHeaderVisibleRef = useRef(false);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);
  const sectionBottomsSV = useSharedValue<number[]>([]);
  const sectionCountSV = useSharedValue(sections.length);
  const contentTopOffsetSV = useSharedValue(0);
  const stickyProbeOffsetSV = useSharedValue(0);
  const isProgrammaticScrollSV = useSharedValue(0);
  const lastUnifiedVisibleSV = useSharedValue(0);
  const lastTopSectionIdxSV = useSharedValue(-1);

  const hasMonthTabs = monthTabs.length > 0;
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const stickyTotalHeight = headerHeight + MONTH_BAR_HEIGHT;
  const unifiedHeaderHeight = hasMonthTabs ? stickyTotalHeight : headerHeight;
  const listTopPaddingRef = useRef(listTopPadding);
  const stickyTotalHeightRef = useRef(stickyTotalHeight);
  listTopPaddingRef.current = listTopPadding;
  stickyTotalHeightRef.current = stickyTotalHeight;
  const hasActiveFilter =
    selectedAccountIds !== null &&
    selectedAccountIds.length > 0 &&
    selectedAccountIds.length < accountsList.length;

  const syncSectionBottomsSV = useCallback(() => {
    sectionCountSV.value = sectionsRef.current.length;
    sectionBottomsSV.value = buildMeasuredSectionBottoms(
      sectionsRef.current,
      sectionHeightsRef.current,
    );
  }, [sectionBottomsSV, sectionCountSV]);

  useEffect(() => {
    contentTopOffsetSV.value = listTopPadding + listHeaderHeightRef.current;
  }, [contentTopOffsetSV, listTopPadding]);

  useEffect(() => {
    stickyProbeOffsetSV.value = stickyTotalHeight + 6;
  }, [stickyProbeOffsetSV, stickyTotalHeight]);

  useEffect(() => {
    sectionsRef.current = sections;
    syncSectionBottomsSV();
  }, [sections, syncSectionBottomsSV]);

  // Clear cached section heights whenever filtering/searching/hiding changes the card sizes
  useEffect(() => {
    sectionHeightsRef.current = {};
    lastTopSectionIdxSV.value = -1;
    syncSectionBottomsSV();
  }, [
    hiddenOperationIds,
    lastTopSectionIdxSV,
    searchQuery,
    selectedAccountIds,
    syncSectionBottomsSV,
  ]);

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) {
        clearTimeout(programmaticTimerRef.current);
      }
    };
  }, []);

  // Initialize active date & month to the newest visible section when data arrives or filter resets
  useEffect(() => {
    if (sections.length === 0) {
      activeDayIdRef.current = null;
      activeMonthKeyRef.current = null;
      setActiveMonthKey(null);
      return;
    }
    const validDayIds = new Set(sections.map(s => s.id));
    if (!activeDayIdRef.current || !validDayIds.has(activeDayIdRef.current)) {
      activeDayIdRef.current = sections[0].id;
    }
    const validKeys = new Set(monthTabs.map(t => t.monthKey));
    if (!activeMonthKeyRef.current || !validKeys.has(activeMonthKeyRef.current)) {
      const newestKey = monthTabs[monthTabs.length - 1]?.monthKey ?? null;
      activeMonthKeyRef.current = newestKey;
      setActiveMonthKey(newestKey);
    }
  }, [monthTabs, sections]);

  const applyTopSectionFromScroll = useCallback(
    (section: DayFeedSection, triggerHaptic: boolean) => {
      if (section.id && section.id !== activeDayIdRef.current) {
        const hadPreviousDay = activeDayIdRef.current !== null;
        activeDayIdRef.current = section.id;
        if (triggerHaptic && hadPreviousDay) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        }
      }

      if (
        section.monthKey &&
        section.monthKey !== 'unknown' &&
        section.monthKey !== PINNED_MONTH_KEY &&
        section.monthKey !== activeMonthKeyRef.current
      ) {
        activeMonthKeyRef.current = section.monthKey;
        setActiveMonthKey(section.monthKey);
      }
    },
    [],
  );

  const handleScrollBeginDrag = useCallback(() => {
    if (isProgrammaticScrollRef.current) {
      isProgrammaticScrollRef.current = false;
      if (programmaticTimerRef.current) {
        clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
    }
  }, []);

  const handleUnifiedHeaderVisibilityChange = useCallback((visible: boolean) => {
    if (visible !== unifiedHeaderVisibleRef.current) {
      unifiedHeaderVisibleRef.current = visible;
      setUnifiedHeaderVisible(visible);
    }
  }, []);

  const handleTopSectionIndexChange = useCallback(
    (index: number, triggerHaptic: boolean) => {
      if (isProgrammaticScrollRef.current) return;
      const topSection = sectionsRef.current[index];
      if (topSection) {
        applyTopSectionFromScroll(topSection, triggerHaptic);
      }
    },
    [applyTopSectionFromScroll],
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

      const nextUnified = y >= UNIFIED_HEADER_INTERACTIVE_Y ? 1 : 0;
      if (nextUnified !== lastUnifiedVisibleSV.value) {
        lastUnifiedVisibleSV.value = nextUnified;
        scheduleOnRN(handleUnifiedHeaderVisibilityChange, nextUnified === 1);
      }

      if (isProgrammaticScrollSV.value === 1) return;

      const resolvedIdx = resolveTopSectionIndexFromBottoms(
        sectionBottomsSV.value,
        sectionCountSV.value,
        contentTopOffsetSV.value,
        y + stickyProbeOffsetSV.value,
      );
      if (resolvedIdx >= 0 && resolvedIdx !== lastTopSectionIdxSV.value) {
        lastTopSectionIdxSV.value = resolvedIdx;
        scheduleOnRN(
          handleTopSectionIndexChange,
          resolvedIdx,
          y >= UNIFIED_HEADER_START,
        );
      }
    },
    onBeginDrag: () => {
      isProgrammaticScrollSV.value = 0;
      scheduleOnRN(handleScrollBeginDrag);
    },
  });

  const handleSelectMonthTab = useCallback(
    (tab: MonthTabItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });

      const targetSection = sections[tab.firstSectionIndex];
      if (targetSection) {
        activeDayIdRef.current = targetSection.id;
      }
      activeMonthKeyRef.current = tab.monthKey;
      setActiveMonthKey(tab.monthKey);

      isProgrammaticScrollRef.current = true;
      isProgrammaticScrollSV.value = 1;
      lastTopSectionIdxSV.value = tab.firstSectionIndex;
      if (programmaticTimerRef.current) {
        clearTimeout(programmaticTimerRef.current);
      }
      programmaticTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
        isProgrammaticScrollSV.value = 0;
        programmaticTimerRef.current = null;
      }, 700);

      if (tab.firstSectionIndex >= 0 && tab.firstSectionIndex < sections.length) {
        const contentTopOffset = listTopPadding + listHeaderHeightRef.current;
        const exactTop = computeSectionTopOffset(
          sections,
          sectionHeightsRef.current,
          contentTopOffset,
          tab.firstSectionIndex,
        );

        if (exactTop !== null) {
          flatListRef.current?.scrollToOffset({
            offset: Math.max(0, exactTop - stickyTotalHeight - 6),
            animated: true,
          });
        } else {
          flatListRef.current?.scrollToIndex({
            index: tab.firstSectionIndex,
            animated: true,
            viewPosition: 0,
            viewOffset: stickyTotalHeight + 6,
          });
        }
      }
    },
    [
      isProgrammaticScrollSV,
      lastTopSectionIdxSV,
      listTopPadding,
      sections,
      stickyTotalHeight,
    ],
  );

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 1,
    minimumViewTime: 0,
  }).current;

  // Fallback when jumping past unmeasured virtualized sections
  const handleViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{
        item: unknown;
        index?: number | null;
        isViewable: boolean;
      }>;
    }) => {
      if (isProgrammaticScrollRef.current || viewableItems.length === 0) return;

      const contentTopOffset = listTopPaddingRef.current + listHeaderHeightRef.current;
      const probeY = scrollY.value + stickyTotalHeightRef.current + 6;
      const exactResolved = resolveTopSectionAtScrollOffset(
        sectionsRef.current,
        sectionHeightsRef.current,
        contentTopOffset,
        probeY,
      );
      if (exactResolved) return;

      let topToken: {
        item: DayFeedSection;
        index: number;
      } | null = null;
      for (const token of viewableItems) {
        if (!token.isViewable || typeof token.index !== 'number') continue;
        if (topToken === null || token.index < topToken.index) {
          topToken = {
            item: token.item as DayFeedSection,
            index: token.index,
          };
        }
      }

      const topSection = topToken?.item;
      if (!topSection) return;

      if (topSection.id && topSection.id !== activeDayIdRef.current) {
        const hadPreviousDay = activeDayIdRef.current !== null;
        activeDayIdRef.current = topSection.id;
        if (unifiedHeaderVisibleRef.current && hadPreviousDay) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        }
      }

      const topMonthKey = topSection.monthKey;
      if (
        topMonthKey &&
        topMonthKey !== 'unknown' &&
        topMonthKey !== PINNED_MONTH_KEY &&
        topMonthKey !== activeMonthKeyRef.current
      ) {
        activeMonthKeyRef.current = topMonthKey;
        setActiveMonthKey(topMonthKey);
      }
    },
  ).current;

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      flatListRef.current?.scrollToOffset({
        offset: Math.max(0, info.averageItemLength * info.index),
        animated: true,
      });
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: info.index,
          animated: true,
          viewPosition: 0,
          viewOffset: stickyTotalHeight + 6,
        });
      }, 120);
    },
    [stickyTotalHeight],
  );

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

  const openFiltersModal = useCallback(() => {
    setOperationsFilterSession({
      accounts: accountsList,
      selectedAccountIds,
      onApply: setSelectedAccountIds,
    });
    router.push('/operations-filter');
  }, [accountsList, router, selectedAccountIds, setSelectedAccountIds]);

  // Phase 1: filter fades out & search capsule smoothly collapses vertically (in height)
  const searchCapsuleAnimatedStyle = useAnimatedStyle(() => {
    const h = interpolate(
      scrollY.value,
      [SEARCH_COLLAPSE_START, SEARCH_COLLAPSE_END],
      [44, 8],
      Extrapolation.CLAMP,
    );
    return {
      height: h,
      borderRadius: h / 2,
      opacity: interpolate(
        scrollY.value,
        [SEARCH_FADE_START, SEARCH_FADE_END],
        [1, 0],
        Extrapolation.CLAMP,
      ),
    };
  });

  const searchContentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [SEARCH_CONTENT_FADE_START, SEARCH_CONTENT_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  const filterSlotAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [FILTER_FADE_START, FILTER_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          scrollY.value,
          [FILTER_FADE_START, FILTER_FADE_END],
          [1, 0.84],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  // Phase 2: large title collapses simultaneously as the unified header (compact title + month capsules) opens as one piece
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

  // Same translateY as unifiedHeaderAnimatedStyle, WITHOUT opacity animation,
  // so GlassView inside OperationsMonthStrip always keeps ancestor alpha = 1 on iOS 26.
  const monthStripMotionStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(unifiedRevealProgress.value, [0, 1], [-10, 0]) },
    ],
  }));

  const screenBg = pagePalette.background;
  const cardBg = pagePalette.block;
  const secondaryTextColor = pagePalette.textSecondary;
  const filterBlue = colors.isDark ? '#3B82F6' : '#2563EB';
  const blurTint = colors.isDark ? 'dark' : 'default';
  const headerFeatherHeight = unifiedHeaderHeight + 40;
  // Ultra-fine progressive blur ramp ending at intensity 1 well above the gradient's smooth ease-out tail
  const progressiveBlurBands = useMemo(
    () => [
      { key: 'b1', height: Math.max(0, unifiedHeaderHeight - 44), intensity: 16 },
      { key: 'b2', height: Math.max(0, unifiedHeaderHeight - 32), intensity: 14 },
      { key: 'b3', height: Math.max(0, unifiedHeaderHeight - 20), intensity: 11 },
      { key: 'b4', height: Math.max(0, unifiedHeaderHeight - 10), intensity: 8 },
      { key: 'b5', height: Math.max(0, unifiedHeaderHeight - 2), intensity: 6 },
      { key: 'b6', height: unifiedHeaderHeight + 5, intensity: 4 },
      { key: 'b7', height: unifiedHeaderHeight + 11, intensity: 3 },
      { key: 'b8', height: unifiedHeaderHeight + 17, intensity: 2 },
      { key: 'b9', height: unifiedHeaderHeight + 22, intensity: 1 },
    ],
    [unifiedHeaderHeight],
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

  const renderOperationRowContent = useCallback(
    (item: HistoryItem, { isPreview }: { isPreview: boolean }) => {
      const isTransfer = item.type === 'transfer' || Boolean(item.transferId);
      const title = getOperationTitle(item);
      const timeLabel = formatOperationTimeHHMM(item);
      const accountLabel = isTransfer
        ? `${item.transferFromAccountName || item.account || 'Счёт'} → ${item.transferToAccountName || item.recipient || 'Счёт'}`
        : item.account || 'Счёт';
      const metaLine = timeLabel ? `${timeLabel} · ${accountLabel}` : accountLabel;
      const orgAndNote = formatOperationOrgAndNote(item);
      const transferFromLabel = item.transferFromLabel || item.amountLabel;
      const transferToLabel = item.transferToLabel || '';
      const hasFlags = Boolean(item.photoUrl || item.isPinned);

      return (
        <View style={styles.historyRow}>
          <View style={styles.iconWrapper}>
            <OperationIcon
              item={item}
              accountsById={accountsById}
              ringColor={isPreview ? pagePalette.blockElevated : cardBg}
            />
          </View>

          <View style={styles.historyContent}>
            <View style={styles.historyTitleRow}>
              <View style={styles.historyTitleLeft}>
                <Text
                  style={[styles.historyTitle, { color: colors.textMain }]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {hasFlags ? (
                  <View style={styles.historyFlags}>
                    {item.photoUrl ? (
                      <Ionicons
                        name="camera"
                        size={14}
                        color={secondaryTextColor}
                      />
                    ) : null}
                    {item.isPinned ? (
                      <MaterialCommunityIcons
                        name="pin"
                        size={14}
                        color={secondaryTextColor}
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>

              <Text
                style={[
                  styles.historyTitleAmount,
                  {
                    color:
                      item.type === 'income' ? colors.income : colors.expense,
                  },
                ]}
                numberOfLines={1}
              >
                {isTransfer ? transferFromLabel : item.amountLabel}
              </Text>
            </View>

            <View style={styles.historyMetaRow}>
              <Text
                style={[styles.historyMeta, { color: secondaryTextColor }]}
                numberOfLines={1}
              >
                {metaLine}
              </Text>
              {isTransfer && transferToLabel ? (
                <Text
                  style={[styles.historyMetaAmount, { color: colors.income }]}
                  numberOfLines={1}
                >
                  {transferToLabel}
                </Text>
              ) : null}
            </View>

            {orgAndNote ? (
              <Text
                style={[styles.historySubtitle, { color: secondaryTextColor }]}
                numberOfLines={1}
              >
                {orgAndNote}
              </Text>
            ) : null}
          </View>
        </View>
      );
    },
    [
      accountsById,
      cardBg,
      colors.expense,
      colors.income,
      colors.textMain,
      pagePalette.blockElevated,
      secondaryTextColor,
    ],
  );

  const renderDaySection = useCallback(
    ({ item: section }: ListRenderItemInfo<DayFeedSection>) => (
      <View
        style={styles.daySection}
        onLayout={e => {
          const nextHeight = e.nativeEvent.layout.height;
          if (Math.abs((sectionHeightsRef.current[section.id] ?? 0) - nextHeight) > 0.5) {
            sectionHeightsRef.current[section.id] = nextHeight;
            syncSectionBottomsSV();
          }
        }}
      >
        <View style={styles.dayHeaderRow}>
          <Text style={[styles.dayHeaderTitle, { color: colors.textMain }]}>
            {section.dateLabel}
          </Text>
          {section.totalLabel ? (
            <Text
              style={[styles.dayHeaderTotal, { color: secondaryTextColor }]}
              numberOfLines={1}
            >
              {section.totalLabel}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.dayCard,
            {
              backgroundColor: cardBg,
              borderColor: colors.cardBorder,
            },
          ]}
        >
          {section.items.map(op => (
            <MainOperationContextMenu
              key={op.id}
              item={op}
              accountsById={accountsById}
              isSlideActive
              rowWidth={rowWidth}
              enableLayoutAnimation={false}
              useInlinePreview
              previewSurfaceColor={cardBg}
              deferNativeMenu={!contextMenuReady}
              renderRow={renderOperationRowContent}
              onPress={openOperationInModal}
              onTogglePin={handleTogglePinOperation}
              onDuplicate={handleDuplicateOperation}
              onHide={handleHideOperation}
              onDelete={handleDeleteOperation}
            />
          ))}
        </View>
      </View>
    ),
    [
      accountsById,
      cardBg,
      colors.cardBorder,
      colors.textMain,
      contextMenuReady,
      handleDeleteOperation,
      syncSectionBottomsSV,
      handleDuplicateOperation,
      handleHideOperation,
      handleTogglePinOperation,
      openOperationInModal,
      renderOperationRowContent,
      rowWidth,
      secondaryTextColor,
    ],
  );

  const keyExtractor = useCallback((section: DayFeedSection) => section.id, []);

  const searchInputRow = useMemo(
    () => (
      <Animated.View style={[styles.searchInnerRow, searchContentAnimatedStyle]}>
        <Ionicons name="search" size={18} color={secondaryTextColor} />
        <TextInput
          ref={searchInputRef}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Поиск"
          placeholderTextColor={secondaryTextColor}
          keyboardAppearance={colors.isDark ? 'dark' : 'light'}
          selectionColor={pagePalette.textPrimary}
          returnKeyType="search"
          autoCorrect={false}
          style={[
            styles.searchInput,
            { color: colors.textMain },
            searchQuery.length > 0 && styles.searchInputFilled,
          ]}
        />
        {searchQuery.length > 0 ? (
          <TouchableOpacity
            onPress={() => setSearchQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Очистить поиск"
          >
            <Ionicons
              name="close-circle"
              size={18}
              color={secondaryTextColor}
            />
          </TouchableOpacity>
        ) : null}
      </Animated.View>
    ),
    [
      colors.isDark,
      colors.textMain,
      pagePalette.textPrimary,
      searchContentAnimatedStyle,
      searchQuery,
      secondaryTextColor,
      setSearchQuery,
    ],
  );

  const listHeader = useMemo(
    () => (
      <View
        style={styles.listHeaderWrap}
        onLayout={e => {
          const nextHeight = e.nativeEvent.layout.height;
          listHeaderHeightRef.current = nextHeight;
          contentTopOffsetSV.value = listTopPadding + nextHeight;
        }}
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: colors.textMain }]}>
            Операции
          </Text>
        </Animated.View>

        <View
          pointerEvents={unifiedHeaderVisible ? 'none' : 'auto'}
          style={styles.searchFilterRow}
        >
          <View style={styles.searchSlot}>
            <Animated.View style={[styles.searchCapsuleAnimated, searchCapsuleAnimatedStyle]}>
              <Pressable
                onPress={() => searchInputRef.current?.focus()}
                style={styles.searchPillOuter}
                accessibilityRole="search"
              >
                {liquidGlassEnabled ? (
                  <GlassView
                    key={colors.isDark ? 'search-glass-dark' : 'search-glass-light'}
                    glassEffectStyle="regular"
                    colorScheme={colors.isDark ? 'dark' : 'light'}
                    tintColor={
                      colors.isDark
                        ? 'rgba(22, 22, 24, 0.78)'
                        : 'rgba(255, 255, 255, 0.65)'
                    }
                    isInteractive
                    style={styles.searchGlassPill}
                  >
                    {searchInputRow}
                  </GlassView>
                ) : (
                  <View
                    style={[
                      styles.searchPill,
                      {
                        backgroundColor: cardBg,
                        borderColor: colors.cardBorder,
                      },
                    ]}
                  >
                    {searchInputRow}
                  </View>
                )}
              </Pressable>
            </Animated.View>
          </View>

          <Animated.View style={[styles.filterSlot, filterSlotAnimatedStyle]}>
            <Pressable
              onPress={openFiltersModal}
              accessibilityRole="button"
              accessibilityLabel="Фильтры"
              style={({ pressed }) => [
                styles.filterOuter,
                !liquidGlassEnabled && pressed && styles.filterPressed,
              ]}
            >
              {liquidGlassEnabled ? (
                <GlassView
                  glassEffectStyle="regular"
                  tintColor={filterBlue}
                  colorScheme={colors.isDark ? 'dark' : 'light'}
                  isInteractive
                  style={styles.filterCircle}
                >
                  <View
                    style={[
                      styles.filterCircleFill,
                      { backgroundColor: filterBlue },
                    ]}
                  >
                    <Ionicons name="filter" size={19} color="#FFFFFF" />
                    {hasActiveFilter ? <View style={styles.filterActiveDot} /> : null}
                  </View>
                </GlassView>
              ) : (
                <View style={[styles.filterCircle, { backgroundColor: filterBlue }]}>
                  <Ionicons name="filter" size={19} color="#FFFFFF" />
                  {hasActiveFilter ? <View style={styles.filterActiveDot} /> : null}
                </View>
              )}
            </Pressable>
          </Animated.View>
        </View>
      </View>
    ),
    [
      cardBg,
      colors.cardBorder,
      colors.isDark,
      colors.textMain,
      contentTopOffsetSV,
      filterBlue,
      filterSlotAnimatedStyle,
      listTopPadding,
      hasActiveFilter,
      largeTitleAnimatedStyle,
      liquidGlassEnabled,
      openFiltersModal,
      searchCapsuleAnimatedStyle,
      searchInputRow,
      unifiedHeaderVisible,
    ],
  );

  const listEmpty = useMemo(() => {
    if (loading) {
      return <OperationsListSkeleton groups={2} rowsPerGroup={4} />;
    }
    if (hasQuery) {
      return <SearchEmptyStateCard query={searchQuery} variant="page" />;
    }
    if (hasActiveFilter) {
      return (
        <SearchEmptyStateCard
          variant="page"
          subtitle="По выбранным фильтрам ничего не найдено"
        />
      );
    }
    return (
      <View style={styles.emptyState}>
        <View
          style={[
            styles.historyEmptyRowIcon,
            { backgroundColor: colors.iconSurface },
          ]}
        >
          <Ionicons name="calendar-outline" size={24} color={secondaryTextColor} />
        </View>
        <Text style={[styles.emptyText, { color: secondaryTextColor }]}>
          Операции отсутствуют
        </Text>
      </View>
    );
  }, [colors.iconSurface, hasActiveFilter, hasQuery, loading, searchQuery, secondaryTextColor]);

  const listFooter = useMemo(() => {
    if (loadingMore) {
      return <OperationsListFooterSkeleton />;
    }
    if (loadMoreError && hasNextPage) {
      return (
        <TouchableOpacity
          style={styles.footerWrap}
          activeOpacity={0.7}
          onPress={handleLoadMore}
        >
          <Text style={[styles.loadMoreText, { color: colors.danger }]}>
            Не удалось догрузить операции · Повторить
          </Text>
        </TouchableOpacity>
      );
    }
    if (hasNextPage && sections.length > 0) {
      return (
        <TouchableOpacity
          style={styles.footerWrap}
          activeOpacity={0.7}
          onPress={handleLoadMore}
        >
          <Text style={[styles.loadMoreText, { color: pagePalette.textPrimary }]}>
            Загрузить ещё
          </Text>
        </TouchableOpacity>
      );
    }
    return undefined;
  }, [
    colors.danger,
    handleLoadMore,
    hasNextPage,
    loadMoreError,
    loadingMore,
    pagePalette.textPrimary,
    sections.length,
  ]);

  return (
    <View style={[styles.container, { backgroundColor: screenBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      <Animated.FlatList
        ref={flatListRef}
        data={sections}
        extraData={contextMenuReady}
        keyExtractor={keyExtractor}
        renderItem={renderDaySection}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        initialNumToRender={4}
        maxToRenderPerBatch={3}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: Math.max(insets.bottom, 24),
          },
        ]}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        onViewableItemsChanged={handleViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onScrollToIndexFailed={handleScrollToIndexFailed}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            progressViewOffset={headerHeight}
            tintColor={secondaryTextColor}
            colors={[pagePalette.textPrimary]}
          />
        }
      />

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
            locations={[0, 0.45, 0.66, 0.80, 0.91, 1]}
            style={[styles.blurFill, { height: headerFeatherHeight }]}
          />
        )}

        <View
          pointerEvents="none"
          style={[styles.compactNavRow, { paddingTop: insets.top, height: headerHeight }]}
        >
          <Text style={[styles.compactTitle, { color: colors.textMain }]}>
            Операции
          </Text>
        </View>
      </Animated.View>

      {/* Liquid Glass month strip synchronized with the header motion, kept at ancestor opacity=1 for iOS 26 UIGlassEffect */}
      {hasMonthTabs ? (
        <Animated.View
          pointerEvents={unifiedHeaderVisible ? 'box-none' : 'none'}
          style={[
            styles.monthStripLayer,
            { top: headerHeight },
            monthStripMotionStyle,
          ]}
        >
          <OperationsMonthStrip
            tabs={monthTabs}
            activeMonthKey={activeMonthKey}
            isVisible={unifiedHeaderVisible}
            revealProgress={unifiedRevealProgress}
            onSelectTab={handleSelectMonthTab}
          />
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  listHeaderWrap: {
    paddingBottom: 24,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
  },
  largeTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
    marginBottom: 14,
  },
  searchFilterRow: {
    position: 'relative',
    height: 44,
    justifyContent: 'flex-start',
  },
  searchSlot: {
    width: '100%',
    height: 44,
    paddingRight: 54,
    justifyContent: 'flex-start',
  },
  searchCapsuleAnimated: {
    width: '100%',
    borderRadius: 22,
  },
  searchPillOuter: {
    width: '100%',
    height: '100%',
  },
  searchGlassPill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  searchPill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  searchInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxHeight: '100%',
    overflow: 'hidden',
  },
  searchInput: {
    flex: 1,
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    paddingVertical: 0,
    marginTop: Platform.OS === 'ios' ? -1 : 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  searchInputFilled: {
    letterSpacing: -0.31,
  },
  filterSlot: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 44,
    height: 44,
  },
  filterOuter: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  filterPressed: {
    opacity: 0.82,
  },
  filterCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterCircleFill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterActiveDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  unifiedHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  monthStripLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 11,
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
  compactTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  daySection: {
    paddingBottom: 26,
  },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  dayHeaderTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  dayHeaderTotal: {
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
  },
  dayCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  // Exact row geometry & line spacing from OperationRow (main screen operations block)
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  iconWrapper: {
    marginTop: 0,
  },
  historyContent: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
  },
  historyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minWidth: 0,
  },
  historyTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  historyTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
    flexShrink: 1,
    minWidth: 0,
  },
  historyFlags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 6,
    flexShrink: 0,
  },
  historyTitleAmount: {
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    flexShrink: 0,
    maxWidth: '45%',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  historyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minWidth: 0,
  },
  historyMeta: {
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    flex: 1,
    minWidth: 0,
    fontVariant: ['tabular-nums'],
  },
  historyMetaAmount: {
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: -1,
    flexShrink: 0,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  historySubtitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    maxWidth: '80%',
  },
  historyEmptyRowIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    marginTop: 8,
    fontFamily: SF_PRO_FONT,
    fontSize: 15,
    letterSpacing: -0.23,
  },
  footerWrap: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontFamily: SF_PRO_FONT,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.23,
  },
});

export default AllAccountsScreen;