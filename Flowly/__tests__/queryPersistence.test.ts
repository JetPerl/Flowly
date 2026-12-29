const mockAsyncStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockAsyncStorage.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockAsyncStorage.set(k, v);
    }),
    removeItem: jest.fn(async (k: string) => {
      mockAsyncStorage.delete(k);
    }),
  },
}));

import { QueryClient, type InfiniteData } from '@tanstack/react-query';
import {
  clearPersistedQueryCache,
  hydrateQueryCacheForUser,
  persistQueryCacheNow,
} from '@/core/offline/queryPersistence';
import { queryKeys } from '@/core/query/queryKeys';
import type { AccountResponse } from '@/types/account';
import type { OperationPageResponse } from '@/types/operation';

function makeOp(id: number) {
  return {
    id,
    type: 'EXPENSE' as const,
    amount: 1,
    currency: 'BYN',
    category: 'Food',
    categoryIcon: null,
    categoryColor: null,
    categoryId: 1,
    account: 'Main',
    accountId: 1,
    accountIcon: null,
    accountColor: null,
    relatedAccountId: null,
    transferId: null,
    note: null,
    recipient: null,
    place: null,
    tags: [],
    merchant: null,
    photoUrl: null,
    isPinned: false,
    dateTime: '2026-12-23T10:00:00Z',
  };
}

describe('queryPersistence', () => {
  beforeEach(() => {
    mockAsyncStorage.clear();
  });

  it('persists and hydrates user-scoped cache preserving >500 operations without truncation', async () => {
    const qc1 = new QueryClient();
    const accounts: AccountResponse[] = [
      { id: 1, name: 'Main', currency: 'BYN', balance: 1234.5, type: 'CARD', color: '#000', icon: 'card' },
    ];
    qc1.setQueryData(queryKeys.accounts.all, accounts);

    const ops650 = Array.from({ length: 650 }, (_, idx) => makeOp(idx + 1));
    qc1.setQueryData<OperationPageResponse>(queryKeys.operations.list({ limit: 700 }), {
      items: ops650,
      pageInfo: { displayed: 650, hasNext: false, nextCursor: null },
    });

    await persistQueryCacheNow(qc1, 'kc-user-1');

    // Different user must not hydrate kc-user-1 data
    const qcOther = new QueryClient();
    const otherRes = await hydrateQueryCacheForUser(qcOther, 'kc-user-2');
    expect(otherRes.hydrated).toBe(false);
    expect(qcOther.getQueryData(queryKeys.accounts.all)).toBeUndefined();

    // Same user restores accounts and all 650 operations
    const qc2 = new QueryClient();
    const res = await hydrateQueryCacheForUser(qc2, 'kc-user-1');
    expect(res.hydrated).toBe(true);
    expect(qc2.getQueryData(queryKeys.accounts.all)).toEqual(accounts);

    const restoredOps = qc2.getQueryData<OperationPageResponse>(queryKeys.operations.list({ limit: 700 }));
    expect(restoredOps?.items).toHaveLength(650);
    expect(restoredOps?.pageInfo.hasNext).toBe(false);

    // Clearing removes persisted data
    await clearPersistedQueryCache('kc-user-1');
    const qc3 = new QueryClient();
    expect((await hydrateQueryCacheForUser(qc3, 'kc-user-1')).hydrated).toBe(false);
  });

  it('caps operations list at 5000 items and infinite operations at 50 pages', async () => {
    const qc1 = new QueryClient();
    const ops5100 = Array.from({ length: 5100 }, (_, idx) => makeOp(idx + 1));
    qc1.setQueryData<OperationPageResponse>(queryKeys.operations.list({ limit: 6000 }), {
      items: ops5100,
      pageInfo: { displayed: 5100, hasNext: false, nextCursor: null },
    });

    const pages55: OperationPageResponse[] = Array.from({ length: 55 }, (_, idx) => ({
      items: [makeOp(idx + 1)],
      pageInfo: { displayed: 1, hasNext: idx < 54, nextCursor: `c-${idx + 1}` },
    }));
    const params55: (string | null)[] = Array.from({ length: 55 }, (_, idx) =>
      idx === 0 ? null : `c-${idx}`,
    );
    qc1.setQueryData<InfiniteData<OperationPageResponse, string | null>>(
      queryKeys.operations.infinite({ limit: 100 }),
      {
        pages: pages55,
        pageParams: params55,
      },
    );

    await persistQueryCacheNow(qc1, 'kc-user-cap');

    const qc2 = new QueryClient();
    await hydrateQueryCacheForUser(qc2, 'kc-user-cap');

    const restoredList = qc2.getQueryData<OperationPageResponse>(
      queryKeys.operations.list({ limit: 6000 }),
    );
    expect(restoredList?.items).toHaveLength(5000);
    expect(restoredList?.pageInfo.hasNext).toBe(true);

    const restoredInf = qc2.getQueryData<InfiniteData<OperationPageResponse, string | null>>(
      queryKeys.operations.infinite({ limit: 100 }),
    );
    expect(restoredInf?.pages).toHaveLength(50);
    expect(restoredInf?.pageParams).toHaveLength(50);
  });

  it('persists cached data even when query status became error after a failed offline refetch', async () => {
    const qc1 = new QueryClient();
    const accounts: AccountResponse[] = [
      { id: 1, name: 'Main', currency: 'BYN', balance: 500, type: 'CARD', color: '#000', icon: 'card' },
    ];
    qc1.setQueryData(queryKeys.accounts.all, accounts);

    const query = qc1.getQueryCache().find({ queryKey: queryKeys.accounts.all });
    expect(query).toBeDefined();
    query?.setState({
      status: 'error',
      error: new Error('Network request failed'),
      fetchStatus: 'idle',
    });

    await persistQueryCacheNow(qc1, 'kc-user-offline');

    const qc2 = new QueryClient();
    const res = await hydrateQueryCacheForUser(qc2, 'kc-user-offline');
    expect(res.hydrated).toBe(true);
    expect(qc2.getQueryData(queryKeys.accounts.all)).toEqual(accounts);

    const restoredQuery = qc2.getQueryCache().find({ queryKey: queryKeys.accounts.all });
    expect(restoredQuery?.state.status).toBe('success');
    expect(restoredQuery?.state.error).toBeNull();
    expect(restoredQuery?.state.fetchStatus).toBe('idle');
  });

  it('does not overwrite an existing persisted cache when persisting an empty QueryClient', async () => {
    const qc1 = new QueryClient();
    const accounts: AccountResponse[] = [
      { id: 2, name: 'Savings', currency: 'USD', balance: 1000, type: 'CARD', color: '#111', icon: 'card' },
    ];
    qc1.setQueryData(queryKeys.accounts.all, accounts);
    await persistQueryCacheNow(qc1, 'kc-user-keep');

    const emptyQc = new QueryClient();
    await persistQueryCacheNow(emptyQc, 'kc-user-keep');

    const qc2 = new QueryClient();
    const res = await hydrateQueryCacheForUser(qc2, 'kc-user-keep');
    expect(res.hydrated).toBe(true);
    expect(qc2.getQueryData(queryKeys.accounts.all)).toEqual(accounts);
  });

  it('persists and hydrates currencies catalog, favorites, and converter currencies', async () => {
    const qc1 = new QueryClient();
    const catalog = [
      {
        code: 'USD',
        name: 'Доллар США',
        symbol: '$',
        decimalDigits: 2,
        countryCode: 'US',
        flagEmoji: '🇺🇸',
        sortOrder: 3,
        rateToByn: 3.25,
        hasRate: true,
      },
    ];
    qc1.setQueryData(queryKeys.currencies.catalog(), catalog);
    qc1.setQueryData(queryKeys.currencies.favorites(), ['EUR', 'USD']);
    qc1.setQueryData(queryKeys.converter.currencies(), ['BYN', 'USD', 'EUR']);

    await persistQueryCacheNow(qc1, 'kc-user-currencies');

    const qc2 = new QueryClient();
    const res = await hydrateQueryCacheForUser(qc2, 'kc-user-currencies');
    expect(res.hydrated).toBe(true);
    expect(qc2.getQueryData(queryKeys.currencies.catalog())).toEqual(catalog);
    expect(qc2.getQueryData(queryKeys.currencies.favorites())).toEqual(['EUR', 'USD']);
    expect(qc2.getQueryData(queryKeys.converter.currencies())).toEqual(['BYN', 'USD', 'EUR']);
  });
});

