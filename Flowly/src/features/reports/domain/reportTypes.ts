import type { HistoryItem } from '@/utils/operationHelpers';
import type { TagDto } from '@/types/tag';

export type ReportMetric =
  | 'expense'
  | 'income'
  | 'cashflow'
  | 'balance'
  | 'currencies';

export type ReportChartKind = 'line' | 'bar' | 'donut';

export type ReportPeriodPreset = '1w' | '1m' | '6m' | '1y' | 'max' | 'custom';

export type ReportGroupBy =
  | 'category'
  | 'recipient'
  | 'operation'
  | 'account'
  | 'tag';

export interface ReportDateRange {
  startMs: number;
  endMs: number;
}

export interface ReportConvertedOperation {
  id: string;
  rawId: number;
  direction: 'expense' | 'income';
  isTransfer: boolean;
  amount: number;
  originalAmount: number;
  originalCurrency: string;
  timestamp: number;
  dateTime: string;
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountId: number;
  accountName: string;
  accountIcon: string | null;
  accountColor: string | null;
  recipient: string;
  tags: TagDto[];
  historyItem: HistoryItem;
}

export interface ReportBreakdownItem {
  key: string;
  label: string;
  amount: number;
  percent: number;
  count: number;
  color: string | null;
  icon: string | null;
  subtitle?: string;
  currencyCode?: string;
  isTag?: boolean;
  isOther?: boolean;
  operations: ReportConvertedOperation[];
}

export interface ReportLinePoint {
  index: number;
  timestamp: number;
  value: number;
  label: string;
}

export interface ReportLineSeries {
  points: ReportLinePoint[];
  total: number;
  peakValue: number;
  minValue?: number;
  xStartLabel: string;
  xEndLabel: string;
}

export interface ReportBarStackSegment {
  key: string;
  label: string;
  amount: number;
  color: string;
}

export interface ReportBucketPoint {
  key: string;
  label: string;
  rangeLabel: string;
  startMs: number;
  endMs: number;
  income: number;
  expense: number;
  net: number;
  closingBalance?: number;
  color?: string | null;
  stackSegments?: ReportBarStackSegment[];
  operations: ReportConvertedOperation[];
}

export interface ReportBalanceSummary {
  currentBalance: number;
  startBalance: number;
  endBalance: number;
  minBalance: number;
  maxBalance: number;
  periodDelta: number;
  periodDeltaPercent: number | null;
  line: ReportLineSeries;
  accountBreakdown: ReportBreakdownItem[];
}

export interface ReportMultiLineItem {
  key: string;
  label: string;
  color: string | null;
  series: ReportLineSeries;
}

export interface ReportCurrencySummary {
  totalBalance: number;
  currencyCount: number;
  accountCount: number;
  dominantCurrency: string | null;
  dominantPercent: number;
  breakdown: ReportBreakdownItem[];
  expenseBreakdown: ReportBreakdownItem[];
  incomeBreakdown: ReportBreakdownItem[];
  currencyBuckets: ReportBucketPoint[];
  expenseCurrencyBuckets: ReportBucketPoint[];
  incomeCurrencyBuckets: ReportBucketPoint[];
  balanceLines: ReportMultiLineItem[];
  expenseLines: ReportMultiLineItem[];
  incomeLines: ReportMultiLineItem[];
}

export interface ReportDonutSegment {
  key: string;
  label: string;
  amount: number;
  percent: number;
  count: number;
  color: string | null;
  monoIndex: number;
  icon: string | null;
  startAngle: number;
  endAngle: number;
  isOther: boolean;
  item: ReportBreakdownItem;
}

export interface ReportDayGroup {
  key: string;
  dateLabel: string;
  totalAmount: number;
  totalLabel: string;
  operations: ReportConvertedOperation[];
}

