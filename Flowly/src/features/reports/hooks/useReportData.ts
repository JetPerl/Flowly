import { useCallback, useMemo, useState } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useAccountsQuery } from '@/entities/account/queries';
import { useOperationsQuery } from '@/entities/operation/queries';
import { useRatesQuery } from '@/entities/rates/queries';
import type { AccountResponse } from '@/types/account';
import type {
  OperationPageResponse,
  OperationResponse,
} from '@/types/operation';
import { DEFAULT_MAIN_CURRENCY, getCurrencySymbol } from '@/utils/currency';
import {
  buildBalanceAccountBreakdown,
  buildBalanceLineSeries,
  buildCumulativeLineSeries,
  buildCurrencySummary,
  buildReportBuckets,
  formatPeriodSubtitle,
  isTransferOperation,
  populateBucketClosingBalances,
  prepareReportOperations,
  resolveReportPeriodRange,
} from '../domain/reportSelectors';
import type {
  ReportBalanceSummary,
  ReportCurrencySummary,
} from '../domain/reportTypes';
import { useReportFilterStore } from '../store/reportFilterStore';

function collectCachedOperations(
  primary: OperationResponse[] | undefined,
  queryClient: ReturnType<typeof useQueryClient>,
): OperationResponse[] {
  const dedup = new Map<string, OperationResponse>();
  const addItems = (items: readonly OperationResponse[] | undefined) => {
    if (!Array.isArray(items)) return;
    for (const op of items) {
      if (op && op.id !== undefined && op.id !== null) {
        const key = String(op.id);
        if (!dedup.has(key)) {
          dedup.set(key, op);
        }
      }
    }
  };

  addItems(primary);

  const list200 = queryClient.getQueryData<OperationPageResponse>(
    queryKeys.operations.list({ limit: 200 }),
  );
  addItems(list200?.items);

  const infinite100 = queryClient.getQueryData<
    InfiniteData<OperationPageResponse>
  >(queryKeys.operations.infinite({ limit: 100 }));
  if (Array.isArray(infinite100?.pages)) {
    for (const page of infinite100.pages) {
      addItems(page?.items);
    }
  }

  return Array.from(dedup.values());
}

export function useReportData() {
  const queryClient = useQueryClient();
  const { mainCurrency } = useMainCurrency();
  const mainCurrencyCode = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();

  const selectedAccountId = useReportFilterStore(s => s.selectedAccountId);
  const periodPreset = useReportFilterStore(s => s.periodPreset);
  const customRange = useReportFilterStore(s => s.customRange);

  const [refreshing, setRefreshing] = useState(false);

  const accountsQuery = useAccountsQuery();
  const ratesQuery = useRatesQuery();
  const operationsQuery = useOperationsQuery({ limit: 500 });
  const { refetch: refetchAccounts } = accountsQuery;
  const { refetch: refetchRates } = ratesQuery;
  const { refetch: refetchOperations } = operationsQuery;

  const accounts = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );

  const accountsById = useMemo<Record<number, AccountResponse>>(() => {
    const map: Record<number, AccountResponse> = {};
    for (const acc of accounts) {
      if (typeof acc?.id === 'number') {
        map[acc.id] = acc;
      }
    }
    return map;
  }, [accounts]);

  const selectedAccount =
    selectedAccountId !== null ? (accountsById[selectedAccountId] ?? null) : null;
  const effectiveAccountId = selectedAccount ? selectedAccount.id : null;

  const targetCurrency = (
    selectedAccount?.currency || mainCurrencyCode
  ).toUpperCase();
  const targetCurrencySymbol = getCurrencySymbol(targetCurrency);

  const ratesMap = useMemo<Record<string, number>>(
    () => ({
      BYN: 1,
      ...(ratesQuery.data && typeof ratesQuery.data === 'object'
        ? ratesQuery.data
        : {}),
    }),
    [ratesQuery.data],
  );

  const rawOperations = useMemo(
    () => collectCachedOperations(operationsQuery.data?.items, queryClient),
    [operationsQuery.data, queryClient],
  );

  const periodRange = useMemo(
    () => resolveReportPeriodRange(periodPreset, customRange, rawOperations),
    [customRange, periodPreset, rawOperations],
  );

  const periodSubtitle = useMemo(
    () => formatPeriodSubtitle(periodPreset, periodRange),
    [periodPreset, periodRange],
  );

  const filteredOps = useMemo(
    () =>
      prepareReportOperations(
        rawOperations,
        accountsById,
        ratesMap,
        mainCurrencyCode,
        effectiveAccountId,
        periodRange,
      ),
    [
      accountsById,
      effectiveAccountId,
      mainCurrencyCode,
      periodRange,
      ratesMap,
      rawOperations,
    ],
  );

  const expenseOps = useMemo(
    () => filteredOps.filter(op => op.direction === 'expense'),
    [filteredOps],
  );

  const incomeOps = useMemo(
    () => filteredOps.filter(op => op.direction === 'income'),
    [filteredOps],
  );

  const totalExpense = useMemo(
    () => expenseOps.reduce((sum, op) => sum + op.amount, 0),
    [expenseOps],
  );

  const totalIncome = useMemo(
    () => incomeOps.reduce((sum, op) => sum + op.amount, 0),
    [incomeOps],
  );

  const netCashFlow = totalIncome - totalExpense;

  const buckets = useMemo(() => {
    const raw = buildReportBuckets(filteredOps, periodPreset, periodRange);
    return populateBucketClosingBalances(
      raw,
      rawOperations,
      accounts,
      accountsById,
      ratesMap,
      mainCurrencyCode,
      effectiveAccountId,
    );
  }, [
    accounts,
    accountsById,
    effectiveAccountId,
    filteredOps,
    mainCurrencyCode,
    periodPreset,
    periodRange,
    ratesMap,
    rawOperations,
  ]);

  const balanceSummary = useMemo<ReportBalanceSummary>(() => {
    const balanceMetrics = buildBalanceLineSeries(
      rawOperations,
      accounts,
      accountsById,
      ratesMap,
      mainCurrencyCode,
      effectiveAccountId,
      periodRange,
    );
    const accountBreakdown = buildBalanceAccountBreakdown(
      accounts,
      filteredOps,
      ratesMap,
      mainCurrencyCode,
      effectiveAccountId,
    );
    return {
      ...balanceMetrics,
      accountBreakdown,
    };
  }, [
    accounts,
    accountsById,
    effectiveAccountId,
    filteredOps,
    mainCurrencyCode,
    periodRange,
    ratesMap,
    rawOperations,
  ]);

  const currencySummary = useMemo<ReportCurrencySummary>(
    () =>
      buildCurrencySummary(
        accounts,
        filteredOps,
        rawOperations,
        ratesMap,
        mainCurrencyCode,
        effectiveAccountId,
        periodRange,
        buckets,
      ),
    [
      accounts,
      buckets,
      effectiveAccountId,
      filteredOps,
      mainCurrencyCode,
      periodRange,
      ratesMap,
      rawOperations,
    ],
  );

  const expenseLine = useMemo(
    () => buildCumulativeLineSeries(filteredOps, 'expense', periodRange),
    [filteredOps, periodRange],
  );

  const incomeLine = useMemo(
    () => buildCumulativeLineSeries(filteredOps, 'income', periodRange),
    [filteredOps, periodRange],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refetchAccounts(),
        refetchRates(),
        refetchOperations(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchAccounts, refetchOperations, refetchRates]);

  const isLoading =
    (accountsQuery.isLoading && accounts.length === 0) ||
    (operationsQuery.isLoading && rawOperations.length === 0);

  const hasAnyOperations = useMemo(
    () => rawOperations.some(op => !isTransferOperation(op)),
    [rawOperations],
  );

  return {
    accounts,
    accountsById,
    selectedAccount,
    selectedAccountId: effectiveAccountId,
    targetCurrency,
    targetCurrencySymbol,
    periodPreset,
    periodRange,
    periodSubtitle,
    filteredOps,
    expenseOps,
    incomeOps,
    totalExpense,
    totalIncome,
    netCashFlow,
    buckets,
    balanceSummary,
    currencySummary,
    expenseLine,
    incomeLine,
    isLoading,
    refreshing,
    handleRefresh,
    hasAnyOperations,
  };
}

