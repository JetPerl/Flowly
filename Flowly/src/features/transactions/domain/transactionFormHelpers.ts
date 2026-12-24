import type {
  DraftAccount,
  DraftCategory,
  DraftTag,
  TransactionDraft,
} from '@/context/_TransactionDraftContext';
import type {
  OperationCreateRequest,
  OperationPatchRequest,
  OperationType,
} from '@/types/operation';
import { DEFAULT_MAIN_CURRENCY, getCurrencySymbol } from '@/utils/currency';
import { sanitizeNumericInput } from '@/utils/formatters';

export const AMOUNT_MAX_LENGTH = 12;
export const MAX_DECIMALS = 2;
export const OPERATION_TYPES: readonly ('expense' | 'income' | 'transfer')[] = [
  'expense',
  'income',
  'transfer',
];
export const OPERATION_LABELS = ['Расход', 'Доход', 'Перевод'];

/**
 * Computes native TextInput maxLength so typing a 3rd decimal digit is blocked
 * natively before rendering (no visible flash/delete), while still allowing
 * editing the integer part when the cursor is placed before the separator.
 */
export function computeAmountMaxLength(amount: string, cursorStart?: number): number {
  const sepIndex = amount.search(/[.,]/);
  if (sepIndex === -1) {
    return AMOUNT_MAX_LENGTH;
  }
  if (cursorStart !== undefined && cursorStart <= sepIndex) {
    return AMOUNT_MAX_LENGTH;
  }
  return Math.min(AMOUNT_MAX_LENGTH, sepIndex + 1 + MAX_DECIMALS);
}

/**
 * Guards against paste or duplicate decimal separators; normal 3rd-decimal
 * keystrokes are already blocked natively by computeAmountMaxLength.
 */
export function normalizeAmountText(text: string): string {
  const withLeadingZero = /^[.,]/.test(text) ? `0${text}` : text;
  const sliced = withLeadingZero.slice(0, AMOUNT_MAX_LENGTH);
  const sepMatch = sliced.match(/[.,]/);
  if (!sepMatch || sepMatch.index === undefined) {
    return sliced;
  }
  const sepIndex = sepMatch.index;
  const head = sliced.slice(0, sepIndex + 1);
  const rawTail = sliced.slice(sepIndex + 1);
  const cleanTail = rawTail.replace(/[.,]/g, '').slice(0, MAX_DECIMALS);
  return cleanTail === rawTail ? sliced : `${head}${cleanTail}`;
}

export function resolvePhotoUrl(uri: string | null, apiBaseUrl: string): string | null {
  if (!uri) return null;
  if (
    uri.startsWith('file://') ||
    uri.startsWith('data:') ||
    uri.startsWith('http://') ||
    uri.startsWith('https://')
  ) {
    return uri;
  }
  const cleanPath = uri.startsWith('/') ? uri : `/${uri}`;
  return `${apiBaseUrl}${cleanPath}`;
}

export function convertAmountByRates(
  value: number,
  from: string,
  to: string,
  ratesMap: Record<string, number> | null | undefined,
  mainCurrency: string = DEFAULT_MAIN_CURRENCY,
): number {
  const upperFrom = from.toUpperCase();
  const upperTo = to.toUpperCase();
  if (upperFrom === upperTo) return value;

  const upperMain = mainCurrency.toUpperCase();
  const rFrom =
    (ratesMap && typeof ratesMap[upperFrom] === 'number' ? ratesMap[upperFrom] : null) ??
    (upperFrom === upperMain ? 1 : null);
  const rTo =
    (ratesMap && typeof ratesMap[upperTo] === 'number' ? ratesMap[upperTo] : null) ??
    (upperTo === upperMain ? 1 : null);

  if (!rFrom || !rTo) return value;
  return value * (rFrom / rTo);
}

export function computeTransferRate(
  fromCurrency: string | null | undefined,
  toCurrency: string | null | undefined,
  ratesMap: Record<string, number> | null | undefined,
  mainCurrency: string = DEFAULT_MAIN_CURRENCY,
): number | null {
  if (!fromCurrency || !toCurrency) return null;
  const upperFrom = fromCurrency.toUpperCase();
  const upperTo = toCurrency.toUpperCase();
  if (upperFrom === upperTo) return 1;

  const upperMain = mainCurrency.toUpperCase();
  const rFrom =
    (ratesMap && typeof ratesMap[upperFrom] === 'number' ? ratesMap[upperFrom] : null) ??
    (upperFrom === upperMain ? 1 : null);
  const rTo =
    (ratesMap && typeof ratesMap[upperTo] === 'number' ? ratesMap[upperTo] : null) ??
    (upperTo === upperMain ? 1 : null);

  if (!rFrom || !rTo || rTo <= 0) return null;
  return rFrom / rTo;
}

export function formatTransferRateLabel(
  fromCurrency: string | null | undefined,
  toCurrency: string | null | undefined,
  rate: number | null,
): string | null {
  if (
    !fromCurrency ||
    !toCurrency ||
    rate === null ||
    !Number.isFinite(rate) ||
    rate <= 0
  ) {
    return null;
  }
  const upperFrom = fromCurrency.toUpperCase();
  const upperTo = toCurrency.toUpperCase();
  if (upperFrom === upperTo) return null;

  const fromSymbol = getCurrencySymbol(upperFrom);
  const toSymbol = getCurrencySymbol(upperTo);
  const formattedRate = rate.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
    useGrouping: false,
  });
  return `1 ${fromSymbol} = ${formattedRate} ${toSymbol}`;
}

export function formatAccountBalance(
  balance: number | null | undefined,
  currency: string | null | undefined,
): string {
  if (typeof balance !== 'number' || !Number.isFinite(balance)) {
    return '—';
  }
  const abs = Math.abs(balance);
  const hasFraction = Math.round(abs * 100) % 100 !== 0;
  const absFormatted = abs
    .toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
    })
    .replace(/,/g, ' ');
  const symbol = currency ? getCurrencySymbol(currency) : '';
  const sign = balance < 0 ? '-' : '';
  return symbol ? `${sign}${absFormatted} ${symbol}` : `${sign}${absFormatted}`;
}

export function formatConvertedPreviewLabel(
  amountText: string,
  type: 'expense' | 'income' | 'transfer',
  fromCurrency: string,
  mainCurrency: string,
  ratesMap: Record<string, number> | null | undefined,
): string {
  const sanitized = sanitizeNumericInput(amountText || '0');
  const num = Number(sanitized);
  const baseValue = Number.isFinite(num) ? num : 0;
  const converted = convertAmountByRates(
    baseValue,
    fromCurrency || DEFAULT_MAIN_CURRENCY,
    mainCurrency,
    ratesMap,
    mainCurrency,
  );
  const hasFraction = Math.round(converted * 100) % 100 !== 0;
  const formatted = converted
    .toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
    })
    .replace(/,/g, ' ');
  const sign = type === 'income' ? '+' : type === 'transfer' ? '±' : '-';
  const symbol = getCurrencySymbol(mainCurrency);
  return `${sign}${formatted} ${symbol}`;
}

export interface ValidationIssue {
  title: string;
  message: string;
}

export function validateTransactionDraft(
  draft: TransactionDraft,
  amountValue: number,
): ValidationIssue | null {
  const isTransfer = draft.type === 'transfer';

  if (!draft.account?.id) {
    return { title: 'Выберите счёт', message: 'Это поле обязательно для сохранения' };
  }
  if (isTransfer && !draft.targetAccount?.id) {
    return {
      title: 'Выберите счёт получателя',
      message: 'Нужен счёт зачисления для перевода',
    };
  }
  if (!isTransfer && !draft.category?.id) {
    return { title: 'Выберите категорию', message: 'Категория обязательна для операции' };
  }
  if (Number.isNaN(amountValue) || amountValue <= 0) {
    return { title: 'Введите сумму', message: 'Укажите сумму операции больше нуля' };
  }
  return null;
}

export function extractValidTagIds(tags: DraftTag[] | undefined): number[] {
  if (!Array.isArray(tags) || tags.length === 0) return [];
  return tags
    .map(t => t.id)
    .filter(id => typeof id === 'number' && !Number.isNaN(id));
}

export function buildTransferPatchPayload(
  draft: TransactionDraft,
  amountSafe: number,
  fromCurrency: string,
  photoUri: string | null,
  isPinned: boolean,
): OperationPatchRequest {
  return {
    amount: amountSafe,
    currency: fromCurrency,
    accountId: draft.account!.id,
    relatedAccountId: draft.targetAccount!.id,
    dateTime: draft.date.toISOString(),
    note: draft.note || '',
    place: draft.place || '',
    photoUrl: photoUri || null,
    isPinned,
    tagIds: extractValidTagIds(draft.tags),
  };
}

export function buildTransferCreatePayload(
  draft: TransactionDraft,
  amountSafe: number,
  fromCurrency: string,
  incomingAmount: number,
  photoUri: string | null,
  isPinned: boolean,
): OperationCreateRequest {
  return {
    type: 'TRANSFER',
    amount: amountSafe,
    currency: fromCurrency,
    accountId: draft.account!.id,
    relatedAccountId: draft.targetAccount!.id,
    targetAmount: Number.isNaN(incomingAmount) ? amountSafe : incomingAmount,
    dateTime: draft.date.toISOString(),
    note: draft.note || '',
    place: draft.place || '',
    recipient: '',
    merchant: '',
    photoUrl: photoUri || null,
    isPinned,
    tagIds: extractValidTagIds(draft.tags),
  };
}

export function buildRegularOperationPayload(
  draft: TransactionDraft,
  amountSafe: number,
  currencyCode: string,
  photoUri: string | null,
  isPinned: boolean,
): OperationCreateRequest {
  return {
    type: draft.type.toUpperCase() as OperationType,
    amount: amountSafe,
    currency: currencyCode,
    accountId: draft.account!.id,
    categoryId: draft.category!.id,
    relatedAccountId: null,
    dateTime: draft.date.toISOString(),
    note: draft.note || '',
    merchant: draft.recipient || '',
    recipient: draft.recipient || '',
    place: draft.place || '',
    photoUrl: photoUri || null,
    isPinned,
    tagIds: extractValidTagIds(draft.tags),
  };
}

export interface HydratedOperationParams {
  existingOperationId: number | null;
  existingTransferOperationIds: string[];
  type?: 'expense' | 'income' | 'transfer';
  amount?: string;
  category?: DraftCategory;
  account?: DraftAccount;
  targetAccount?: DraftAccount;
  date?: Date;
  recipient?: string;
  place?: string;
  note?: string;
  isPinned?: boolean;
  photoUri?: string | null;
  tags?: DraftTag[];
}

export function parseHydratedOperationParam(opParam: string): HydratedOperationParams | null {
  try {
    const decoded = decodeURIComponent(opParam);
    const parsed = JSON.parse(decoded);
    const opIdNum = Number(parsed?.id);

    const existingOperationId = Number.isNaN(opIdNum) ? null : opIdNum;
    const existingTransferOperationIds = Array.isArray(parsed?.transferOperationIds)
      ? parsed.transferOperationIds
          .map((v: unknown) => String(v))
          .filter((v: string) => v.trim().length > 0)
      : [];

    const result: HydratedOperationParams = {
      existingOperationId,
      existingTransferOperationIds,
    };

    if (parsed?.type === 'income' || parsed?.type === 'expense' || parsed?.type === 'transfer') {
      result.type = parsed.type;
    }

    if (parsed?.amount !== undefined) {
      const rawAmount =
        typeof parsed.amount === 'number'
          ? String(parsed.amount)
          : String(parsed.amount || '');
      result.amount = sanitizeNumericInput(rawAmount);
    } else if (parsed?.amountLabel) {
      result.amount = sanitizeNumericInput(String(parsed.amountLabel));
    }

    if (parsed?.category?.id) {
      result.category = {
        id: parsed.category.id,
        name: parsed.category.name || 'Категория',
        icon: parsed.category.icon || null,
        color: parsed.category.color || null,
        parentName: parsed.category.parentName || null,
      };
    }

    if (parsed?.account?.id) {
      result.account = {
        id: parsed.account.id,
        name: parsed.account.name || 'Счёт',
        currency: parsed.account.currency || parsed.currency,
        icon: parsed.account.icon || null,
        color: parsed.account.color || null,
      };
    }

    if (parsed?.targetAccount?.id) {
      result.targetAccount = {
        id: parsed.targetAccount.id,
        name: parsed.targetAccount.name || 'Счёт',
        currency: parsed.targetAccount.currency || parsed.currency,
        icon: parsed.targetAccount.icon || null,
        color: parsed.targetAccount.color || null,
      };
    }

    if (parsed?.date_time || parsed?.dateTime) {
      const d = new Date(parsed.date_time || parsed.dateTime);
      if (!Number.isNaN(d.getTime())) {
        result.date = d;
      }
    }

    if (parsed?.recipient) result.recipient = parsed.recipient;
    if (parsed?.place) result.place = parsed.place;
    if (parsed?.note) result.note = parsed.note;
    if (parsed?.is_pinned !== undefined) result.isPinned = Boolean(parsed.is_pinned);
    if (parsed?.photo_url || parsed?.photoUrl) {
      const uri = parsed.photo_url || parsed.photoUrl;
      if (typeof uri === 'string' && uri.trim().length > 0) {
        result.photoUri = uri;
      }
    }

    if (Array.isArray(parsed?.tags)) {
      result.tags = parsed.tags
        .map((t: Record<string, unknown>) => ({
          id: Number(t.id),
          name: String(t.name ?? ''),
          color: typeof t.color === 'string' ? t.color : null,
          ...(typeof t.icon === 'string' ? { icon: t.icon } : {}),
        }))
        .filter((t: DraftTag) => Number.isFinite(t.id) && t.name.length > 0);
    }

    return result;
  } catch {
    return null;
  }
}

export interface TransactionFormSnapshot {
  type: 'expense' | 'income' | 'transfer';
  amountValue: number;
  customTargetAmountValue: number | null;
  accountId: number | null;
  targetAccountId: number | null;
  categoryId: number | null;
  dateMinute: number;
  tagIdsKey: string;
  recipient: string;
  place: string;
  note: string;
  isPinned: boolean;
  photoUri: string | null;
}

export function normalizeSnapshotAmount(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  const sanitized =
    typeof raw === 'number' ? String(raw) : sanitizeNumericInput(String(raw));
  if (!sanitized) return 0;
  const parsed = Number(sanitized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100) / 100;
}

export function normalizeDateToMinute(date: Date | null | undefined): number {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return 0;
  }
  return Math.floor(date.getTime() / 60_000);
}

export function buildTagIdsKey(tags: DraftTag[] | undefined): string {
  const ids = extractValidTagIds(tags);
  if (ids.length === 0) return '';
  return Array.from(new Set(ids))
    .sort((a, b) => a - b)
    .join(',');
}

export function buildTransactionFormSnapshot(params: {
  type: 'expense' | 'income' | 'transfer';
  amount: string | number | null | undefined;
  customTargetAmount?: string | number | null;
  accountId: number | null | undefined;
  targetAccountId: number | null | undefined;
  categoryId: number | null | undefined;
  date: Date | null | undefined;
  tags?: DraftTag[];
  recipient?: string | null;
  place?: string | null;
  note?: string | null;
  isPinned?: boolean;
  photoUri?: string | null;
}): TransactionFormSnapshot {
  const normalizedTarget =
    params.type === 'transfer' && params.customTargetAmount !== undefined && params.customTargetAmount !== null && String(params.customTargetAmount).trim() !== ''
      ? normalizeSnapshotAmount(params.customTargetAmount)
      : null;

  return {
    type: params.type,
    amountValue: normalizeSnapshotAmount(params.amount),
    customTargetAmountValue: normalizedTarget,
    accountId: params.accountId ?? null,
    targetAccountId: params.type === 'transfer' ? (params.targetAccountId ?? null) : null,
    categoryId: params.type === 'transfer' ? null : (params.categoryId ?? null),
    dateMinute: normalizeDateToMinute(params.date),
    tagIdsKey: buildTagIdsKey(params.tags),
    recipient: (params.recipient ?? '').trim(),
    place: (params.place ?? '').trim(),
    note: (params.note ?? '').trim(),
    isPinned: Boolean(params.isPinned),
    photoUri: params.photoUri?.trim() ? params.photoUri.trim() : null,
  };
}

export function hasTransactionFormChanges(
  current: TransactionFormSnapshot,
  baseline: TransactionFormSnapshot,
  options?: {
    hasPendingExpression?: boolean;
    isDuplicated?: boolean;
  },
): boolean {
  if (options?.isDuplicated || options?.hasPendingExpression) {
    return true;
  }

  return (
    current.type !== baseline.type ||
    current.amountValue !== baseline.amountValue ||
    current.customTargetAmountValue !== baseline.customTargetAmountValue ||
    current.accountId !== baseline.accountId ||
    current.targetAccountId !== baseline.targetAccountId ||
    current.categoryId !== baseline.categoryId ||
    current.dateMinute !== baseline.dateMinute ||
    current.tagIdsKey !== baseline.tagIdsKey ||
    current.recipient !== baseline.recipient ||
    current.place !== baseline.place ||
    current.note !== baseline.note ||
    current.isPinned !== baseline.isPinned ||
    current.photoUri !== baseline.photoUri
  );
}

