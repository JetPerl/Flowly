import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { runOutboxSync, useNetworkStore } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useAccountsQuery } from '@/entities/account/queries';
import { groupOperationsIntoSections } from '@/entities/operation/grouping';
import { useOperationsInfiniteQuery } from '@/entities/operation/queries';
import { useRatesQuery } from '@/entities/rates/queries';
import type { AccountResponse } from '@/types/account';
import type { OperationPageResponse } from '@/types/operation';
import {
  DEFAULT_MAIN_CURRENCY,
  computeSectionTotalLabel,
  getCurrencySymbol,
  itemMatchesQuery,
  mapApiOperationToHistoryItem,
  mergeTransferItems,
  type HistoryItem,
} from '@/utils';
import {
  buildMonthTabsFromSections,
  extractMonthKey,
  formatDayHeaderRu,
  type DayFeedSection,
  type MonthTabItem,
} from '../domain/operationsTimelineHelpers';

const DEFAULT_ACCENT = '#2BAF8C';
const MAX_AUTO_LOAD_PAGES = 50;

export function useOperationsFeed(
  pageSize = 100,
  initialAccountIds: number[] | null = null,
) {
  const queryClient = useQueryClient();
  const isOnline = useNetworkStore(s => s.isOnline);
  const { mainCurrency } = useMainCurrency();
  const mainCurrencyCode = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();
  const mainCurrencySymbol = getCurrencySymbol(mainCurrencyCode);

  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[] | null>(() =>
    initialAccountIds && initialAccountIds.length > 0 ? initialAccountIds : null,
  );

  const accountsQuery = useAccountsQuery();
  const ratesQuery = useRatesQuery();
  const operationsQuery = useOperationsInfiniteQuery({ limit: pageSize });
  const { refetch: refetchAccounts } = accountsQuery;
  const { refetch: refetchRates } = ratesQuery;
  const {
    refetch: refetchOperations,
    fetchNextPage,
    hasNextPage,
    isLoading: loading,
    isFetchingNextPage: loadingMore,
    isFetchNextPageError: loadMoreError,
  } = operationsQuery;

  const loadedPagesCount = operationsQuery.data?.pages.length ?? 0;

  // Automatically drain remaining pages in the background so all months, search,
  // and account filters cover the user's full operation history immediately.
  useEffect(() => {
    if (
      isOnline &&
      !loading &&
      hasNextPage &&
      !loadingMore &&
      !loadMoreError &&
      loadedPagesCount > 0 &&
      loadedPagesCount < MAX_AUTO_LOAD_PAGES
    ) {
      fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isOnline, loadMoreError, loadedPagesCount, loading, loadingMore]);

  const accountsList = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );

  const accountsById = useMemo(() => {
    const map: Record<number, AccountResponse> = {};
    accountsList.forEach(acc => {
      if (typeof acc?.id === 'number') {
        map[acc.id] = acc;
      }
    });
    return map;
  }, [accountsList]);

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      [mainCurrencyCode]: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object' ? ratesQuery.data : {}),
    }),
    [mainCurrencyCode, ratesQuery.data],
  );

  const rawItems = useMemo(() => {
    const pages = operationsQuery.data?.pages ?? [];
    const dedup = new Map<string, (typeof pages)[number]['items'][number]>();
    pages.forEach(page => {
      (Array.isArray(page?.items) ? page.items : []).forEach(op => {
        if (op?.id !== undefined && op?.id !== null) {
          dedup.set(String(op.id), op);
        }
      });
    });
    if (dedup.size === 0 || !isOnline) {
      const dashboardCache = queryClient.getQueryData<OperationPageResponse>(
        queryKeys.operations.list({ limit: 200 }),
      );
      (Array.isArray(dashboardCache?.items) ? dashboardCache.items : []).forEach(op => {
        if (op?.id !== undefined && op?.id !== null) {
          dedup.set(String(op.id), op);
        }
      });
    }
    return Array.from(dedup.values());
  }, [isOnline, operationsQuery.data, queryClient]);

  const selectedAccountSet = useMemo(
    () => (selectedAccountIds ? new Set(selectedAccountIds) : null),
    [selectedAccountIds],
  );

  const sections = useMemo<DayFeedSection[]>(() => {
    if (!rawItems.length) return [];
    const currentYear = new Date().getFullYear();

    return groupOperationsIntoSections(rawItems)
      .map(({ id: dateKey, items: groupOps }) => {
        const mappedItems = groupOps.map(op =>
          mapApiOperationToHistoryItem(op, accountsById, DEFAULT_ACCENT),
        );

        const mergedItems = mergeTransferItems(mappedItems, DEFAULT_ACCENT)
          .filter(item => {
            if (!selectedAccountSet) return true;
            const fromMatch =
              typeof item.accountId === 'number' && selectedAccountSet.has(item.accountId);
            const toMatch =
              typeof item.relatedAccountId === 'number' &&
              selectedAccountSet.has(item.relatedAccountId);
            return fromMatch || toMatch;
          })
          .sort((x, y) => {
            const ax =
              typeof x.timestamp === 'number' && !Number.isNaN(x.timestamp)
                ? x.timestamp
                : new Date(x.dateTime).getTime();
            const ay =
              typeof y.timestamp === 'number' && !Number.isNaN(y.timestamp)
                ? y.timestamp
                : new Date(y.dateTime).getTime();
            return (Number.isFinite(ay) ? ay : 0) - (Number.isFinite(ax) ? ax : 0);
          });

        return {
          id: dateKey,
          monthKey: extractMonthKey(dateKey),
          dateLabel: formatDayHeaderRu(dateKey, currentYear),
          totalLabel: computeSectionTotalLabel(
            mergedItems,
            ratesMap,
            mainCurrencyCode,
            mainCurrencySymbol,
          ),
          items: mergedItems,
        };
      })
      .filter(sec => sec.items.length > 0);
  }, [
    accountsById,
    mainCurrencyCode,
    mainCurrencySymbol,
    ratesMap,
    rawItems,
    selectedAccountSet,
  ]);

  const hasQuery = searchQuery.trim().length > 0;

  const filteredSections = useMemo<DayFeedSection[]>(() => {
    if (!hasQuery) return sections;
    return sections
      .map(sec => ({
        ...sec,
        items: sec.items.filter(item => itemMatchesQuery(item, searchQuery)),
      }))
      .filter(sec => sec.items.length > 0);
  }, [hasQuery, searchQuery, sections]);

  const monthTabs = useMemo<MonthTabItem[]>(
    () => buildMonthTabsFromSections(filteredSections),
    [filteredSections],
  );

  const sectionsForList = useMemo<(DayFeedSection & { data: HistoryItem[] })[]>(
    () => filteredSections.map(sec => ({ ...sec, data: sec.items })),
    [filteredSections],
  );

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    await runOutboxSync(queryClient);
    await Promise.allSettled([refetchAccounts(), refetchRates(), refetchOperations()]);
    setRefreshing(false);
  }, [queryClient, refetchAccounts, refetchOperations, refetchRates, refreshing]);

  const handleLoadMore = useCallback(() => {
    if (isOnline && hasNextPage && !loadingMore && !loading) {
      fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isOnline, loading, loadingMore]);

  return {
    accountsList,
    accountsById,
    sections: filteredSections,
    sectionsForList,
    monthTabs,
    selectedAccountIds,
    setSelectedAccountIds,
    loading: loading && rawItems.length === 0,
    loadingMore,
    loadMoreError,
    hasNextPage: isOnline && Boolean(hasNextPage),
    refreshing,
    searchQuery,
    setSearchQuery,
    hasQuery,
    handleRefresh,
    handleLoadMore,
  };
}
