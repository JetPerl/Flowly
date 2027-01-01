import {
  formatAxisDateLabel,
  formatShortDateRu,
} from '@/features/reports/domain/reportSelectors';
import type {
  ReportLinePoint,
  ReportLineSeries,
} from '@/features/reports/domain/reportTypes';
import type { AccountGroupSummaryItem } from '@/screens/main/components/AccountGroupsSummary';
import type { BalanceSlide } from '@/screens/main/components/BalanceSlider';
import type { AccountResponse } from '@/types/account';
import { convertCurrency, getRateToMain, inferCurrencyCodeFromLabel } from '@/utils/currency';
import { sanitizeNumericInput } from '@/utils/formatters';
import type { HistoryItem, HistorySection } from '@/utils/operationHelpers';
import {
  getSliderStatsPeriodBounds,
  type SliderStatsPeriod,
} from './mainScreenSettings';

export interface TotalsSummary {
  income: number;
  expense: number;
  currency: string;
}

export interface HistoryTotalsResult {
  perAccount: Record<number, TotalsSummary>;
  all: TotalsSummary;
}

export interface MonthlyExpenseTrendResult {
  data: { value: number; day: number }[];
  peak: number;
  total: number;
  daysInMonth: number;
  labelDays: number[];
}

export function computeWalletSummary(
  accounts: readonly AccountResponse[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
): { accountsById: Record<number, AccountResponse>; walletBalance: number | null } {
  const mainRate =
    typeof ratesMap[mainCurrency] === 'number' && ratesMap[mainCurrency] > 0
      ? ratesMap[mainCurrency]
      : 1;

  if (accounts.length === 0) {
    return { accountsById: {}, walletBalance: null };
  }

  const map: Record<number, AccountResponse> = {};
  let total = 0;

  accounts.forEach(acc => {
    if (typeof acc?.id !== 'number') return;
    map[acc.id] = acc;
    const balanceValue = typeof acc.balance === 'number' ? acc.balance : Number(acc.balance);
    const currencyCode =
      typeof acc.currency === 'string' ? acc.currency.toUpperCase() : mainCurrency;
    const rate = typeof ratesMap[currencyCode] === 'number' ? ratesMap[currencyCode] : mainRate;
    const rateToMain =
      currencyCode === mainCurrency || !rate || !mainRate ? 1 : rate / mainRate;
    if (!Number.isNaN(balanceValue) && Number.isFinite(rateToMain)) {
      total += balanceValue * rateToMain;
    }
  });

  return { accountsById: map, walletBalance: total };
}

export function buildBalanceSlides(
  accounts: readonly AccountResponse[],
  walletBalance: number | null,
  mainCurrency: string,
): BalanceSlide[] {
  const accountSlides: BalanceSlide[] = accounts.map(acc => ({
    key: `acc-${acc.id}`,
    title: acc.name || 'Счёт',
    currency: (acc.currency || mainCurrency).toUpperCase(),
    balance:
      typeof acc.balance === 'number'
        ? acc.balance
        : typeof acc.balance === 'string'
          ? Number(acc.balance)
          : null,
    accountId: typeof acc.id === 'number' ? acc.id : null,
    color: acc.color || null,
  }));

  return [
    {
      key: 'all',
      title: 'Все счета',
      currency: mainCurrency,
      balance: walletBalance,
      accountId: null,
    },
    ...accountSlides,
  ];
}

export function computeHistoryTotals(
  sections: readonly HistorySection[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
  period: SliderStatsPeriod = 'all',
  referenceDate: Date = new Date(),
  accountIds?: readonly number[],
): HistoryTotalsResult {
  const perAccount: Record<number, TotalsSummary> = {};
  if (Array.isArray(accountIds)) {
    accountIds.forEach(id => {
      if (typeof id === 'number' && Number.isFinite(id)) {
        perAccount[id] = { income: 0, expense: 0, currency: mainCurrency };
      }
    });
  }

  const bounds = getSliderStatsPeriodBounds(period, referenceDate);
  let allIncome = 0;
  let allExpense = 0;

  sections.forEach(section => {
    section.items.forEach(item => {
      if (item.transferId || item.type === 'transfer') return;

      if (bounds !== null) {
        const ts =
          typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
            ? item.timestamp
            : new Date(item.dateTime).getTime();
        if (!Number.isFinite(ts) || ts < bounds.startMs || ts > bounds.endMs) {
          return;
        }
      }

      const rawAmount =
        typeof item.amountValue === 'number'
          ? item.amountValue
          : Number(sanitizeNumericInput(item.amountLabel));
      if (!Number.isFinite(rawAmount)) return;

      const currency = (
        item.currency ||
        inferCurrencyCodeFromLabel(item.amountLabel) ||
        mainCurrency
      ).toUpperCase();
      const accountId = item.accountId ?? null;
      const amountInMain = convertCurrency(
        rawAmount,
        currency,
        mainCurrency,
        ratesMap,
        mainCurrency,
      );

      if (accountId !== null) {
        if (!perAccount[accountId]) {
          perAccount[accountId] = { income: 0, expense: 0, currency: mainCurrency };
        }
        if (item.type === 'income') {
          perAccount[accountId].income += amountInMain;
        } else {
          perAccount[accountId].expense += amountInMain;
        }
      }

      if (item.type === 'income') {
        allIncome += amountInMain;
      } else {
        allExpense += amountInMain;
      }
    });
  });

  return {
    perAccount,
    all: { income: allIncome, expense: allExpense, currency: mainCurrency },
  };
}

export function computeMonthlyExpenseTrend(
  sections: readonly HistorySection[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
  referenceDate: Date = new Date(),
): MonthlyExpenseTrendResult {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startMs = new Date(year, month, 1).getTime();
  const endMs = new Date(year, month + 1, 0, 23, 59, 59, 999).getTime();
  const perDay = Array.from({ length: daysInMonth }, () => 0);

  sections.forEach(section => {
    section.items.forEach(item => {
      if (item.type !== 'expense' || item.transferId) return;

      const ts =
        typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
          ? item.timestamp
          : new Date(item.dateTime).getTime();
      if (!Number.isFinite(ts) || ts < startMs || ts > endMs) return;

      const dayIndex = new Date(ts).getDate() - 1;
      if (dayIndex < 0 || dayIndex >= daysInMonth) return;

      const rawAmount =
        typeof item.amountValue === 'number' && Number.isFinite(item.amountValue)
          ? Math.abs(item.amountValue)
          : Math.abs(Number(sanitizeNumericInput(item.amountLabel)));
      if (!Number.isFinite(rawAmount)) return;

      const currencyCode = (
        item.currency ||
        inferCurrencyCodeFromLabel(item.amountLabel) ||
        mainCurrency
      ).toUpperCase();
      const amountInMain = convertCurrency(
        rawAmount,
        currencyCode,
        mainCurrency,
        ratesMap,
        mainCurrency,
      );
      if (!Number.isFinite(amountInMain)) return;

      perDay[dayIndex] += amountInMain;
    });
  });

  const peak = perDay.reduce((max, value) => (value > max ? value : max), 0);
  const total = perDay.reduce((acc, value) => acc + value, 0);

  const targetLabels = 7;
  const labelDays: number[] = [];
  for (let i = 0; i < targetLabels; i++) {
    const raw = 1 + (i * (daysInMonth - 1)) / (targetLabels - 1);
    let day = Math.round(raw);
    if (day < 1) day = 1;
    if (day > daysInMonth) day = daysInMonth;
    while (labelDays.includes(day) && day < daysInMonth) {
      day += 1;
    }
    labelDays.push(day);
  }

  const data = perDay.map((value, idx) => ({
    value: Number(value.toFixed(2)),
    day: idx + 1,
  }));

  return { data, peak, total, daysInMonth, labelDays };
}

export function buildMonthlyCumulativeLineSeries(
  points: readonly { value: number; day: number }[],
  monthStartMs: number,
): ReportLineSeries {
  const ref = new Date(monthStartMs);
  const year = ref.getFullYear();
  const month = ref.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startMs = new Date(year, month, 1, 12, 0, 0, 0).getTime();
  const endMs = new Date(year, month, daysInMonth, 12, 0, 0, 0).getTime();
  const spanMs = Math.max(24 * 60 * 60 * 1000, endMs - startMs);
  const xStartLabel = formatAxisDateLabel(startMs, spanMs);
  const xEndLabel = formatAxisDateLabel(endMs, spanMs);

  if (points.length === 0) {
    return {
      points: [
        {
          index: 0,
          timestamp: startMs,
          value: 0,
          label: formatShortDateRu(startMs),
        },
        {
          index: 1,
          timestamp: endMs,
          value: 0,
          label: formatShortDateRu(endMs),
        },
      ],
      total: 0,
      peakValue: 0,
      xStartLabel,
      xEndLabel,
    };
  }

  let running = 0;
  const linePoints: ReportLinePoint[] = points.map((pt, index) => {
    const safeValue = Number.isFinite(pt.value) ? Math.max(0, pt.value) : 0;
    running += safeValue;
    const timestamp = new Date(year, month, pt.day, 12, 0, 0, 0).getTime();
    return {
      index,
      timestamp,
      value: Number(running.toFixed(2)),
      label: formatShortDateRu(timestamp),
    };
  });

  const roundedTotal = Number(running.toFixed(2));
  return {
    points: linePoints,
    total: roundedTotal,
    peakValue: roundedTotal,
    xStartLabel,
    xEndLabel,
  };
}

const ACCOUNT_GROUP_DESCRIPTORS: Record<
  string,
  {
    label: string;
    color: string;
    icon: AccountGroupSummaryItem['icon'];
    hint?: string;
    order: number;
  }
> = {
  bank: { label: 'Банковские счета', color: '#6BC5D8', icon: 'link-outline', order: 1 },
  cash: { label: 'Наличные', color: '#5A63E7', icon: 'cash-outline', order: 2 },
  goal: { label: 'Цели', color: '#5AA7F7', icon: 'trending-up-outline', order: 3 },
  crypto: { label: 'Криптовалюта', color: '#9A59F6', icon: 'logo-bitcoin', order: 4 },
  other: { label: 'Другие', color: '#A0A4A8', icon: 'ellipsis-horizontal', order: 99 },
};

function normalizeAccountGroupKey(value?: string | null): keyof typeof ACCOUNT_GROUP_DESCRIPTORS {
  const norm = (value || '').trim().toLowerCase();
  if (norm === 'cash' || norm.includes('cash')) return 'cash';
  if (
    norm === 'bank' ||
    norm.includes('bank') ||
    norm.includes('card') ||
    norm.includes('debit') ||
    norm.includes('credit')
  ) {
    return 'bank';
  }
  if (norm === 'goal' || norm.includes('goal') || norm.includes('saving')) return 'goal';
  if (norm === 'crypto' || norm.includes('crypto')) return 'crypto';
  return 'other';
}

export function computeAccountGroups(
  accounts: readonly AccountResponse[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
): AccountGroupSummaryItem[] {
  const groupsMap: Record<string, AccountGroupSummaryItem & { order: number }> = {};

  accounts.forEach(acc => {
    const balanceRaw =
      typeof acc.balance === 'number'
        ? acc.balance
        : typeof acc.balance === 'string'
          ? Number(acc.balance)
          : null;
    if (balanceRaw === null || Number.isNaN(balanceRaw)) return;

    const currencyCode = (acc.currency || mainCurrency).toUpperCase();
    const rate = getRateToMain(currencyCode, ratesMap, mainCurrency);
    const converted = balanceRaw * rate;

    const groupKey = normalizeAccountGroupKey(acc.type);
    if (!groupsMap[groupKey]) {
      const desc = ACCOUNT_GROUP_DESCRIPTORS[groupKey] || ACCOUNT_GROUP_DESCRIPTORS.other;
      groupsMap[groupKey] = {
        key: groupKey,
        label: desc.label,
        hint: desc.hint,
        total: 0,
        color: desc.color,
        icon: desc.icon,
        order: desc.order,
      };
    }
    groupsMap[groupKey].total += converted;
  });

  return Object.values(groupsMap)
    .filter(g => Math.abs(g.total) > 0.0001)
    .sort((a, b) => a.order - b.order);
}

function getOperationTimestampMs(item: HistoryItem): number {
  if (typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)) {
    return item.timestamp;
  }
  const parsed = new Date(item.dateTime).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

export function compareOperationsPinnedFirst(a: HistoryItem, b: HistoryItem): number {
  const aPinned = Boolean(a.isPinned);
  const bPinned = Boolean(b.isPinned);
  if (aPinned !== bPinned) {
    return aPinned ? -1 : 1;
  }
  return getOperationTimestampMs(b) - getOperationTimestampMs(a);
}

export function selectLatestOperations(
  sections: readonly HistorySection[],
  limit = 5,
): HistoryItem[] {
  const flat = sections.flatMap(section => section.items);
  if (flat.length === 0) return [];

  return [...flat].sort(compareOperationsPinnedFirst).slice(0, limit);
}

