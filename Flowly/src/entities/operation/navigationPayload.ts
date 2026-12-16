import type { AccountResponse } from '@/types/account';
import { getOperationTitle, type HistoryItem } from '@/utils/operationHelpers';

export function buildOperationModalPayload(
  item: HistoryItem,
  accountsById: Record<number, AccountResponse>,
): Record<string, unknown> {
  const accountMeta = item.accountId ? accountsById[item.accountId] : undefined;
  const targetMeta = item.relatedAccountId ? accountsById[item.relatedAccountId] : undefined;

  const parsedDate =
    typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
      ? new Date(item.timestamp)
      : item.dateTime
        ? new Date(item.dateTime)
        : null;

  const parsedAmountFromLabel = Number(item.amountLabel?.replace(/[^\d.-]/g, ''));
  const normalizedAmount =
    item.amountValue ?? (Number.isFinite(parsedAmountFromLabel) ? parsedAmountFromLabel : 0);

  return {
    id: item.id,
    type: item.type,
    amount: normalizedAmount,
    amountLabel: item.amountLabel,
    currency: item.currency,
    recipient: item.recipient || item.merchant || '',
    place: item.place || '',
    note: item.note || '',
    tags: item.tags || [],
    transferOperationIds: item.transferOperationIds,
    transferId: item.transferId,
    date_time:
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : undefined,
    category: item.categoryId
      ? {
          id: item.categoryId,
          name: getOperationTitle(item),
          icon: item.categoryIcon || null,
          color: item.categoryColor ?? null,
        }
      : null,
    account: accountMeta
      ? {
          id: accountMeta.id,
          name: accountMeta.name || item.account || 'Счёт',
          currency: accountMeta.currency || item.currency,
          icon: accountMeta.icon || item.accountIcon || null,
          color: accountMeta.color || item.accountColor || null,
        }
      : null,
    targetAccount:
      item.type === 'transfer'
        ? {
            id: targetMeta?.id ?? item.relatedAccountId ?? null,
            name: targetMeta?.name || item.transferToAccountName || 'Счёт',
            currency: targetMeta?.currency || item.currency,
            icon: targetMeta?.icon || item.transferToAccountIcon || 'wallet',
            color:
              targetMeta?.color || item.transferToAccountColor || item.accountColor || null,
          }
        : null,
    photo_url: item.photoUrl || null,
    is_pinned: item.isPinned ?? false,
  };
}

export function encodeOperationModalParam(
  item: HistoryItem,
  accountsById: Record<number, AccountResponse>,
): string {
  return encodeURIComponent(JSON.stringify(buildOperationModalPayload(item, accountsById)));
}

