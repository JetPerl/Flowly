jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

import { QueryClient } from '@tanstack/react-query';
import {
  optimisticCreateAccount,
  optimisticCreateCategory,
  optimisticCreateOperation,
  optimisticCreateTag,
  optimisticDeleteAccount,
  optimisticDeleteCategory,
  optimisticDeleteOperation,
  optimisticDeleteTag,
  optimisticPatchOperation,
  optimisticReorderAccounts,
  optimisticReorderCategories,
  optimisticUpdateAccount,
  optimisticUpdateCategory,
  optimisticUpdateTag,
} from '@/core/offline/optimisticCache';
import { __resetTempIdGeneratorForTests } from '@/core/offline/tempId';
import { queryKeys } from '@/core/query/queryKeys';
import type { AccountResponse } from '@/types/account';
import type { CategoryDto } from '@/types/category';
import type { OperationPageResponse } from '@/types/operation';
import type { TagDto } from '@/types/tag';

describe('offlineOptimisticCache', () => {
  let qc: QueryClient;

  beforeEach(() => {
    __resetTempIdGeneratorForTests(-100);
    qc = new QueryClient();
    qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, [
      { id: 1, name: 'Card', currency: 'BYN', balance: 1000, type: 'CARD', color: '#000', icon: 'card' },
      { id: 2, name: 'Savings', currency: 'USD', balance: 200, type: 'SAVINGS', color: '#111', icon: 'pig' },
    ]);
    qc.setQueryData<OperationPageResponse>(queryKeys.operations.list({ limit: 200 }), {
      items: [],
      pageInfo: { displayed: 0, hasNext: false, nextCursor: null },
    });
  });

  it('adjusts account balances on EXPENSE, INCOME, TRANSFER create, patch, and delete', () => {
    optimisticCreateOperation(
      qc,
      {
        type: 'EXPENSE',
        amount: 150,
        currency: 'BYN',
        accountId: 1,
        dateTime: '2026-12-23T12:00:00Z',
      },
      -1,
    );
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === 1)?.balance).toBe(850);

    optimisticPatchOperation(qc, -1, { amount: 200 });
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === 1)?.balance).toBe(800);

    optimisticCreateOperation(
      qc,
      {
        type: 'TRANSFER',
        amount: 300,
        currency: 'BYN',
        accountId: 1,
        relatedAccountId: 2,
        targetAmount: 90,
        dateTime: '2026-12-23T13:00:00Z',
      },
      -2,
    );
    const afterTransfer = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all);
    expect(afterTransfer?.find(a => a.id === 1)?.balance).toBe(500);
    expect(afterTransfer?.find(a => a.id === 2)?.balance).toBe(290);

    const opsPage = qc.getQueryData<OperationPageResponse>(queryKeys.operations.list({ limit: 200 }));
    expect(opsPage?.items.filter(op => op.transferId === -2)).toHaveLength(2);

    optimisticDeleteOperation(qc, -2);
    const afterDelete = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all);
    expect(afterDelete?.find(a => a.id === 1)?.balance).toBe(800);
    expect(afterDelete?.find(a => a.id === 2)?.balance).toBe(200);
  });

  it('handles flat and nested tree category caches cleanly', () => {
    const rootCat: CategoryDto = {
      id: 10,
      name: 'Еда',
      type: 'EXPENSE',
      parentId: null,
      icon: 'food',
      color: '#F00',
      children: [],
    };
    qc.setQueryData<CategoryDto[]>(queryKeys.categories.byType('EXPENSE'), [rootCat]);
    qc.setQueryData<CategoryDto[]>(
      queryKeys.categories.list({ type: 'EXPENSE', includeHidden: false, asTree: true }),
      [rootCat],
    );

    optimisticCreateCategory(qc, { name: 'Кофе', type: 'EXPENSE', parentId: 10 }, -11);

    const flat = qc.getQueryData<CategoryDto[]>(queryKeys.categories.byType('EXPENSE'));
    expect(flat?.some(c => c.id === -11 && c.name === 'Кофе')).toBe(true);

    const tree = qc.getQueryData<CategoryDto[]>(
      queryKeys.categories.list({ type: 'EXPENSE', includeHidden: false, asTree: true }),
    );
    expect(tree?.[0].children?.[0].id).toBe(-11);

    optimisticUpdateCategory(qc, -11, { name: 'Эспрессо' });
    const treeAfterUpdate = qc.getQueryData<CategoryDto[]>(
      queryKeys.categories.list({ type: 'EXPENSE', includeHidden: false, asTree: true }),
    );
    expect(treeAfterUpdate?.[0].children?.[0].name).toBe('Эспрессо');

    optimisticDeleteCategory(qc, -11);
    const treeAfterDelete = qc.getQueryData<CategoryDto[]>(
      queryKeys.categories.list({ type: 'EXPENSE', includeHidden: false, asTree: true }),
    );
    expect(treeAfterDelete?.[0].children).toHaveLength(0);
  });

  it('handles account and tag optimistic CRUD', () => {
    optimisticCreateAccount(
      qc,
      { name: 'Cash', balance: 50, currency: 'EUR', type: 'CASH', color: '#0F0', icon: 'cash' },
      -21,
    );
    optimisticUpdateAccount(qc, -21, { balance: 75 });
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === -21)?.balance).toBe(75);
    optimisticDeleteAccount(qc, -21);
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.some(a => a.id === -21)).toBe(false);

    qc.setQueryData<TagDto[]>(queryKeys.tags.list(false), []);
    optimisticCreateTag(qc, { name: 'Отпуск', color: '#00F' }, -31);
    optimisticUpdateTag(qc, -31, { name: 'Поездка' });
    expect(qc.getQueryData<TagDto[]>(queryKeys.tags.list(false))?.[0].name).toBe('Поездка');
    optimisticDeleteTag(qc, -31);
    expect(qc.getQueryData<TagDto[]>(queryKeys.tags.list(false))).toHaveLength(0);
  });

  it('reorders cached category trees and flat lists without flipping isCustomized on system categories', () => {
    const food: CategoryDto = {
      id: 1,
      name: 'Еда',
      type: 'EXPENSE',
      parentId: null,
      icon: 'food',
      color: '#F00',
      sortOrder: 1,
      isSystem: true,
      isCustomized: false,
      isHidden: false,
      children: [],
    };
    const transport: CategoryDto = {
      id: 2,
      name: 'Транспорт',
      type: 'EXPENSE',
      parentId: null,
      icon: 'car',
      color: '#0F0',
      sortOrder: 2,
      isSystem: true,
      isCustomized: false,
      isHidden: false,
      children: [],
    };
    const hiddenCat: CategoryDto = {
      id: 3,
      name: 'Скрытая',
      type: 'EXPENSE',
      parentId: null,
      icon: 'other-1',
      color: '#999',
      sortOrder: 3,
      isSystem: true,
      isCustomized: false,
      isHidden: true,
      children: [],
    };

    const visibleKey = queryKeys.categories.list({
      type: 'EXPENSE',
      includeHidden: false,
      asTree: true,
    });
    const hiddenKey = queryKeys.categories.list({
      type: 'EXPENSE',
      includeHidden: true,
      asTree: true,
    });
    qc.setQueryData<CategoryDto[]>(visibleKey, [food, transport]);
    qc.setQueryData<CategoryDto[]>(hiddenKey, [food, transport, hiddenCat]);
    qc.setQueryData<CategoryDto[]>(queryKeys.categories.byType('EXPENSE'), [food, transport]);

    optimisticReorderCategories(qc, [
      { id: 3, sortOrder: 1 },
      { id: 2, sortOrder: 2 },
      { id: 1, sortOrder: 3 },
    ]);

    const visible = qc.getQueryData<CategoryDto[]>(visibleKey)!;
    expect(visible.map(c => c.id)).toEqual([2, 1]);
    expect(visible.every(c => c.isCustomized === false)).toBe(true);

    const withHidden = qc.getQueryData<CategoryDto[]>(hiddenKey)!;
    expect(withHidden.map(c => c.id)).toEqual([3, 2, 1]);
    expect(withHidden.every(c => c.isCustomized === false)).toBe(true);

    const flat = qc.getQueryData<CategoryDto[]>(queryKeys.categories.byType('EXPENSE'))!;
    expect(flat.map(c => c.id)).toEqual([2, 1]);

    // Single sortOrder-only update must also keep isCustomized=false and re-sort
    optimisticUpdateCategory(qc, 1, { sortOrder: 0 });
    const resorted = qc.getQueryData<CategoryDto[]>(visibleKey)!;
    expect(resorted.map(c => c.id)).toEqual([1, 2]);
    expect(resorted[0].isCustomized).toBe(false);
  });

  it('optimistically reorders accounts in list and detail caches', () => {
    const a1: AccountResponse = {
      id: 1,
      name: 'Card',
      currency: 'BYN',
      balance: 1000,
      type: 'CARD',
      color: '#000',
      icon: 'card',
      sortOrder: 1,
    };
    const a2: AccountResponse = {
      id: 2,
      name: 'Savings',
      currency: 'USD',
      balance: 200,
      type: 'SAVINGS',
      color: '#111',
      icon: 'pig',
      sortOrder: 2,
    };
    qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, [a1, a2]);
    qc.setQueryData<AccountResponse>(queryKeys.accounts.detail(1), a1);
    qc.setQueryData<AccountResponse>(queryKeys.accounts.detail(2), a2);

    optimisticReorderAccounts(qc, [
      { id: 2, sortOrder: 1 },
      { id: 1, sortOrder: 2 },
    ]);

    const list = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)!;
    expect(list.map(a => a.id)).toEqual([2, 1]);
    expect(list.map(a => a.sortOrder)).toEqual([1, 2]);
    expect(qc.getQueryData<AccountResponse>(queryKeys.accounts.detail(1))?.sortOrder).toBe(2);
    expect(qc.getQueryData<AccountResponse>(queryKeys.accounts.detail(2))?.sortOrder).toBe(1);
  });

  it('converts cross-currency operation amounts into account currency on create, patch, and delete', () => {
    qc.setQueryData<Record<string, number>>(queryKeys.rates.all, {
      BYN: 1,
      USD: 3.2,
    });

    // 10 USD expense on BYN account (balance 1000) -> -32 BYN -> 968 BYN
    optimisticCreateOperation(
      qc,
      {
        type: 'EXPENSE',
        amount: 10,
        currency: 'USD',
        accountId: 1,
        dateTime: '2026-12-23T12:00:00Z',
      },
      -20,
    );
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === 1)?.balance).toBe(968);

    // Patch to 20 USD -> -64 BYN total -> 936 BYN
    optimisticPatchOperation(qc, -20, { amount: 20 });
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === 1)?.balance).toBe(936);

    // Delete -> restores to 1000 BYN
    optimisticDeleteOperation(qc, -20);
    expect(qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all)?.find(a => a.id === 1)?.balance).toBe(1000);

    // Transfer 320 BYN -> USD account without explicit targetAmount -> +100 USD
    optimisticCreateOperation(
      qc,
      {
        type: 'TRANSFER',
        amount: 320,
        currency: 'BYN',
        accountId: 1,
        relatedAccountId: 2,
        dateTime: '2026-12-23T14:00:00Z',
      },
      -21,
    );
    const afterTransfer = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all);
    expect(afterTransfer?.find(a => a.id === 1)?.balance).toBe(680);
    expect(afterTransfer?.find(a => a.id === 2)?.balance).toBe(300);
  });
});

