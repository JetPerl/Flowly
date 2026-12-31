import type { AccountResponse } from '@/types/account';
import type { OperationResponse } from '@/types/operation';
import {
  getCurrencyName,
  getCurrencySymbol,
  getRateToMain,
} from '@/utils/currency';
import {
  mapApiOperationToHistoryItem,
  type HistoryItem,
} from '@/utils/operationHelpers';
import type {
  ReportBalanceSummary,
  ReportBarStackSegment,
  ReportBreakdownItem,
  ReportBucketPoint,
  ReportChartKind,
  ReportConvertedOperation,
  ReportCurrencySummary,
  ReportDateRange,
  ReportDayGroup,
  ReportDonutSegment,
  ReportGroupBy,
  ReportLinePoint,
  ReportLineSeries,
  ReportMultiLineItem,
  ReportPeriodPreset,
} from './reportTypes';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_ACCENT_COLOR = '#2BAF8C';
const DEFAULT_ACCOUNT_COLOR = '#22252A';
const UNCATEGORIZED_LABEL = 'Без категории';
const UNCATEGORIZED_ICON = 'uncategorized';

export const DONUT_MONO_PALETTE_DARK: readonly string[] = [
  '#FFFFFF',
  '#E6E6E6',
  '#CCCCCC',
  '#B3B3B3',
  '#999999',
  '#808080',
  '#6B6B6B',
  '#555555',
];

export const DONUT_MONO_PALETTE_LIGHT: readonly string[] = [
  '#111111',
  '#2E2E2E',
  '#4A4A4A',
  '#666666',
  '#808080',
  '#999999',
  '#B0B0B0',
  '#C7C7C7',
];

function normalizeExplicitColor(
  value?: string | null,
  options?: { treatDefaultAccountAsNull?: boolean },
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) return null;
  const upper = trimmed.toUpperCase();
  if (options?.treatDefaultAccountAsNull && upper === DEFAULT_ACCOUNT_COLOR) {
    return null;
  }
  return upper;
}

export function resolveDonutSegmentColor(
  segment: Pick<ReportDonutSegment, 'color' | 'monoIndex'>,
  isDark: boolean,
): string {
  if (segment.color) return segment.color;
  const palette = isDark ? DONUT_MONO_PALETTE_DARK : DONUT_MONO_PALETTE_LIGHT;
  const idx = Math.max(0, segment.monoIndex) % palette.length;
  return palette[idx];
}

function isUncategorizedCategory(
  categoryId: number | null,
  categoryName: string,
): boolean {
  return (
    categoryId === null ||
    categoryName.trim().toLowerCase() === UNCATEGORIZED_LABEL.toLowerCase()
  );
}

const MONTHS_SHORT_RU = [
  'янв.',
  'фев.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сен.',
  'окт.',
  'ноя.',
  'дек.',
];

const MONTHS_FULL_GEN_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS_SHORT_NOM_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

function parseOperationTimestamp(value: string | null | undefined): number {
  if (!value) return NaN;
  const direct = Date.parse(value);
  if (Number.isFinite(direct)) return direct;
  const normalized = value.replace(' ', 'T');
  const retry = Date.parse(normalized);
  return Number.isFinite(retry) ? retry : NaN;
}

export function formatOperationsCountRu(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) {
    return `${abs} операций`;
  }
  if (mod10 === 1) {
    return `${abs} операция`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${abs} операции`;
  }
  return `${abs} операций`;
}

export interface FormatReportAmountOptions {
  signed?: boolean;
  forceMinus?: boolean;
  showDecimals?: boolean;
  spaceAfterSign?: boolean;
}

export function formatReportAmount(
  amount: number,
  currencyCode: string,
  options: FormatReportAmountOptions = {},
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const hasDecimals =
    options.showDecimals === true
      ? true
      : options.showDecimals === false
        ? false
        : abs > 0 && abs < 100 && Math.abs(abs - Math.round(abs)) > 0.005;

  const formattedNumber = abs.toLocaleString('ru-RU', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  const symbol = getCurrencySymbol(currencyCode);
  const gap = options.spaceAfterSign ? ' ' : '';

  let sign = '';
  if (options.forceMinus && abs > 0) {
    sign = `−${gap}`;
  } else if (options.signed) {
    if (safeAmount > 0.004) sign = `+${gap}`;
    else if (safeAmount < -0.004) sign = `−${gap}`;
  } else if (safeAmount < -0.004) {
    sign = `−${gap}`;
  }

  return `${sign}${formattedNumber} ${symbol}`;
}

export function formatCompactAxisValue(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) {
    return '0';
  }
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  if (abs >= 10) {
    return `${sign}${Math.round(abs)}`;
  }
  return `${sign}${abs.toFixed(1).replace(/\.0$/, '')}`;
}

export function formatShortDateRu(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS_SHORT_RU[d.getMonth()]} ${d.getFullYear()} г.`;
}

function formatDayMonthFullRu(ms: number, includeYear: boolean): string {
  const d = new Date(ms);
  const base = `${d.getDate()} ${MONTHS_FULL_GEN_RU[d.getMonth()]}`;
  return includeYear ? `${base} ${d.getFullYear()} г.` : base;
}

export function formatRangeLabel(startMs: number, endMs: number): string {
  const s = new Date(startMs);
  const e = new Date(endMs);
  if (
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === e.getMonth() &&
    s.getDate() === e.getDate()
  ) {
    return formatDayMonthFullRu(startMs, true);
  }
  const sameYear = s.getFullYear() === e.getFullYear();
  return `${formatDayMonthFullRu(startMs, !sameYear)} — ${formatDayMonthFullRu(endMs, true)}`;
}

export function formatShortYearAxis(ms: number): string {
  const year = new Date(ms).getFullYear();
  return `'${String(year).slice(-2)}`;
}

export function formatAxisDateLabel(ms: number, spanMs: number): string {
  const d = new Date(ms);
  if (spanMs > 400 * DAY_MS) {
    return formatShortYearAxis(ms);
  }
  if (spanMs > 45 * DAY_MS) {
    return `${MONTHS_SHORT_NOM_RU[d.getMonth()]}`;
  }
  return `${d.getDate()} ${MONTHS_SHORT_NOM_RU[d.getMonth()]}`;
}

export function isTransferOperation(
  op: OperationResponse | null | undefined,
): boolean {
  if (!op) return false;
  if ((op.type || '').toUpperCase() === 'TRANSFER') return true;
  if (op.transferId !== null && op.transferId !== undefined) return true;
  if (op.relatedAccountId !== null && op.relatedAccountId !== undefined) {
    return true;
  }
  return false;
}

export function resolveReportPeriodRange(
  preset: ReportPeriodPreset,
  customRange: ReportDateRange | null,
  operations: readonly OperationResponse[],
  nowMs: number = Date.now(),
): ReportDateRange {
  const todayEnd = endOfDay(nowMs);
  if (preset === 'custom' && customRange) {
    const start = startOfDay(Math.min(customRange.startMs, customRange.endMs));
    const end = endOfDay(Math.max(customRange.startMs, customRange.endMs));
    return { startMs: start, endMs: end };
  }

  if (preset === '1w') {
    return { startMs: startOfDay(nowMs - 6 * DAY_MS), endMs: todayEnd };
  }
  if (preset === '1m') {
    const d = new Date(nowMs);
    d.setMonth(d.getMonth() - 1);
    return { startMs: startOfDay(d.getTime()), endMs: todayEnd };
  }
  if (preset === '6m') {
    const d = new Date(nowMs);
    d.setMonth(d.getMonth() - 6);
    return { startMs: startOfDay(d.getTime()), endMs: todayEnd };
  }
  if (preset === '1y') {
    const d = new Date(nowMs);
    d.setFullYear(d.getFullYear() - 1);
    return { startMs: startOfDay(d.getTime()), endMs: todayEnd };
  }

  let minTs = Infinity;
  let maxTs = -Infinity;
  for (const op of operations) {
    if (isTransferOperation(op)) continue;
    const ts = parseOperationTimestamp(op?.dateTime);
    if (!Number.isFinite(ts)) continue;
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
  }

  if (!Number.isFinite(minTs)) {
    const d = new Date(nowMs);
    d.setMonth(d.getMonth() - 1);
    return { startMs: startOfDay(d.getTime()), endMs: todayEnd };
  }

  return {
    startMs: startOfDay(minTs),
    endMs: Math.max(todayEnd, endOfDay(maxTs)),
  };
}

export function formatPeriodSubtitle(
  preset: ReportPeriodPreset,
  range: ReportDateRange,
): string {
  switch (preset) {
    case '1w':
      return 'За последнюю неделю';
    case '1m':
      return 'За последний месяц';
    case '6m':
      return 'За последние 6 месяцев';
    case '1y':
      return 'За последний год';
    case 'max':
      return 'За все время';
    case 'custom':
      return formatRangeLabel(range.startMs, range.endMs);
  }
}

export function prepareReportOperations(
  operations: readonly OperationResponse[],
  accountsById: Record<number, AccountResponse>,
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
  range: ReportDateRange,
): ReportConvertedOperation[] {
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  const targetCurrency =
    selectedAccountId !== null && accountsById[selectedAccountId]?.currency
      ? accountsById[selectedAccountId].currency.toUpperCase()
      : normalizedMain;

  const result: ReportConvertedOperation[] = [];

  for (const op of operations) {
    if (!op || isTransferOperation(op)) continue;
    const ts = parseOperationTimestamp(op.dateTime);
    if (!Number.isFinite(ts) || ts < range.startMs || ts > range.endMs) {
      continue;
    }

    if (selectedAccountId !== null && op.accountId !== selectedAccountId) {
      continue;
    }

    const opType = (op.type || 'EXPENSE').toUpperCase();
    const direction: 'expense' | 'income' =
      opType === 'INCOME' ? 'income' : 'expense';

    const rawAmount = typeof op.amount === 'number' ? op.amount : Number(op.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;

    const opCurrency = (op.currency || targetCurrency).toUpperCase();
    const rate =
      opCurrency === targetCurrency
        ? 1
        : getRateToMain(opCurrency, ratesMap, targetCurrency);
    const convertedAmount =
      Number.isFinite(rate) && rate > 0 ? rawAmount * rate : rawAmount;

    const categoryId = op.categoryId ?? null;
    const rawCategoryName = op.category?.trim() || UNCATEGORIZED_LABEL;
    const uncategorized = isUncategorizedCategory(categoryId, rawCategoryName);
    const categoryName = uncategorized ? UNCATEGORIZED_LABEL : rawCategoryName;
    const categoryIcon =
      op.categoryIcon?.trim() || (uncategorized ? UNCATEGORIZED_ICON : null);
    const categoryColor = normalizeExplicitColor(op.categoryColor);

    const account = accountsById[op.accountId];
    const historyItem: HistoryItem = mapApiOperationToHistoryItem(
      op,
      accountsById,
      DEFAULT_ACCENT_COLOR,
    );
    if (uncategorized && !historyItem.categoryIcon) {
      historyItem.categoryIcon = UNCATEGORIZED_ICON;
    }

    result.push({
      id: String(op.id),
      rawId: op.id,
      direction,
      isTransfer: false,
      amount: convertedAmount,
      originalAmount: rawAmount,
      originalCurrency: opCurrency,
      timestamp: ts,
      dateTime: op.dateTime,
      categoryId,
      categoryName,
      categoryIcon,
      categoryColor,
      accountId: op.accountId,
      accountName: account?.name || op.account || 'Счёт',
      accountIcon: account?.icon ?? op.accountIcon ?? 'wallet',
      accountColor: normalizeExplicitColor(account?.color ?? op.accountColor, {
        treatDefaultAccountAsNull: true,
      }),
      recipient: (op.recipient || op.merchant || '').trim(),
      tags: Array.isArray(op.tags) ? op.tags : [],
      historyItem,
    });
  }

  result.sort((a, b) => b.timestamp - a.timestamp);
  return result;
}

export function buildReportBuckets(
  ops: readonly ReportConvertedOperation[],
  preset: ReportPeriodPreset,
  range: ReportDateRange,
): ReportBucketPoint[] {
  const spanMs = Math.max(DAY_MS, range.endMs - range.startMs);
  const startDate = new Date(range.startMs);
  const endDate = new Date(range.endMs);
  const yearDiff = endDate.getFullYear() - startDate.getFullYear();

  const buckets: ReportBucketPoint[] = [];

  if ((preset === 'max' || spanMs > 400 * DAY_MS) && yearDiff >= 1) {
    for (let y = startDate.getFullYear(); y <= endDate.getFullYear(); y += 1) {
      const bStart = new Date(y, 0, 1, 0, 0, 0, 0).getTime();
      const bEnd = new Date(y, 11, 31, 23, 59, 59, 999).getTime();
      buckets.push({
        key: `y-${y}`,
        label: String(y),
        rangeLabel: formatRangeLabel(bStart, bEnd),
        startMs: bStart,
        endMs: bEnd,
        income: 0,
        expense: 0,
        net: 0,
        operations: [],
      });
    }
  } else if (preset === '6m' || preset === '1y' || spanMs > 45 * DAY_MS) {
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const limit = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
    let guard = 0;
    while (cursor.getTime() <= limit.getTime() && guard < 36) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const bStart = new Date(y, m, 1, 0, 0, 0, 0).getTime();
      const bEnd = new Date(y, m + 1, 0, 23, 59, 59, 999).getTime();
      buckets.push({
        key: `m-${y}-${m}`,
        label: MONTHS_SHORT_NOM_RU[m],
        rangeLabel: formatRangeLabel(bStart, bEnd),
        startMs: bStart,
        endMs: bEnd,
        income: 0,
        expense: 0,
        net: 0,
        operations: [],
      });
      cursor.setMonth(cursor.getMonth() + 1);
      guard += 1;
    }
  } else {
    const cursor = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
      0,
      0,
      0,
      0,
    );
    const limit = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate(),
      0,
      0,
      0,
      0,
    );
    let guard = 0;
    while (cursor.getTime() <= limit.getTime() && guard < 64) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const day = cursor.getDate();
      const bStart = new Date(y, m, day, 0, 0, 0, 0).getTime();
      const bEnd = new Date(y, m, day, 23, 59, 59, 999).getTime();
      buckets.push({
        key: `d-${y}-${m}-${day}`,
        label: String(day),
        rangeLabel: formatDayMonthFullRu(bStart, true),
        startMs: bStart,
        endMs: bEnd,
        income: 0,
        expense: 0,
        net: 0,
        operations: [],
      });
      cursor.setDate(cursor.getDate() + 1);
      guard += 1;
    }
  }

  for (const op of ops) {
    for (const bucket of buckets) {
      if (op.timestamp >= bucket.startMs && op.timestamp <= bucket.endMs) {
        if (op.direction === 'income') bucket.income += op.amount;
        else bucket.expense += op.amount;
        bucket.net = bucket.income - bucket.expense;
        bucket.operations.push(op);
        break;
      }
    }
  }

  return buckets;
}

function buildLineSeriesTimestamps(range: ReportDateRange): number[] {
  const startDay = new Date(range.startMs);
  startDay.setHours(0, 0, 0, 0);
  const endDay = new Date(range.endMs);
  endDay.setHours(0, 0, 0, 0);
  const dayCount = Math.round((endDay.getTime() - startDay.getTime()) / DAY_MS) + 1;

  if (dayCount <= 400) {
    const timestamps: number[] = [];
    const cursor = new Date(startDay);
    while (cursor.getTime() <= endDay.getTime()) {
      const eod = new Date(cursor);
      eod.setHours(23, 59, 59, 999);
      timestamps.push(Math.min(eod.getTime(), range.endMs));
      cursor.setDate(cursor.getDate() + 1);
    }
    if (timestamps.length === 1) {
      timestamps.unshift(range.startMs);
    }
    return timestamps;
  }

  const spanMs = Math.max(DAY_MS, range.endMs - range.startMs);
  const count = 366;
  const timestamps: number[] = [];
  for (let i = 0; i < count; i += 1) {
    timestamps.push(range.startMs + (i / (count - 1)) * spanMs);
  }
  return timestamps;
}

export function buildCumulativeLineSeries(
  ops: readonly ReportConvertedOperation[],
  direction: 'expense' | 'income',
  range: ReportDateRange,
): ReportLineSeries {
  const directional = ops
    .filter(op => op.direction === direction)
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp);

  const spanMs = Math.max(DAY_MS, range.endMs - range.startMs);
  const timestamps = buildLineSeriesTimestamps(range);
  const points: ReportLinePoint[] = [];

  let cursor = 0;
  let running = 0;

  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    while (cursor < directional.length && directional[cursor].timestamp <= ts) {
      running += directional[cursor].amount;
      cursor += 1;
    }
    points.push({
      index: i,
      timestamp: ts,
      value: running,
      label: formatShortDateRu(ts),
    });
  }

  while (cursor < directional.length) {
    running += directional[cursor].amount;
    cursor += 1;
  }
  if (points.length > 0) {
    points[points.length - 1] = {
      ...points[points.length - 1],
      value: running,
    };
  }

  return {
    points,
    total: running,
    peakValue: running,
    xStartLabel: formatAxisDateLabel(range.startMs, spanMs),
    xEndLabel: formatAxisDateLabel(range.endMs, spanMs),
  };
}

function dedupeReportOperations(
  ops: readonly ReportConvertedOperation[],
): ReportConvertedOperation[] {
  const seen = new Set<string>();
  const unique: ReportConvertedOperation[] = [];
  for (const op of ops) {
    if (seen.has(op.id)) continue;
    seen.add(op.id);
    unique.push(op);
  }
  return unique;
}

export function buildReportBreakdown(
  ops: readonly ReportConvertedOperation[],
  groupBy: ReportGroupBy,
  accountsById: Record<number, AccountResponse>,
): ReportBreakdownItem[] {
  if (ops.length === 0) return [];

  const total = ops.reduce((sum, op) => sum + op.amount, 0);

  if (groupBy === 'operation') {
    return ops
      .slice()
      .sort((a, b) => b.amount - a.amount)
      .map(op => ({
        key: `op-${op.id}`,
        label: op.categoryName,
        amount: op.amount,
        percent: total > 0 ? Math.round((op.amount / total) * 100) : 0,
        count: 1,
        color: op.categoryColor,
        icon: op.categoryIcon,
        operations: [op],
      }));
  }

  const map = new Map<
    string,
    {
      key: string;
      label: string;
      amount: number;
      icon: string | null;
      color: string | null;
      isTag?: boolean;
      operations: ReportConvertedOperation[];
    }
  >();

  const addEntry = (
    key: string,
    label: string,
    op: ReportConvertedOperation,
    icon: string | null,
    color: string | null,
    isTag = false,
  ) => {
    const existing = map.get(key);
    if (existing) {
      existing.amount += op.amount;
      existing.operations.push(op);
      if (!existing.icon && icon) existing.icon = icon;
      if (!existing.color && color) existing.color = color;
    } else {
      map.set(key, {
        key,
        label,
        amount: op.amount,
        icon,
        color,
        isTag,
        operations: [op],
      });
    }
  };

  for (const op of ops) {
    if (groupBy === 'category') {
      if (isUncategorizedCategory(op.categoryId, op.categoryName)) {
        addEntry(
          'cat-uncategorized',
          UNCATEGORIZED_LABEL,
          op,
          op.categoryIcon || UNCATEGORIZED_ICON,
          op.categoryColor,
        );
      } else {
        const key = `cat-${op.categoryId}`;
        addEntry(key, op.categoryName, op, op.categoryIcon, op.categoryColor);
      }
    } else if (groupBy === 'recipient') {
      const label = op.recipient || 'Без получателя';
      addEntry(`rec-${label.toLowerCase()}`, label, op, null, null);
    } else if (groupBy === 'account') {
      const acc = accountsById[op.accountId];
      addEntry(
        `acc-${op.accountId}`,
        acc?.name || op.accountName,
        op,
        acc?.icon ?? op.accountIcon ?? 'wallet',
        normalizeExplicitColor(acc?.color ?? op.accountColor, {
          treatDefaultAccountAsNull: true,
        }),
      );
    } else {
      if (!op.tags || op.tags.length === 0) {
        continue;
      }
      const seenTagIds = new Set<number>();
      for (const tag of op.tags) {
        if (seenTagIds.has(tag.id)) continue;
        seenTagIds.add(tag.id);
        addEntry(
          `tag-${tag.id}`,
          tag.name || 'Метка',
          op,
          tag.icon || 'tag',
          normalizeExplicitColor(tag.color),
          true,
        );
      }
    }
  }

  const sorted = Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  const percentBase =
    groupBy === 'tag'
      ? sorted.reduce((sum, entry) => sum + entry.amount, 0)
      : total;

  return sorted.map(entry => ({
    key: entry.key,
    label: entry.label,
    amount: entry.amount,
    percent: percentBase > 0 ? Math.round((entry.amount / percentBase) * 100) : 0,
    count: entry.operations.length,
    color: entry.color,
    icon: entry.icon,
    isTag: entry.isTag,
    operations: entry.operations,
  }));
}

export function buildDonutSegments(
  items: readonly ReportBreakdownItem[],
): ReportDonutSegment[] {
  if (items.length === 0) return [];
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (total <= 0) return [];

  let normalized: ReportBreakdownItem[];
  if (items.length > 7) {
    const primary = items.filter((item, idx) => idx < 6 && item.percent >= 2);
    const keepCount = Math.max(primary.length, 5);
    const head = items.slice(0, keepCount);
    const tail = items.slice(keepCount);
    const tailAmount = tail.reduce((sum, it) => sum + it.amount, 0);
    const tailOps = dedupeReportOperations(tail.flatMap(it => it.operations));
    normalized = [
      ...head,
      {
        key: '__other__',
        label: 'Прочее',
        amount: tailAmount,
        percent: Math.round((tailAmount / total) * 100),
        count: tailOps.length,
        color: null,
        icon: 'other-1',
        isOther: true,
        operations: tailOps,
      },
    ];
  } else {
    normalized = [...items];
  }

  const gapDeg = normalized.length > 1 ? 4 : 0;
  const totalGap = gapDeg * normalized.length;
  const usableDeg = Math.max(1, 360 - totalGap);

  let angleCursor = -90;
  let monoCursor = 0;
  return normalized.map(item => {
    const sweep = Math.max(2, (item.amount / total) * usableDeg);
    const startAngle = angleCursor;
    const endAngle = startAngle + sweep;
    angleCursor = endAngle + gapDeg;
    const monoIndex = item.color !== null ? -1 : monoCursor++;
    return {
      key: item.key,
      label: item.label,
      amount: item.amount,
      percent: item.percent,
      count: item.count,
      color: item.color,
      monoIndex,
      icon: item.icon,
      startAngle,
      endAngle,
      isOther: Boolean(item.isOther),
      item,
    };
  });
}

export function groupReportOperationsByDay(
  ops: readonly ReportConvertedOperation[],
  currencyCode: string,
  direction: 'expense' | 'income' | 'mixed',
): ReportDayGroup[] {
  const byDay = new Map<string, ReportConvertedOperation[]>();
  const sorted = dedupeReportOperations(ops).sort(
    (a, b) => b.timestamp - a.timestamp,
  );

  for (const op of sorted) {
    const d = new Date(op.timestamp);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const list = byDay.get(key);
    if (list) list.push(op);
    else byDay.set(key, [op]);
  }

  const groups: ReportDayGroup[] = [];
  for (const [key, operations] of byDay.entries()) {
    const net = operations.reduce(
      (sum, op) =>
        direction === 'mixed'
          ? sum + (op.direction === 'income' ? op.amount : -op.amount)
          : sum + op.amount,
      0,
    );
    groups.push({
      key,
      dateLabel: formatShortDateRu(operations[0].timestamp),
      totalAmount: net,
      totalLabel:
        direction === 'expense'
          ? formatReportAmount(net, currencyCode, { forceMinus: true })
          : direction === 'income'
            ? formatReportAmount(net, currencyCode, { signed: true })
            : formatReportAmount(net, currencyCode, { signed: true }),
      operations,
    });
  }

  return groups;
}

export function computeBarBucketAverage(
  buckets: readonly ReportBucketPoint[],
  mode: 'expense' | 'income',
): { average: number; unitLabel: string } | null {
  if (buckets.length === 0) return null;
  const total = buckets.reduce(
    (sum, bucket) => sum + (mode === 'income' ? bucket.income : bucket.expense),
    0,
  );
  const average = total / buckets.length;
  const firstKey = buckets[0].key || '';
  const unitLabel = firstKey.startsWith('y-')
    ? 'в год'
    : firstKey.startsWith('m-')
      ? 'в месяц'
      : 'в день';
  return { average, unitLabel };
}

export type CashflowGlowTone = 'positive' | 'negative' | 'zero';

export function resolveCashflowGlowTone(netAmount: number): CashflowGlowTone {
  if (!Number.isFinite(netAmount) || Math.abs(netAmount) <= 0.004) {
    return 'zero';
  }
  return netAmount > 0 ? 'positive' : 'negative';
}

const ACCOUNT_TYPE_LABELS_RU: Record<string, string> = {
  REGULAR: 'Обычный',
  CARD: 'Карта',
  CASH: 'Наличные',
  SAVINGS: 'Накопления',
  CRYPTO: 'Крипта',
  INVESTMENT: 'Инвестиции',
};

export function computeCurrentBalance(
  accounts: readonly AccountResponse[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
): number {
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  if (selectedAccountId !== null) {
    const account = accounts.find(a => a.id === selectedAccountId);
    const bal =
      account && typeof account.balance === 'number'
        ? account.balance
        : Number(account?.balance);
    return Number.isFinite(bal) ? bal : 0;
  }

  let total = 0;
  for (const acc of accounts) {
    if (!acc) continue;
    const rawBal =
      typeof acc.balance === 'number' ? acc.balance : Number(acc.balance);
    if (!Number.isFinite(rawBal)) continue;
    const accCurrency = (acc.currency || normalizedMain).toUpperCase();
    const rate =
      accCurrency === normalizedMain
        ? 1
        : getRateToMain(accCurrency, ratesMap, normalizedMain);
    total += rawBal * (Number.isFinite(rate) && rate > 0 ? rate : 1);
  }
  return total;
}

interface BalanceDeltaEvent {
  timestamp: number;
  delta: number;
}

function collectBalanceDeltas(
  operations: readonly OperationResponse[],
  accountsById: Record<number, AccountResponse>,
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
): BalanceDeltaEvent[] {
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  const targetCurrency =
    selectedAccountId !== null && accountsById[selectedAccountId]?.currency
      ? accountsById[selectedAccountId].currency.toUpperCase()
      : normalizedMain;

  const events: BalanceDeltaEvent[] = [];

  for (const op of operations) {
    if (!op) continue;
    const ts = parseOperationTimestamp(op.dateTime);
    if (!Number.isFinite(ts)) continue;

    if (selectedAccountId === null) {
      if (isTransferOperation(op)) continue;
    } else if (op.accountId !== selectedAccountId) {
      continue;
    }

    const rawAmount =
      typeof op.amount === 'number' ? op.amount : Number(op.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;

    const opCurrency = (op.currency || targetCurrency).toUpperCase();
    const rate =
      opCurrency === targetCurrency
        ? 1
        : getRateToMain(opCurrency, ratesMap, targetCurrency);
    const converted =
      Number.isFinite(rate) && rate > 0 ? rawAmount * rate : rawAmount;
    const opType = (op.type || 'EXPENSE').toUpperCase();
    const delta = opType === 'INCOME' ? converted : -converted;

    events.push({ timestamp: ts, delta });
  }

  events.sort((a, b) => a.timestamp - b.timestamp);
  return events;
}

export function buildBalanceLineSeries(
  operations: readonly OperationResponse[],
  accounts: readonly AccountResponse[],
  accountsById: Record<number, AccountResponse>,
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
  range: ReportDateRange,
): Omit<ReportBalanceSummary, 'accountBreakdown'> {
  const currentBalance = computeCurrentBalance(
    accounts,
    ratesMap,
    mainCurrency,
    selectedAccountId,
  );
  const events = collectBalanceDeltas(
    operations,
    accountsById,
    ratesMap,
    mainCurrency,
    selectedAccountId,
  );

  // Derive endBalance by rolling back all operations strictly after range.endMs
  let endBalance = currentBalance;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i].timestamp > range.endMs) {
      endBalance -= events[i].delta;
    } else {
      break;
    }
  }

  // Derive startBalance by rolling back operations within [range.startMs, range.endMs]
  let startBalance = endBalance;
  const inRangeEvents: BalanceDeltaEvent[] = [];
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    if (ev.timestamp > range.endMs) continue;
    if (ev.timestamp < range.startMs) break;
    startBalance -= ev.delta;
    inRangeEvents.push(ev);
  }
  inRangeEvents.reverse();

  const spanMs = Math.max(DAY_MS, range.endMs - range.startMs);
  const timestamps = buildLineSeriesTimestamps(range);
  const points: ReportLinePoint[] = [];

  let cursor = 0;
  let running = startBalance;
  let minBalance = startBalance;
  let maxBalance = startBalance;

  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    while (
      cursor < inRangeEvents.length &&
      inRangeEvents[cursor].timestamp <= ts
    ) {
      running += inRangeEvents[cursor].delta;
      cursor += 1;
    }
    if (running < minBalance) minBalance = running;
    if (running > maxBalance) maxBalance = running;
    points.push({
      index: i,
      timestamp: ts,
      value: running,
      label: formatShortDateRu(ts),
    });
  }

  while (cursor < inRangeEvents.length) {
    running += inRangeEvents[cursor].delta;
    cursor += 1;
  }
  if (running < minBalance) minBalance = running;
  if (running > maxBalance) maxBalance = running;
  if (points.length > 0) {
    points[points.length - 1] = {
      ...points[points.length - 1],
      value: running,
    };
  }

  const finalEndBalance = points.length > 0 ? points[points.length - 1].value : endBalance;
  const periodDelta = finalEndBalance - startBalance;
  const periodDeltaPercent =
    Math.abs(startBalance) > 0.004
      ? Math.round((periodDelta / Math.abs(startBalance)) * 100)
      : null;

  return {
    currentBalance,
    startBalance,
    endBalance: finalEndBalance,
    minBalance,
    maxBalance,
    periodDelta,
    periodDeltaPercent,
    line: {
      points,
      total: finalEndBalance,
      peakValue: maxBalance,
      minValue: minBalance,
      xStartLabel: formatAxisDateLabel(range.startMs, spanMs),
      xEndLabel: formatAxisDateLabel(range.endMs, spanMs),
    },
  };
}

export function populateBucketClosingBalances(
  buckets: readonly ReportBucketPoint[],
  operations: readonly OperationResponse[],
  accounts: readonly AccountResponse[],
  accountsById: Record<number, AccountResponse>,
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
): ReportBucketPoint[] {
  if (buckets.length === 0) return [];
  const currentBalance = computeCurrentBalance(
    accounts,
    ratesMap,
    mainCurrency,
    selectedAccountId,
  );
  const events = collectBalanceDeltas(
    operations,
    accountsById,
    ratesMap,
    mainCurrency,
    selectedAccountId,
  );

  // Walk backwards through buckets and events in O(B + E)
  let evIdx = events.length - 1;
  let running = currentBalance;
  const result: ReportBucketPoint[] = new Array(buckets.length);

  for (let bIdx = buckets.length - 1; bIdx >= 0; bIdx -= 1) {
    const bucket = buckets[bIdx];
    while (evIdx >= 0 && events[evIdx].timestamp > bucket.endMs) {
      running -= events[evIdx].delta;
      evIdx -= 1;
    }
    result[bIdx] = {
      ...bucket,
      closingBalance: running,
    };
  }

  return result;
}

export function buildBalanceAccountBreakdown(
  accounts: readonly AccountResponse[],
  filteredOps: readonly ReportConvertedOperation[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
): ReportBreakdownItem[] {
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  const targetCurrency =
    selectedAccountId !== null
      ? (
          accounts.find(a => a.id === selectedAccountId)?.currency ||
          normalizedMain
        ).toUpperCase()
      : normalizedMain;

  const scopedAccounts =
    selectedAccountId !== null
      ? accounts.filter(a => a.id === selectedAccountId)
      : accounts;

  if (scopedAccounts.length === 0) return [];

  const opsByAccount = new Map<number, ReportConvertedOperation[]>();
  for (const op of filteredOps) {
    const list = opsByAccount.get(op.accountId);
    if (list) list.push(op);
    else opsByAccount.set(op.accountId, [op]);
  }

  const rows = scopedAccounts.map(acc => {
    const rawBal =
      typeof acc.balance === 'number' ? acc.balance : Number(acc.balance);
    const safeRawBal = Number.isFinite(rawBal) ? rawBal : 0;
    const accCurrency = (acc.currency || normalizedMain).toUpperCase();
    const rate =
      accCurrency === targetCurrency
        ? 1
        : getRateToMain(accCurrency, ratesMap, targetCurrency);
    const convertedBal =
      safeRawBal * (Number.isFinite(rate) && rate > 0 ? rate : 1);
    const typeLabel =
      ACCOUNT_TYPE_LABELS_RU[(acc.type || '').toUpperCase()] || 'Счёт';
    const subtitle =
      accCurrency !== targetCurrency
        ? `${typeLabel} · ${formatReportAmount(safeRawBal, accCurrency)}`
        : typeLabel;
    const accountOps = opsByAccount.get(acc.id) ?? [];

    return {
      key: `acc-${acc.id}`,
      label: acc.name || 'Счёт',
      amount: convertedBal,
      percent: 0,
      count: accountOps.length,
      color: normalizeExplicitColor(acc.color, {
        treatDefaultAccountAsNull: true,
      }),
      icon: acc.icon || 'wallet',
      subtitle,
      operations: accountOps,
    };
  });

  const totalPositive = rows.reduce(
    (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
    0,
  );

  rows.sort((a, b) => b.amount - a.amount);

  return rows.map(item => ({
    ...item,
    percent:
      item.amount > 0 && totalPositive > 0
        ? Math.round((item.amount / totalPositive) * 100)
        : 0,
  }));
}

export const CURRENCY_CHART_COLORS: Record<string, string> = {
  BYN: '#22C55E',
  USD: '#3B82F6',
  EUR: '#8B5CF6',
  RUB: '#F97316',
  PLN: '#EF4444',
  GBP: '#14B8A6',
  CHF: '#EC4899',
  CNY: '#F59E0B',
  KZT: '#06B6D4',
  TRY: '#E11D48',
  UAH: '#EAB308',
  AED: '#10B981',
  GEL: '#6366F1',
  JPY: '#A855F7',
};

export function resolveCurrencyChartColor(code: string): string | null {
  const normalized = code.trim().toUpperCase();
  return CURRENCY_CHART_COLORS[normalized] ?? null;
}

export function formatCurrenciesCountRu(count: number): string {
  const abs = Math.abs(Math.floor(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${abs} валют`;
  if (mod10 === 1) return `${abs} валюта`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} валюты`;
  return `${abs} валют`;
}

export function formatAccountsCountRu(count: number): string {
  const abs = Math.abs(Math.floor(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${abs} счетов`;
  if (mod10 === 1) return `${abs} счёт`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} счёта`;
  return `${abs} счетов`;
}

const STACK_FALLBACK_COLORS: readonly string[] = [
  '#94A3B8',
  '#A1A1AA',
  '#64748B',
  '#CBD5E1',
];

export function resolveStackSegmentColor(code: string, fallbackIdx: number): string {
  return (
    resolveCurrencyChartColor(code) ??
    STACK_FALLBACK_COLORS[fallbackIdx % STACK_FALLBACK_COLORS.length]
  );
}

export function toggleCurrencyFilterSelection(
  current: readonly string[] | null,
  code: string,
  allCodes: readonly string[],
): string[] | null {
  const uniqueAll: string[] = [];
  const seen = new Set<string>();
  for (const c of allCodes) {
    const normalized = c.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    uniqueAll.push(normalized);
  }
  if (uniqueAll.length <= 1) return null;

  const target = code.trim().toUpperCase();
  if (!target || !seen.has(target)) {
    return current ? current.filter(c => seen.has(c.toUpperCase())) : null;
  }

  if (current === null) {
    return [target];
  }

  const normalizedCurrent = current
    .map(c => c.trim().toUpperCase())
    .filter(c => seen.has(c));

  if (normalizedCurrent.includes(target)) {
    const next = normalizedCurrent.filter(c => c !== target);
    return next.length === 0 ? null : next;
  }

  const next = [...normalizedCurrent, target];
  const nextSet = new Set(next);
  if (uniqueAll.every(c => nextSet.has(c))) {
    return null;
  }
  return next;
}

export function buildCurrencySummary(
  accounts: readonly AccountResponse[],
  filteredOps: readonly ReportConvertedOperation[],
  rawOperations: readonly OperationResponse[],
  ratesMap: Record<string, number>,
  mainCurrency: string,
  selectedAccountId: number | null,
  range: ReportDateRange,
  buckets: readonly ReportBucketPoint[],
): ReportCurrencySummary {
  const normalizedMain = (mainCurrency || 'BYN').toUpperCase();
  const scopedAccounts =
    selectedAccountId !== null
      ? accounts.filter(a => a.id === selectedAccountId)
      : accounts;
  const targetCurrency =
    selectedAccountId !== null && scopedAccounts[0]?.currency
      ? scopedAccounts[0].currency.toUpperCase()
      : normalizedMain;

  const accountCurrencyById = new Map<number, string>();
  for (const acc of accounts) {
    if (typeof acc?.id === 'number') {
      accountCurrencyById.set(
        acc.id,
        (acc.currency || normalizedMain).toUpperCase(),
      );
    }
  }

  const opsByAccountCurrency = new Map<string, ReportConvertedOperation[]>();
  for (const op of filteredOps) {
    const code =
      accountCurrencyById.get(op.accountId) ||
      (op.originalCurrency || normalizedMain).toUpperCase();
    const list = opsByAccountCurrency.get(code);
    if (list) list.push(op);
    else opsByAccountCurrency.set(code, [op]);
  }

  const balanceBucketsMap = new Map<
    string,
    { nativeTotal: number; convertedTotal: number; accountCount: number }
  >();
  let totalBalance = 0;

  for (const acc of scopedAccounts) {
    const rawBal =
      typeof acc.balance === 'number' ? acc.balance : Number(acc.balance);
    const safeRawBal = Number.isFinite(rawBal) ? rawBal : 0;
    const code = (acc.currency || normalizedMain).toUpperCase();
    const rate =
      code === targetCurrency
        ? 1
        : getRateToMain(code, ratesMap, targetCurrency);
    const converted =
      safeRawBal * (Number.isFinite(rate) && rate > 0 ? rate : 1);
    totalBalance += converted;

    const existing = balanceBucketsMap.get(code);
    if (existing) {
      existing.nativeTotal += safeRawBal;
      existing.convertedTotal += converted;
      existing.accountCount += 1;
    } else {
      balanceBucketsMap.set(code, {
        nativeTotal: safeRawBal,
        convertedTotal: converted,
        accountCount: 1,
      });
    }
  }

  const breakdownRaw: ReportBreakdownItem[] = Array.from(
    balanceBucketsMap.entries(),
  ).map(([code, entry]) => {
    const countLabel = formatAccountsCountRu(entry.accountCount);
    const subtitle =
      code !== targetCurrency
        ? `${code} · ${countLabel} · ${formatReportAmount(entry.nativeTotal, code)}`
        : `${code} · ${countLabel}`;
    return {
      key: `curr-${code}`,
      label: getCurrencyName(code) || code,
      currencyCode: code,
      amount: entry.convertedTotal,
      percent: 0,
      count: entry.accountCount,
      color: resolveCurrencyChartColor(code),
      icon: null,
      subtitle,
      operations: opsByAccountCurrency.get(code) ?? [],
    };
  });

  const totalPositiveBalance = breakdownRaw.reduce(
    (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
    0,
  );
  breakdownRaw.sort((a, b) => b.amount - a.amount);

  const breakdown = breakdownRaw.map(item => ({
    ...item,
    percent:
      item.amount > 0 && totalPositiveBalance > 0
        ? Math.round((item.amount / totalPositiveBalance) * 100)
        : 0,
  }));

  const expenseMap = new Map<
    string,
    {
      convertedTotal: number;
      nativeTotal: number;
      operations: ReportConvertedOperation[];
    }
  >();

  for (const op of filteredOps) {
    if (op.direction !== 'expense' || op.isTransfer) continue;
    const code = (op.originalCurrency || targetCurrency).toUpperCase();
    const existing = expenseMap.get(code);
    if (existing) {
      existing.convertedTotal += op.amount;
      existing.nativeTotal += op.originalAmount;
      existing.operations.push(op);
    } else {
      expenseMap.set(code, {
        convertedTotal: op.amount,
        nativeTotal: op.originalAmount,
        operations: [op],
      });
    }
  }

  const expenseRaw: ReportBreakdownItem[] = Array.from(
    expenseMap.entries(),
  ).map(([code, entry]) => {
    const opsLabel = formatOperationsCountRu(entry.operations.length);
    const subtitle =
      code !== targetCurrency
        ? `${code} · ${opsLabel} · ${formatReportAmount(entry.nativeTotal, code)}`
        : `${code} · ${opsLabel}`;
    return {
      key: `curr-exp-${code}`,
      label: getCurrencyName(code) || code,
      currencyCode: code,
      amount: entry.convertedTotal,
      percent: 0,
      count: entry.operations.length,
      color: resolveCurrencyChartColor(code),
      icon: null,
      subtitle,
      operations: entry.operations,
    };
  });

  const totalExpenses = expenseRaw.reduce(
    (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
    0,
  );
  expenseRaw.sort((a, b) => b.amount - a.amount);

  const expenseBreakdown = expenseRaw.map(item => ({
    ...item,
    percent:
      item.amount > 0 && totalExpenses > 0
        ? Math.round((item.amount / totalExpenses) * 100)
        : 0,
  }));

  const incomeMap = new Map<
    string,
    {
      convertedTotal: number;
      nativeTotal: number;
      operations: ReportConvertedOperation[];
    }
  >();

  for (const op of filteredOps) {
    if (op.direction !== 'income' || op.isTransfer) continue;
    const code = (op.originalCurrency || targetCurrency).toUpperCase();
    const existing = incomeMap.get(code);
    if (existing) {
      existing.convertedTotal += op.amount;
      existing.nativeTotal += op.originalAmount;
      existing.operations.push(op);
    } else {
      incomeMap.set(code, {
        convertedTotal: op.amount,
        nativeTotal: op.originalAmount,
        operations: [op],
      });
    }
  }

  const incomeRaw: ReportBreakdownItem[] = Array.from(
    incomeMap.entries(),
  ).map(([code, entry]) => {
    const opsLabel = formatOperationsCountRu(entry.operations.length);
    const subtitle =
      code !== targetCurrency
        ? `${code} · ${opsLabel} · ${formatReportAmount(entry.nativeTotal, code)}`
        : `${code} · ${opsLabel}`;
    return {
      key: `curr-inc-${code}`,
      label: getCurrencyName(code) || code,
      currencyCode: code,
      amount: entry.convertedTotal,
      percent: 0,
      count: entry.operations.length,
      color: resolveCurrencyChartColor(code),
      icon: null,
      subtitle,
      operations: entry.operations,
    };
  });

  const totalIncome = incomeRaw.reduce(
    (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
    0,
  );
  incomeRaw.sort((a, b) => b.amount - a.amount);

  const incomeBreakdown = incomeRaw.map(item => ({
    ...item,
    percent:
      item.amount > 0 && totalIncome > 0
        ? Math.round((item.amount / totalIncome) * 100)
        : 0,
  }));

  // Precompute per-currency balance delta events (used for both stacked bars and multi-line chart)
  const currencyEventsByCode = new Map<string, BalanceDeltaEvent[]>();
  const currencyColorByCode = new Map<string, string>();
  breakdown.forEach((item, idx) => {
    const code = (item.currencyCode || '').toUpperCase();
    currencyColorByCode.set(code, resolveStackSegmentColor(code, idx));
    const accIds = new Set(
      scopedAccounts
        .filter(a => (a.currency || normalizedMain).toUpperCase() === code)
        .map(a => a.id),
    );
    const events: BalanceDeltaEvent[] = [];
    for (const op of rawOperations) {
      if (!op || !accIds.has(op.accountId)) continue;
      const ts = parseOperationTimestamp(op.dateTime);
      if (!Number.isFinite(ts)) continue;
      const rawAmount =
        typeof op.amount === 'number' ? op.amount : Number(op.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;
      const opCurrency = (op.currency || targetCurrency).toUpperCase();
      const rate =
        opCurrency === targetCurrency
          ? 1
          : getRateToMain(opCurrency, ratesMap, targetCurrency);
      const converted =
        Number.isFinite(rate) && rate > 0 ? rawAmount * rate : rawAmount;
      const opType = (op.type || 'EXPENSE').toUpperCase();
      events.push({
        timestamp: ts,
        delta: opType === 'INCOME' ? converted : -converted,
      });
    }
    events.sort((a, b) => a.timestamp - b.timestamp);
    currencyEventsByCode.set(code, events);
  });

  // Walk backwards across period buckets per currency to build stacked balance segments
  const closingByCodeAndBucket = new Map<string, number[]>();
  for (const item of breakdown) {
    const code = (item.currencyCode || '').toUpperCase();
    const events = currencyEventsByCode.get(code) ?? [];
    const closes: number[] = new Array(buckets.length);
    let evIdx = events.length - 1;
    let running = item.amount;
    for (let bIdx = buckets.length - 1; bIdx >= 0; bIdx -= 1) {
      const bucket = buckets[bIdx];
      while (evIdx >= 0 && events[evIdx].timestamp > bucket.endMs) {
        running -= events[evIdx].delta;
        evIdx -= 1;
      }
      closes[bIdx] = running;
    }
    closingByCodeAndBucket.set(code, closes);
  }

  const currencyBuckets: ReportBucketPoint[] = buckets.map((bucket, bIdx) => {
    const stackSegments: ReportBarStackSegment[] = [];
    let totalClosing = 0;
    for (const item of breakdown) {
      const code = (item.currencyCode || '').toUpperCase();
      const val = closingByCodeAndBucket.get(code)?.[bIdx] ?? 0;
      if (val > 0.004) {
        stackSegments.push({
          key: code,
          label: code,
          amount: val,
          color: currencyColorByCode.get(code) ?? STACK_FALLBACK_COLORS[0],
        });
        totalClosing += val;
      }
    }
    return {
      ...bucket,
      closingBalance: totalClosing,
      net: totalClosing,
      stackSegments,
    };
  });

  const buildDirectionalStackedBuckets = (
    direction: 'expense' | 'income',
    orderedBreakdown: readonly ReportBreakdownItem[],
  ): ReportBucketPoint[] => {
    const colorMap = new Map<string, string>();
    orderedBreakdown.forEach((item, idx) => {
      const code = (item.currencyCode || '').toUpperCase();
      colorMap.set(code, resolveStackSegmentColor(code, idx));
    });
    const orderedCodes = orderedBreakdown.map(item =>
      (item.currencyCode || '').toUpperCase(),
    );

    return buckets.map(bucket => {
      const sums = new Map<string, number>();
      for (const op of bucket.operations) {
        if (op.direction !== direction || op.isTransfer) continue;
        const code = (op.originalCurrency || targetCurrency).toUpperCase();
        sums.set(code, (sums.get(code) ?? 0) + op.amount);
      }
      const stackSegments: ReportBarStackSegment[] = [];
      let total = 0;
      for (const code of orderedCodes) {
        const val = sums.get(code) ?? 0;
        if (val > 0.004) {
          stackSegments.push({
            key: code,
            label: code,
            amount: val,
            color: colorMap.get(code) ?? STACK_FALLBACK_COLORS[0],
          });
          total += val;
        }
      }
      return {
        ...bucket,
        expense: direction === 'expense' ? total : bucket.expense,
        income: direction === 'income' ? total : bucket.income,
        net: total,
        stackSegments,
      };
    });
  };

  const expenseCurrencyBuckets = buildDirectionalStackedBuckets(
    'expense',
    expenseBreakdown,
  );
  const incomeCurrencyBuckets = buildDirectionalStackedBuckets(
    'income',
    incomeBreakdown,
  );

  // Build per-currency balance lines over the selected date range
  const spanMs = Math.max(DAY_MS, range.endMs - range.startMs);
  const currencyTimestamps = buildLineSeriesTimestamps(range);
  const xStartLabel = formatAxisDateLabel(range.startMs, spanMs);
  const xEndLabel = formatAxisDateLabel(range.endMs, spanMs);

  const balanceLines: ReportMultiLineItem[] = breakdown.map(item => {
    const code = (item.currencyCode || '').toUpperCase();
    const events = currencyEventsByCode.get(code) ?? [];

    let endBal = item.amount;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i].timestamp > range.endMs) {
        endBal -= events[i].delta;
      } else {
        break;
      }
    }

    let startBal = endBal;
    const inRange: BalanceDeltaEvent[] = [];
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const ev = events[i];
      if (ev.timestamp > range.endMs) continue;
      if (ev.timestamp < range.startMs) break;
      startBal -= ev.delta;
      inRange.push(ev);
    }
    inRange.reverse();

    let cursor = 0;
    let running = startBal;
    let minVal = startBal;
    let maxVal = startBal;
    const points: ReportLinePoint[] = [];

    for (let i = 0; i < currencyTimestamps.length; i += 1) {
      const ts = currencyTimestamps[i];
      while (cursor < inRange.length && inRange[cursor].timestamp <= ts) {
        running += inRange[cursor].delta;
        cursor += 1;
      }
      if (running < minVal) minVal = running;
      if (running > maxVal) maxVal = running;
      points.push({
        index: i,
        timestamp: ts,
        value: running,
        label: formatShortDateRu(ts),
      });
    }
    while (cursor < inRange.length) {
      running += inRange[cursor].delta;
      cursor += 1;
    }
    if (running < minVal) minVal = running;
    if (running > maxVal) maxVal = running;
    if (points.length > 0) {
      points[points.length - 1] = {
        ...points[points.length - 1],
        value: running,
      };
    }

    return {
      key: item.key,
      label: item.currencyCode || item.label,
      color: item.color,
      series: {
        points,
        total: running,
        peakValue: maxVal,
        minValue: minVal,
        xStartLabel,
        xEndLabel,
      },
    };
  });

  const expenseLines: ReportMultiLineItem[] = expenseBreakdown.map(item => ({
    key: item.key,
    label: item.currencyCode || item.label,
    color: item.color,
    series: buildCumulativeLineSeries(item.operations, 'expense', range),
  }));

  const incomeLines: ReportMultiLineItem[] = incomeBreakdown.map(item => ({
    key: item.key,
    label: item.currencyCode || item.label,
    color: item.color,
    series: buildCumulativeLineSeries(item.operations, 'income', range),
  }));

  const dominant = breakdown.find(item => item.amount > 0) ?? breakdown[0] ?? null;

  return {
    totalBalance,
    currencyCount: breakdown.length,
    accountCount: scopedAccounts.length,
    dominantCurrency: dominant?.currencyCode ?? null,
    dominantPercent: dominant?.percent ?? 0,
    breakdown,
    expenseBreakdown,
    incomeBreakdown,
    currencyBuckets,
    expenseCurrencyBuckets,
    incomeCurrencyBuckets,
    balanceLines,
    expenseLines,
    incomeLines,
  };
}

export type ReportChartMetric = 'expense' | 'income' | 'balance' | 'currencies';

export const DEFAULT_CHART_KIND_BY_METRIC: Record<
  ReportChartMetric,
  ReportChartKind
> = {
  expense: 'bar',
  income: 'bar',
  balance: 'line',
  currencies: 'donut',
};

const VALID_CHART_KINDS = new Set<ReportChartKind>(['line', 'bar', 'donut']);

function isValidChartKind(value: unknown): value is ReportChartKind {
  return (
    typeof value === 'string' && VALID_CHART_KINDS.has(value as ReportChartKind)
  );
}

export function normalizeChartKindByMetric(
  raw: unknown,
): Record<ReportChartMetric, ReportChartKind> {
  const source =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    expense: isValidChartKind(source.expense)
      ? source.expense
      : DEFAULT_CHART_KIND_BY_METRIC.expense,
    income: isValidChartKind(source.income)
      ? source.income
      : DEFAULT_CHART_KIND_BY_METRIC.income,
    balance: isValidChartKind(source.balance)
      ? source.balance
      : DEFAULT_CHART_KIND_BY_METRIC.balance,
    currencies: isValidChartKind(source.currencies)
      ? source.currencies
      : DEFAULT_CHART_KIND_BY_METRIC.currencies,
  };
}
