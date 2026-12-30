import { useCallback, useMemo, useState } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { runOutboxSync } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useAccountsQuery } from '@/entities/account/queries';
import { groupOperationsIntoSections } from '@/entities/operation/grouping';
import { useOperationsQuery } from '@/entities/operation/queries';
import { useRatesQuery } from '@/entities/rates/queries';
import type { AccountResponse } from '@/types/account';
import type { OperationPageResponse } from '@/types/operation';
import { DEFAULT_MAIN_CURRENCY, getCurrencySymbol } from '@/utils/currency';
import {
  computeSectionTotalLabel,
  mapApiOperationToHistoryItem,
  mergeTransferItems,
  type HistoryItem,
  type HistorySection,
} from '@/utils/operationHelpers';
import {
  buildBalanceSlides,
  compareOperationsPinnedFirst,
  computeAccountGroups,
  computeHistoryTotals,
  computeMonthlyExpenseTrend,
  computeWalletSummary,
  type MonthlyExpenseTrendResult,
} from '../domain/dashboardSelectors';
import type {
  OperationsMaxCount,
  SliderStatsPeriod,
} from '../domain/mainScreenSettings';

const DEFAULT_ACCENT_COLOR = '#2BAF8C';

export interface UseDashboardDataOptions {
  sliderStatsPeriod?: SliderStatsPeriod;
  operationsMaxCount?: OperationsMaxCount;
  hiddenOperationIds?: readonly string[];
}

export function useDashboardData(options: UseDashboardDataOptions = {}) {
  const sliderStatsPeriod = options.sliderStatsPeriod ?? 'all';
  const operationsMaxCount = options.operationsMaxCount ?? 5;
  const hiddenOperationIds = options.hiddenOperationIds;

  const hiddenOperationIdSet = useMemo(
    () => new Set(hiddenOperationIds ?? []),
    [hiddenOperationIds],
  );
  const queryClient = useQueryClient();
  const { mainCurrency } = useMainCurrency();
  const mainCurrencyCode = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();
  const mainCurrencySymbol = getCurrencySymbol(mainCurrencyCode);

  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const accountsQuery = useAccountsQuery();
  const ratesQuery = useRatesQuery();
  const operationsQuery = useOperationsQuery({ limit: 200 });
  const { refetch: refetchAccounts } = accountsQuery;
  const { refetch: refetchRates } = ratesQuery;
  const { refetch: refetchOperations } = operationsQuery;

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      BYN: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object' ? ratesQuery.data : {}),
    }),
    [ratesQuery.data],
  );

  const accountsList = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );

  const { accountsById, walletBalance } = useMemo(
    () => computeWalletSummary(accountsList, ratesMap, mainCurrencyCode),
    [accountsList, mainCurrencyCode, ratesMap],
  );

  const fallbackOperationItems = useMemo(() => {
    if (Array.isArray(operationsQuery.data?.items)) {
      return operationsQuery.data.items;
    }
    const infiniteData = queryClient.getQueryData<InfiniteData<OperationPageResponse>>(
      queryKeys.operations.infinite({ limit: 100 }),
    );
    const pages = infiniteData?.pages ?? [];
    if (pages.length === 0) return [];
    const dedup = new Map<string, (typeof pages)[number]['items'][number]>();
    for (const page of pages) {
      for (const op of Array.isArray(page?.items) ? page.items : []) {
        if (op?.id !== undefined && op?.id !== null) {
          dedup.set(String(op.id), op);
        }
      }
    }
    return Array.from(dedup.values());
  }, [operationsQuery.data, queryClient]);

  const rawHistorySections = useMemo(
    () => groupOperationsIntoSections(fallbackOperationItems),
    [fallbackOperationItems],
  );

  const mapSectionsFromApi = useCallback(
    (sections: typeof rawHistorySections, accountFilter: number | null = null): HistorySection[] => {
      return sections
        .map((section, idx) => {
          const id = section?.id || `section-${idx}`;
          const itemsRaw: HistoryItem[] = Array.isArray(section?.items)
            ? section.items.map(op =>
                mapApiOperationToHistoryItem(op, accountsById, DEFAULT_ACCENT_COLOR),
              )
            : [];

          const mergedItems = mergeTransferItems(itemsRaw, DEFAULT_ACCENT_COLOR);

          const filteredItems = mergedItems.filter(item => {
            if (accountFilter === null) return true;
            return item.accountId === accountFilter || item.relatedAccountId === accountFilter;
          });

          return {
            id,
            dateLabel: id,
            totalLabel: computeSectionTotalLabel(
              filteredItems,
              ratesMap,
              mainCurrencyCode,
              mainCurrencySymbol,
            ),
            items: filteredItems,
          };
        })
        .filter(section => section.items.length > 0);
    },
    [accountsById, mainCurrencyCode, mainCurrencySymbol, ratesMap],
  );

  const allHistorySections = useMemo(
    () => mapSectionsFromApi(rawHistorySections, null),
    [mapSectionsFromApi, rawHistorySections],
  );

  const sliderData = useMemo(
    () => buildBalanceSlides(accountsList, walletBalance, mainCurrencyCode),
    [accountsList, mainCurrencyCode, walletBalance],
  );

  const safeActiveSlideIndex =
    sliderData.length > 0
      ? Math.max(0, Math.min(activeSlideIndex, sliderData.length - 1))
      : 0;
  const activeAccountId = sliderData[safeActiveSlideIndex]?.accountId ?? null;

  const accountIds = useMemo(
    () => accountsList.map(acc => acc.id),
    [accountsList],
  );

  const historyTotals = useMemo(
    () =>
      computeHistoryTotals(
        allHistorySections,
        ratesMap,
        mainCurrencyCode,
        sliderStatsPeriod,
        new Date(),
        accountIds,
      ),
    [accountIds, allHistorySections, mainCurrencyCode, ratesMap, sliderStatsPeriod],
  );

  const monthMeta = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const labelRaw = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(
      now,
    );
    const label = labelRaw.charAt(0).toUpperCase() + labelRaw.slice(1);
    return { startMs: start.getTime(), label };
  }, []);

  const accountGroups = useMemo(
    () => computeAccountGroups(accountsList, ratesMap, mainCurrencyCode),
    [accountsList, mainCurrencyCode, ratesMap],
  );

  const { latestOperationsBySlide, hasMoreOperationsBySlide } = useMemo(() => {
    const itemsBySlide: HistoryItem[][] = [];
    const moreBySlide: boolean[] = [];

    for (const slide of sliderData) {
      let totalMatching = 0;
      let hasHidden = false;
      const visibleCandidates: HistoryItem[] = [];

      for (const section of allHistorySections) {
        for (const item of section.items) {
          const matchesSlide =
            slide.accountId === null ||
            item.accountId === slide.accountId ||
            item.relatedAccountId === slide.accountId;
          if (!matchesSlide) continue;
          totalMatching += 1;
          if (hiddenOperationIdSet.has(item.id)) {
            hasHidden = true;
            continue;
          }
          visibleCandidates.push(item);
        }
      }

      const sortedVisible = [...visibleCandidates]
        .sort(compareOperationsPinnedFirst)
        .slice(0, operationsMaxCount);

      itemsBySlide.push(sortedVisible);
      moreBySlide.push(
        totalMatching > sortedVisible.length ||
          hasHidden ||
          sortedVisible.length >= operationsMaxCount,
      );
    }

    return {
      latestOperationsBySlide: itemsBySlide,
      hasMoreOperationsBySlide: moreBySlide,
    };
  }, [allHistorySections, hiddenOperationIdSet, operationsMaxCount, sliderData]);

  const monthlyExpenseTrendsBySlide = useMemo<MonthlyExpenseTrendResult[]>(() => {
    const allTrend = computeMonthlyExpenseTrend(
      allHistorySections,
      ratesMap,
      mainCurrencyCode,
    );
    return sliderData.map(slide => {
      if (slide.accountId === null) {
        return allTrend;
      }
      const filteredSections: HistorySection[] = [];
      for (const section of allHistorySections) {
        const items = section.items.filter(
          item =>
            item.accountId === slide.accountId ||
            item.relatedAccountId === slide.accountId,
        );
        if (items.length > 0) {
          filteredSections.push({ ...section, items });
        }
      }
      return computeMonthlyExpenseTrend(
        filteredSections,
        ratesMap,
        mainCurrencyCode,
      );
    });
  }, [allHistorySections, mainCurrencyCode, ratesMap, sliderData]);

  const monthlyExpenseTotalsBySlide = useMemo<number[]>(
    () => monthlyExpenseTrendsBySlide.map(trend => trend.total),
    [monthlyExpenseTrendsBySlide],
  );

  const monthlyExpenseTrend = useMemo<MonthlyExpenseTrendResult>(() => {
    const active = monthlyExpenseTrendsBySlide[safeActiveSlideIndex];
    if (active) return active;
    if (monthlyExpenseTrendsBySlide[0]) return monthlyExpenseTrendsBySlide[0];
    return computeMonthlyExpenseTrend([], ratesMap, mainCurrencyCode);
  }, [
    mainCurrencyCode,
    monthlyExpenseTrendsBySlide,
    ratesMap,
    safeActiveSlideIndex,
  ]);

  const latestOperations = useMemo(
    () => latestOperationsBySlide[safeActiveSlideIndex] ?? [],
    [latestOperationsBySlide, safeActiveSlideIndex],
  );

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);

    const timeoutId = setTimeout(() => {
      setRefreshing(false);
    }, 7000);

    try {
      await runOutboxSync(queryClient);
      await Promise.allSettled([refetchAccounts(), refetchRates(), refetchOperations()]);
    } catch (e) {
      console.warn('Ошибка обновления данных', e);
    } finally {
      clearTimeout(timeoutId);
      setRefreshing(false);
    }
  }, [queryClient, refetchAccounts, refetchOperations, refetchRates, refreshing]);

  const isInitialAccountsLoading =
    accountsQuery.isLoading && accountsQuery.data === undefined;
  const isAccountsError =
    accountsQuery.isError && accountsQuery.data === undefined;
  const isInitialOperationsLoading =
    operationsQuery.isLoading &&
    operationsQuery.data === undefined &&
    fallbackOperationItems.length === 0;
  const hasRatesLoaded = ratesQuery.data !== undefined;

  return {
    mainCurrencyCode,
    mainCurrencySymbol,
    walletBalance,
    accountsList,
    accountsById,
    allHistorySections,
    sliderData,
    activeSlideIndex,
    setActiveSlideIndex,
    activeAccountId,
    refreshing,
    handleRefresh,
    isInitialAccountsLoading,
    isAccountsError,
    isInitialOperationsLoading,
    hasRatesLoaded,
    hasAccounts: accountsList.length > 0,
    historyTotals,
    monthMeta,
    monthlyExpenseTrend,
    accountGroups,
    latestOperations,
    latestOperationsBySlide,
    hasMoreOperationsBySlide,
    monthlyExpenseTotalsBySlide,
    monthlyExpenseTrendsBySlide,
  };
}
