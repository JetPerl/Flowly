const mockAsyncStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockAsyncStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, val: string) => {
      mockAsyncStorage.set(key, val);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockAsyncStorage.delete(key);
    }),
  },
}));

jest.mock('@/core/offline/pendingMedia', () => ({
  deletePendingReceiptPhoto: jest.fn(async () => {}),
}));

import {
  clearOutboxForUser,
  coalesceEnqueue,
  hydrateOutboxForUser,
  persistOutboxNow,
  useOutboxStore,
  createEmptyIdMap,
} from '@/core/offline/outboxStore';
import { __resetTempIdGeneratorForTests, isTempId, nextTempId } from '@/core/offline/tempId';

describe('offlineOutbox & tempId', () => {
  beforeEach(() => {
    mockAsyncStorage.clear();
    __resetTempIdGeneratorForTests(0);
    useOutboxStore.getState().reset();
  });

  it('generates monotonic negative temp IDs and recognizes them', () => {
    const id1 = nextTempId();
    const id2 = nextTempId();
    expect(id1).toBe(-1);
    expect(id2).toBe(-2);
    expect(isTempId(id1)).toBe(true);
    expect(isTempId('-2')).toBe(true);
    expect(isTempId(0)).toBe(false);
    expect(isTempId(15)).toBe(false);
    expect(isTempId(null)).toBe(false);
  });

  it('coalesces create + update on a tempId into a single create', () => {
    const step1 = coalesceEnqueue([], {
      kind: 'account:create',
      tempId: -1,
      payload: { name: 'Cash', balance: 100, currency: 'BYN', type: 'CASH', color: '#000', icon: 'wallet' },
    });
    const step2 = coalesceEnqueue(step1.nextItems, {
      kind: 'account:update',
      targetId: -1,
      payload: { name: 'Cash Updated', balance: 250 },
    });

    expect(step2.nextItems).toHaveLength(1);
    expect(step2.nextItems[0].kind).toBe('account:create');
    expect(step2.nextItems[0].tempId).toBe(-1);
    expect(step2.nextItems[0].payload).toMatchObject({ name: 'Cash Updated', balance: 250, currency: 'BYN' });
  });

  it('cancels pending temp create and dependent operations when temp entity is deleted', () => {
    let items = coalesceEnqueue([], {
      kind: 'account:create',
      tempId: -1,
      payload: { name: 'Temp', balance: 0, currency: 'USD', type: 'CARD', color: '#111', icon: 'card' },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'operation:create',
      tempId: -2,
      payload: {
        type: 'EXPENSE',
        amount: 20,
        currency: 'USD',
        accountId: -1,
        dateTime: '2026-12-23T10:00:00Z',
      },
      localPhotoUri: 'file:///docs/pending-receipts/r1.jpg',
    }).nextItems;

    const afterDelete = coalesceEnqueue(items, {
      kind: 'account:delete',
      targetId: -1,
      payload: null,
    });

    expect(afterDelete.nextItems).toHaveLength(0);
    expect(afterDelete.removedPhotoUris).toContain('file:///docs/pending-receipts/r1.jpg');
  });

  it('merges consecutive updates and drops earlier updates before server delete', () => {
    let items = coalesceEnqueue([], {
      kind: 'operation:patch',
      targetId: 42,
      payload: { note: 'first', amount: 10 },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'operation:patch',
      targetId: 42,
      payload: { note: 'second' },
    }).nextItems;

    expect(items).toHaveLength(1);
    expect(items[0].payload).toMatchObject({ note: 'second', amount: 10 });

    items = coalesceEnqueue(items, {
      kind: 'operation:delete',
      targetId: 42,
      payload: null,
    }).nextItems;

    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('operation:delete');
  });

  it('replaces earlier pending user:updateBaseCurrency items', () => {
    let items = coalesceEnqueue([], {
      kind: 'user:updateBaseCurrency',
      payload: { baseCurrency: 'USD' },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'user:updateBaseCurrency',
      payload: { baseCurrency: 'EUR' },
    }).nextItems;

    expect(items).toHaveLength(1);
    expect(items[0].payload).toEqual({ baseCurrency: 'EUR' });
  });

  it('isolates persisted outbox data per user key and clears on logout', async () => {
    await persistOutboxNow(
      'user-a',
      [
        {
          id: 'uuid-a',
          kind: 'tag:create',
          tempId: -1,
          payload: { name: 'Trip' },
          createdAt: 1,
          attempts: 0,
          status: 'pending',
        },
      ],
      createEmptyIdMap(),
    );

    const hydratedB = await hydrateOutboxForUser('user-b');
    expect(hydratedB).toHaveLength(0);

    const hydratedA = await hydrateOutboxForUser('user-a');
    expect(hydratedA).toHaveLength(1);
    expect(hydratedA[0].id).toBe('uuid-a');

    await clearOutboxForUser('user-a');
    const afterClear = await hydrateOutboxForUser('user-a');
    expect(afterClear).toHaveLength(0);
  });

  it('coalesces consecutive category:reorder payloads and strips deleted temp category IDs', () => {
    let items = coalesceEnqueue([], {
      kind: 'category:create',
      tempId: -5,
      payload: { name: 'TempCat', type: 'EXPENSE' },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'category:reorder',
      payload: {
        items: [
          { id: 1, sortOrder: 2 },
          { id: -5, sortOrder: 1 },
        ],
      },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'category:reorder',
      payload: {
        items: [
          { id: 1, sortOrder: 1 },
          { id: 2, sortOrder: 2 },
        ],
      },
    }).nextItems;

    const reorderItems = items.filter(it => it.kind === 'category:reorder');
    expect(reorderItems).toHaveLength(1);
    expect(reorderItems[0].payload).toEqual({
      items: [
        { id: 1, sortOrder: 1 },
        { id: -5, sortOrder: 1 },
        { id: 2, sortOrder: 2 },
      ],
    });

    const afterDeleteTemp = coalesceEnqueue(items, {
      kind: 'category:delete',
      targetId: -5,
      payload: null,
    });
    expect(afterDeleteTemp.nextItems).toHaveLength(1);
    expect(afterDeleteTemp.nextItems[0].kind).toBe('category:reorder');
    expect(afterDeleteTemp.nextItems[0].payload).toEqual({
      items: [
        { id: 1, sortOrder: 1 },
        { id: 2, sortOrder: 2 },
      ],
    });
  });

  it('coalesces consecutive account:reorder payloads and strips deleted account IDs', () => {
    let items = coalesceEnqueue([], {
      kind: 'account:create',
      tempId: -7,
      payload: {
        name: 'TempAcc',
        balance: 0,
        currency: 'BYN',
        type: 'CARD',
        color: '#000000',
        icon: 'card',
      },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'account:reorder',
      payload: {
        items: [
          { id: 1, sortOrder: 2 },
          { id: -7, sortOrder: 1 },
        ],
      },
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'account:reorder',
      payload: {
        items: [
          { id: 1, sortOrder: 1 },
          { id: 2, sortOrder: 2 },
        ],
      },
    }).nextItems;

    const reorderItems = items.filter(it => it.kind === 'account:reorder');
    expect(reorderItems).toHaveLength(1);
    expect(reorderItems[0].payload).toEqual({
      items: [
        { id: 1, sortOrder: 1 },
        { id: -7, sortOrder: 1 },
        { id: 2, sortOrder: 2 },
      ],
    });

    const afterDeleteTemp = coalesceEnqueue(items, {
      kind: 'account:delete',
      targetId: -7,
      payload: null,
    });
    expect(afterDeleteTemp.nextItems).toHaveLength(1);
    expect(afterDeleteTemp.nextItems[0].kind).toBe('account:reorder');
    expect(afterDeleteTemp.nextItems[0].payload).toEqual({
      items: [
        { id: 1, sortOrder: 1 },
        { id: 2, sortOrder: 2 },
      ],
    });

    const afterDeleteServer = coalesceEnqueue(afterDeleteTemp.nextItems, {
      kind: 'account:delete',
      targetId: 2,
      payload: null,
    });
    const remainingReorder = afterDeleteServer.nextItems.find(it => it.kind === 'account:reorder');
    expect(remainingReorder?.payload).toEqual({
      items: [{ id: 1, sortOrder: 1 }],
    });
  });

  it('coalesces consecutive user:uploadAvatar and user:deleteAvatar mutations', () => {
    let items = coalesceEnqueue([], {
      kind: 'user:uploadAvatar',
      payload: null,
      localPhotoUri: 'file:///docs/media-cache/a1.jpg',
    }).nextItems;
    items = coalesceEnqueue(items, {
      kind: 'user:uploadAvatar',
      payload: null,
      localPhotoUri: 'file:///docs/media-cache/a2.jpg',
    }).nextItems;
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('user:uploadAvatar');
    expect(items[0].localPhotoUri).toBe('file:///docs/media-cache/a2.jpg');

    items = coalesceEnqueue(items, {
      kind: 'user:deleteAvatar',
      payload: null,
    }).nextItems;
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('user:deleteAvatar');
  });
});

