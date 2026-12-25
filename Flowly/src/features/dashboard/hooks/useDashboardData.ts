import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { runOutboxSync } from '@/core/offline';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useAccountsQuery } from '@/entities/account/queries';
import { groupOperationsIntoSections } from '@/entities/operation/grouping';
import { useOperationsQuery } from '@/entities/operation/queries';
import { useRatesQuery } from '@/entities/rates/queries';
import type { AccountResponse } from '@/types/account';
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
  computeAccountGroups,
  computeHistoryTotals,
  computeMonthlyExpenseTrend,
  computeWalletSummary,
  selectLatestOperations,
} from '../domain/dashboardSelectors';

const DEFAULT_ACCENT_COLOR = '#2BAF8C';

export function useDashboardData() {
  const queryClient = useQueryClient();
  const { mainCurrency } = useMainCurrency();
  const mainCurrencyCode = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();
  const mainCurrencySymbol = getCurrencySymbol(mainCurrencyCode);

  const [activeAccountId, setActiveAccountId] = useState<number | null>(null);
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

  const rawHistorySections = useMemo(() => {
    const items = Array.isArray(operationsQuery.data?.items) ? operationsQuery.data.items : [];
    return groupOperationsIntoSections(items);
  }, [operationsQuery.data]);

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

  const activeHistorySections = useMemo(
    () =>
      activeAccountId === null
        ? allHistorySections
        : mapSectionsFromApi(rawHistorySections, activeAccountId),
    [activeAccountId, allHistorySections, mapSectionsFromApi, rawHistorySections],
  );

  const sliderData = useMemo(
    () => buildBalanceSlides(accountsList, walletBalance, mainCurrencyCode),
    [accountsList, mainCurrencyCode, walletBalance],
  );

  const historyTotals = useMemo(
    () => computeHistoryTotals(allHistorySections, ratesMap, mainCurrencyCode),
    [allHistorySections, mainCurrencyCode, ratesMap],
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

  const monthlyExpenseTrend = useMemo(
    () => computeMonthlyExpenseTrend(activeHistorySections, ratesMap, mainCurrencyCode),
    [activeHistorySections, mainCurrencyCode, ratesMap],
  );

  const accountGroups = useMemo(
    () => computeAccountGroups(accountsList, ratesMap, mainCurrencyCode),
    [accountsList, mainCurrencyCode, ratesMap],
  );

  const latestOperations = useMemo(
    () => selectLatestOperations(activeHistorySections, 5),
    [activeHistorySections],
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
  const isInitialOperationsLoading =
    operationsQuery.isLoading && operationsQuery.data === undefined;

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
    setActiveAccountId,
    refreshing,
    handleRefresh,
    isInitialAccountsLoading,
    isInitialOperationsLoading,
    hasAccounts: accountsList.length > 0,
    historyTotals,
    monthMeta,
    monthlyExpenseTrend,
    accountGroups,
    latestOperations,
  };
}
