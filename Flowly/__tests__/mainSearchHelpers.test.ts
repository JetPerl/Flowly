import {
  accountMatchesQuery,
  filterMainSearchResults,
  getAccountTypeLabel,
} from '@/screens/main/domain/mainSearchHelpers';
import type { AccountResponse } from '@/types/account';
import type { HistoryItem } from '@/utils/operationHelpers';

const ACCOUNTS: AccountResponse[] = [
  {
    id: 1,
    name: 'Основная карта',
    currency: 'BYN',
    balance: 1250.5,
    type: 'CARD',
    color: '#2BAF8C',
    icon: 'credit-card',
  },
  {
    id: 2,
    name: 'Накопления USD',
    currency: 'USD',
    balance: 3000,
    type: 'SAVINGS',
    color: '#2563EB',
    icon: 'piggy-bank',
  },
  {
    id: 3,
    name: 'Кошелёк наличные',
    currency: 'EUR',
    balance: 420,
    type: 'CASH',
    color: '#D97706',
    icon: 'wallet',
  },
];

const OPERATIONS: HistoryItem[] = [
  {
    id: 'op-1',
    category: 'Кофе',
    merchant: 'Surf Coffee',
    amountLabel: '− 12,00 Br',
    amountValue: 12,
    currency: 'BYN',
    color: '#2BAF8C',
    account: 'Основная карта',
    accountId: 1,
    dateTime: '2026-12-26T10:00:00Z',
    type: 'expense',
    note: 'Утренний латте',
  },
  {
    id: 'op-2',
    category: 'Зарплата',
    merchant: 'ACME Corp',
    amountLabel: '+ 5 000,00 Br',
    amountValue: 5000,
    currency: 'BYN',
    color: '#2BAF8C',
    account: 'Основная карта',
    accountId: 1,
    dateTime: '2026-12-25T09:00:00Z',
    type: 'income',
  },
  {
    id: 'op-3',
    category: 'Продукты',
    merchant: 'Евроопт',
    amountLabel: '− 85,50 $',
    amountValue: 85.5,
    currency: 'USD',
    color: '#2BAF8C',
    account: 'Накопления USD',
    accountId: 2,
    dateTime: '2026-12-24T18:30:00Z',
    type: 'expense',
  },
];

describe('mainSearchHelpers', () => {
  describe('getAccountTypeLabel', () => {
    it('maps known account types and defaults to Счёт', () => {
      expect(getAccountTypeLabel('CARD')).toBe('Карта');
      expect(getAccountTypeLabel('SAVINGS')).toBe('Накопительный');
      expect(getAccountTypeLabel('CASH')).toBe('Наличные');
      expect(getAccountTypeLabel(null)).toBe('Счёт');
    });
  });

  describe('accountMatchesQuery', () => {
    it('returns true for empty or whitespace query', () => {
      expect(accountMatchesQuery(ACCOUNTS[0], '')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[0], '   ')).toBe(true);
    });

    it('matches by name, currency code, currency symbol, and localized type', () => {
      expect(accountMatchesQuery(ACCOUNTS[0], 'основная')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[1], 'usd')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[2], '€')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[2], 'наличные')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[0], 'карта')).toBe(true);
      expect(accountMatchesQuery(ACCOUNTS[0], 'крипта')).toBe(false);
    });
  });

  describe('filterMainSearchResults', () => {
    it('returns unfiltered items respecting limits when query is empty', () => {
      const results = filterMainSearchResults({
        query: '',
        accounts: ACCOUNTS,
        operations: OPERATIONS,
        maxAccounts: 2,
        maxOperations: 1,
      });

      expect(results.hasQuery).toBe(false);
      expect(results.accounts).toHaveLength(2);
      expect(results.totalAccounts).toBe(3);
      expect(results.operations).toHaveLength(1);
      expect(results.totalOperations).toBe(3);
    });

    it('filters both accounts and operations when query matches across sections', () => {
      const results = filterMainSearchResults({
        query: 'USD',
        accounts: ACCOUNTS,
        operations: OPERATIONS,
      });

      expect(results.hasQuery).toBe(true);
      expect(results.accounts.map(a => a.id)).toEqual([2]);
      expect(results.operations.map(o => o.id)).toEqual(['op-3']);
    });

    it('returns empty arrays when nothing matches', () => {
      const results = filterMainSearchResults({
        query: 'несуществующий запрос',
        accounts: ACCOUNTS,
        operations: OPERATIONS,
      });

      expect(results.hasQuery).toBe(true);
      expect(results.accounts).toEqual([]);
      expect(results.operations).toEqual([]);
      expect(results.totalAccounts).toBe(0);
      expect(results.totalOperations).toBe(0);
    });
  });
});

