import type { AccountResponse, AccountType } from '@/types/account';
import { getCurrencySymbol } from '@/utils/currency';
import { itemMatchesQuery, type HistoryItem } from '@/utils/operationHelpers';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  REGULAR: 'Счёт',
  CARD: 'Карта',
  CASH: 'Наличные',
  SAVINGS: 'Накопительный',
  CRYPTO: 'Криптовалюта',
  INVESTMENT: 'Инвестиции',
};

export function getAccountTypeLabel(type?: AccountType | null): string {
  if (!type) return ACCOUNT_TYPE_LABELS.REGULAR;
  return ACCOUNT_TYPE_LABELS[type] ?? ACCOUNT_TYPE_LABELS.REGULAR;
}

export function accountMatchesQuery(
  account: AccountResponse,
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  const haystack = [
    account.name,
    account.currency,
    getCurrencySymbol(account.currency),
    getAccountTypeLabel(account.type),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return haystack.includes(normalized);
}

export interface MainSearchResults {
  hasQuery: boolean;
  accounts: AccountResponse[];
  operations: HistoryItem[];
  totalAccounts: number;
  totalOperations: number;
}

export function filterMainSearchResults(params: {
  query: string;
  accounts: readonly AccountResponse[];
  operations: readonly HistoryItem[];
  maxAccounts?: number;
  maxOperations?: number;
}): MainSearchResults {
  const {
    query,
    accounts,
    operations,
    maxAccounts = 20,
    maxOperations = 30,
  } = params;

  const hasQuery = query.trim().length > 0;
  const matchedAccounts = hasQuery
    ? accounts.filter(account => accountMatchesQuery(account, query))
    : [...accounts];
  const matchedOperations = hasQuery
    ? operations.filter(item => itemMatchesQuery(item, query))
    : [...operations];

  return {
    hasQuery,
    accounts: matchedAccounts.slice(0, maxAccounts),
    operations: matchedOperations.slice(0, maxOperations),
    totalAccounts: matchedAccounts.length,
    totalOperations: matchedOperations.length,
  };
}

