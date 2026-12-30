import type { AccountResponse, CategoryDto } from '@/types';
import type {
  StatementConfirmItemRequest,
  StatementOperationType,
  StatementPreviewResponse,
  StatementUploadFile,
} from '@/types/statement';
import type { PickedAccount, PickedCategory } from '@/features/pickers';
import type { HistoryItem } from '@/utils/operationHelpers';
import { getCurrencySymbol } from '@/utils/currency';
import { DEFAULT_ACCENT_COLOR, type EditableImportItem } from '../types';

const SHORT_MONTHS_RU = [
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

const FORBIDDEN_NOTICE_SUBSTRINGS = [
  'чанк',
  'vision-пакет',
  'internalservererror',
  'ratelimiterror',
  'permissiondeniederror',
  'error code:',
  '503',
  '429',
  'llm',
  'tesseract',
  'детерминированн',
  'fallback',
  'amount == 0',
];

export function parseDateParts(
  raw?: string | null,
): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
    };
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
  };
}

export function formatPeriodRange(from?: string | null, to?: string | null): string | null {
  if (!from && !to) return null;
  const f = parseDateParts(from);
  const t = parseDateParts(to);
  if (f && t) {
    const fMonth = SHORT_MONTHS_RU[f.month] ?? '';
    const tMonth = SHORT_MONTHS_RU[t.month] ?? '';
    if (f.year === t.year) {
      return `${f.day} ${fMonth} — ${t.day} ${tMonth} ${t.year}`;
    }
    return `${f.day} ${fMonth} ${f.year} — ${t.day} ${tMonth} ${t.year}`;
  }
  return `${from || '—'} — ${to || '—'}`;
}

export function formatMoney(
  value: number | null | undefined,
  currency?: string | null,
): string {
  const safe = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const formatted = Math.abs(safe).toLocaleString('ru-RU', {
    minimumFractionDigits: Math.round(Math.abs(safe) * 100) % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const symbol = currency ? getCurrencySymbol(currency) : '';
  return symbol ? `${formatted} ${symbol}` : formatted;
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function getFileFormatLabel(file: StatementUploadFile): string {
  const extMatch = file.name?.match(/\.([a-zA-Z0-9]+)$/);
  if (extMatch) {
    return extMatch[1].toUpperCase();
  }
  const mime = (file.mimeType || '').toLowerCase();
  if (mime.includes('pdf')) return 'PDF';
  if (mime.includes('spreadsheetml') || mime.includes('xlsx')) return 'XLSX';
  if (mime.includes('csv') || mime.includes('excel')) return 'CSV';
  if (mime.includes('png')) return 'PNG';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPG';
  return 'Файл';
}

export function sanitizeUserWarnings(warnings?: string[] | null): string[] {
  if (!Array.isArray(warnings)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of warnings) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const low = trimmed.toLowerCase();
    if (FORBIDDEN_NOTICE_SUBSTRINGS.some(tok => low.includes(tok))) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean;
}

export function mapPreviewToEditableItems(
  response: StatementPreviewResponse,
): EditableImportItem[] {
  return (response.operations || [])
    .map(op => ({
      ...op,
      selected: Boolean(op.selectedByDefault),
      categoryId: op.suggestedCategoryId ?? null,
      categoryName: op.suggestedCategoryName ?? null,
      relatedAccountId: op.suggestedRelatedAccountId ?? null,
      relatedAccountName: op.suggestedRelatedAccountName ?? null,
    }))
    .sort((a, b) => {
      const tsA = new Date(a.dateTime).getTime();
      const tsB = new Date(b.dateTime).getTime();
      return (Number.isFinite(tsB) ? tsB : 0) - (Number.isFinite(tsA) ? tsA : 0);
    });
}

export function applyPickedCategoryToItems(
  items: EditableImportItem[],
  targetIndex: number,
  picked: PickedCategory,
): EditableImportItem[] {
  return items.map(entry => {
    if (entry.index !== targetIndex) return entry;
    const nextType: StatementOperationType =
      entry.type === 'TRANSFER'
        ? entry.transferDirection === 'INCOMING'
          ? 'INCOME'
          : 'EXPENSE'
        : entry.type;
    return {
      ...entry,
      type: nextType,
      transferDirection: null,
      relatedAccountId: null,
      relatedAccountName: null,
      categoryId: Number(picked.id),
      categoryName: picked.name,
    };
  });
}

export function applyPickedRelatedAccountToItems(
  items: EditableImportItem[],
  targetIndex: number,
  picked: PickedAccount,
): EditableImportItem[] {
  return items.map(entry =>
    entry.index === targetIndex
      ? {
          ...entry,
          relatedAccountId: picked.id,
          relatedAccountName: picked.name,
        }
      : entry,
  );
}

export function findMissingCategoryItem(
  selectedItems: EditableImportItem[],
): EditableImportItem | undefined {
  return selectedItems.find(item => item.type !== 'TRANSFER' && !item.categoryId);
}

export function buildConfirmOperationsPayload(
  selectedItems: EditableImportItem[],
  preview: StatementPreviewResponse,
  accountsById: Record<number, AccountResponse>,
): StatementConfirmItemRequest[] {
  return selectedItems.map(item => {
    const effectiveType: StatementOperationType = item.type;
    const isPairedTransfer = effectiveType === 'TRANSFER' && item.relatedAccountId !== null;
    const relatedAccount =
      isPairedTransfer && item.relatedAccountId !== null
        ? accountsById[item.relatedAccountId]
        : undefined;
    const resolvedTargetAmount =
      isPairedTransfer &&
      item.originalAmount !== null &&
      item.originalAmount !== undefined &&
      item.originalAmount > 0 &&
      item.originalCurrency &&
      relatedAccount?.currency &&
      item.originalCurrency.toUpperCase() === relatedAccount.currency.toUpperCase()
        ? Number(item.originalAmount)
        : null;

    return {
      type: effectiveType,
      transferDirection:
        effectiveType === 'TRANSFER' ? item.transferDirection ?? 'OUTGOING' : null,
      amount: Number(item.amount),
      currency: item.currency || preview.accountCurrency,
      categoryId: isPairedTransfer ? null : item.categoryId,
      relatedAccountId: isPairedTransfer ? item.relatedAccountId : null,
      targetAmount: resolvedTargetAmount,
      dateTime: item.dateTime,
      merchant: item.merchant || null,
      place: item.city || null,
      recipient: item.merchant || null,
      note: item.note ? item.note.slice(0, 255) : null,
      tagIds: null,
    };
  });
}

export function buildHistoryItem(
  item: EditableImportItem,
  preview: StatementPreviewResponse,
  accountsById: Record<number, AccountResponse>,
  categoriesById: Record<number, CategoryDto>,
  fallbackCurrency: string,
): HistoryItem {
  const currency = (
    item.currency ||
    preview.accountCurrency ||
    fallbackCurrency
  ).toUpperCase();
  const formatted = formatMoney(item.amount, currency);
  const parsedTs = new Date(item.dateTime).getTime();
  const timestamp = Number.isFinite(parsedTs) ? parsedTs : null;

  const importedAccount = accountsById[preview.accountId];
  const relatedAccount = item.relatedAccountId
    ? accountsById[item.relatedAccountId]
    : undefined;
  const catMeta = item.categoryId ? categoriesById[item.categoryId] : undefined;

  const isPairedTransfer = item.type === 'TRANSFER' && item.relatedAccountId !== null;
  const isIncoming =
    item.type === 'INCOME' ||
    (item.type === 'TRANSFER' && item.transferDirection === 'INCOMING');

  const originalSuffix =
    item.originalAmount !== null &&
    item.originalAmount !== undefined &&
    item.originalCurrency &&
    item.originalCurrency.toUpperCase() !== currency
      ? `исходно ${formatMoney(item.originalAmount, item.originalCurrency)}`
      : null;
  const effectiveNote = [item.note, originalSuffix].filter(Boolean).join(' · ') || undefined;

  if (isPairedTransfer) {
    const fromAcc = isIncoming ? relatedAccount : importedAccount;
    const toAcc = isIncoming ? importedAccount : relatedAccount;
    const sameCurrency =
      !fromAcc?.currency ||
      !toAcc?.currency ||
      fromAcc.currency.toUpperCase() === toAcc.currency.toUpperCase();

    return {
      id: `preview-${item.index}`,
      type: 'transfer',
      transferId: `preview-tr-${item.index}`,
      category: 'Перевод',
      merchant: item.merchant || '',
      amountLabel: `− ${formatted}`,
      amountValue: item.amount,
      currency,
      color: DEFAULT_ACCENT_COLOR,
      account: fromAcc?.name || preview.accountName || 'Счёт',
      accountId: fromAcc?.id ?? preview.accountId ?? null,
      accountIcon: fromAcc?.icon || 'wallet',
      accountColor: fromAcc?.color || null,
      relatedAccountId: toAcc?.id ?? null,
      transferFromAccountName: fromAcc?.name || preview.accountName || 'Счёт',
      transferToAccountName: toAcc?.name || item.relatedAccountName || 'Счёт',
      transferFromAccountIcon: fromAcc?.icon || 'wallet',
      transferToAccountIcon: toAcc?.icon || 'wallet',
      transferFromAccountColor: fromAcc?.color || null,
      transferToAccountColor: toAcc?.color || null,
      transferFromLabel:
        isIncoming && !sameCurrency ? `− ${fromAcc?.currency || ''}` : `− ${formatted}`,
      transferToLabel:
        !isIncoming && !sameCurrency ? `+ ${toAcc?.currency || ''}` : `+ ${formatted}`,
      dateTime: item.dateTime,
      timestamp,
      note: effectiveNote,
      place: item.city || undefined,
      recipient: item.merchant || undefined,
    };
  }

  const resolvedType: 'income' | 'expense' = isIncoming ? 'income' : 'expense';
  const fallbackCategoryTitle =
    item.type === 'TRANSFER'
      ? isIncoming
        ? 'Входящий перевод'
        : 'Исходящий перевод'
      : 'Без категории';

  const fallbackCategoryIcon =
    item.type === 'TRANSFER'
      ? isIncoming
        ? 'other-2'
        : 'other-1'
      : 'uncategorized';

  return {
    id: `preview-${item.index}`,
    type: resolvedType,
    category: item.categoryName || fallbackCategoryTitle,
    categoryId: item.categoryId,
    categoryIcon: catMeta?.icon || fallbackCategoryIcon,
    merchant: item.merchant || '',
    amountLabel: `${resolvedType === 'income' ? '+ ' : '− '}${formatted}`,
    amountValue: item.amount,
    currency,
    color: catMeta?.color || DEFAULT_ACCENT_COLOR,
    account: importedAccount?.name || preview.accountName || 'Счёт',
    accountId: preview.accountId ?? null,
    accountIcon: importedAccount?.icon || 'wallet',
    accountColor: importedAccount?.color || null,
    dateTime: item.dateTime,
    timestamp,
    note: effectiveNote,
    place: item.city || undefined,
    recipient: item.merchant || undefined,
  };
}

export function getAccountIconCircleBg(
  accountColor: string | null | undefined,
  isDark: boolean,
  fallbackBg: string,
): string {
  const trimmed = accountColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `${trimmed}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

