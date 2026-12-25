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

const mockCreateAccount = jest.fn();
const mockDeleteAccount = jest.fn();
const mockCreateCategory = jest.fn();
const mockReorderCategories = jest.fn();
const mockCreateTag = jest.fn();
const mockCreateOperation = jest.fn();
const mockDeleteOperation = jest.fn();
const mockUploadImageFile = jest.fn();
const mockDeleteReceipt = jest.fn();
const mockUploadUserAvatar = jest.fn();
const mockDeleteUserAvatar = jest.fn();
const mockSaveLocalMediaCopy = jest.fn(async (uri: string, _prefix?: string) => uri);
const mockRegisterCachedMediaMapping = jest.fn(
  async (_remote: string, _local: string) => {},
);

jest.mock('@/entities/account/api', () => ({
  createAccount: (...args: unknown[]) => mockCreateAccount(...args),
  updateAccount: jest.fn(),
  deleteAccount: (...args: unknown[]) => mockDeleteAccount(...args),
}));
jest.mock('@/entities/category/api', () => ({
  createCategory: (...args: unknown[]) => mockCreateCategory(...args),
  reorderCategories: (...args: unknown[]) => mockReorderCategories(...args),
  updateCategory: jest.fn(),
  resetCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('@/entities/tag/api', () => ({
  createTag: (...args: unknown[]) => mockCreateTag(...args),
  updateTag: jest.fn(),
  resetTag: jest.fn(),
  deleteTag: jest.fn(),
}));
jest.mock('@/entities/operation/api', () => ({
  createOperation: (...args: unknown[]) => mockCreateOperation(...args),
  patchOperation: jest.fn(),
  deleteOperation: (...args: unknown[]) => mockDeleteOperation(...args),
}));
jest.mock('@/entities/user/api', () => ({
  updateCurrentUser: jest.fn(),
  uploadUserAvatar: (...args: unknown[]) => mockUploadUserAvatar(...args),
  deleteUserAvatar: (...args: unknown[]) => mockDeleteUserAvatar(...args),
}));
jest.mock('@/services/http', () => {
  const actual = jest.requireActual('@/services/http/ApiError');
  return {
    ...actual,
    uploadImageFile: (...args: unknown[]) => mockUploadImageFile(...args),
  };
});
jest.mock('@/core/offline/pendingMedia', () => ({
  deletePendingReceiptPhoto: (...args: unknown[]) => mockDeleteReceipt(...args),
}));
jest.mock('@/core/offline/mediaCache', () => ({
  saveLocalMediaCopy: (uri: string, prefix?: string) => mockSaveLocalMediaCopy(uri, prefix),
  registerCachedMediaMapping: (remote: string, local: string) =>
    mockRegisterCachedMediaMapping(remote, local),
}));

import { QueryClient } from '@tanstack/react-query';
import { useNetworkStore } from '@/core/offline/networkMonitor';
import { createEmptyIdMap, useOutboxStore } from '@/core/offline/outboxStore';
import { runOutboxSync } from '@/core/offline/syncEngine';
import { ApiError } from '@/services/http/ApiError';

describe('offlineSyncEngine', () => {
  let qc: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    qc = new QueryClient();
    useNetworkStore.getState().setOnline(true);
    useOutboxStore.getState().setHydratedState('user-1', [], createEmptyIdMap());
  });

  it('syncs cross-entity FIFO chain with Idempotency-Key, tempId remapping, and receipt photo upload', async () => {
    useOutboxStore.getState().enqueue({
      id: 'idem-acc',
      kind: 'account:create',
      tempId: -1,
      payload: { name: 'New Card', balance: 100, currency: 'BYN', type: 'CARD', color: '#000', icon: 'card' },
    });
    useOutboxStore.getState().enqueue({
      id: 'idem-cat',
      kind: 'category:create',
      tempId: -2,
      payload: { name: 'Coffee', type: 'EXPENSE' },
    });
    useOutboxStore.getState().enqueue({
      id: 'idem-tag',
      kind: 'tag:create',
      tempId: -3,
      payload: { name: 'Work' },
    });
    useOutboxStore.getState().enqueue({
      id: 'idem-op',
      kind: 'operation:create',
      tempId: -4,
      payload: {
        type: 'EXPENSE',
        amount: 12.5,
        currency: 'BYN',
        accountId: -1,
        categoryId: -2,
        tagIds: [-3],
        dateTime: '2026-12-23T12:00:00Z',
      },
      localPhotoUri: 'file:///docs/pending-receipts/r.jpg',
    });

    mockCreateAccount.mockResolvedValueOnce({ id: 501 });
    mockCreateCategory.mockResolvedValueOnce({ id: 601 });
    mockCreateTag.mockResolvedValueOnce({ id: 701 });
    mockUploadImageFile.mockResolvedValueOnce({ url: '/uploads/operations/r.jpg' });
    mockCreateOperation.mockResolvedValueOnce({ id: 801 });

    await runOutboxSync(qc);

    expect(mockCreateAccount).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Card' }), 'idem-acc');
    expect(mockCreateCategory).toHaveBeenCalledWith(expect.objectContaining({ name: 'Coffee' }), 'idem-cat');
    expect(mockCreateTag).toHaveBeenCalledWith(expect.objectContaining({ name: 'Work' }), 'idem-tag');
    expect(mockUploadImageFile).toHaveBeenCalledWith('file:///docs/pending-receipts/r.jpg');
    expect(mockDeleteReceipt).toHaveBeenCalledWith('file:///docs/pending-receipts/r.jpg');
    expect(mockCreateOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 501,
        categoryId: 601,
        tagIds: [701],
        photoUrl: '/uploads/operations/r.jpg',
      }),
      'idem-op',
    );
    expect(useOutboxStore.getState().items).toHaveLength(0);
    expect(useOutboxStore.getState().idMap.account).toEqual({});
  });

  it('treats 404 on delete as idempotent success, pauses on network error, and marks 422 as failed', async () => {
    useOutboxStore.getState().enqueue({
      id: 'del-404',
      kind: 'operation:delete',
      targetId: 999,
      payload: null,
    });
    useOutboxStore.getState().enqueue({
      id: 'bad-422',
      kind: 'account:create',
      tempId: -10,
      payload: { name: 'Bad', balance: 0, currency: 'BYN', type: 'CARD', color: '#000', icon: 'card' },
    });
    useOutboxStore.getState().enqueue({
      id: 'net-pause',
      kind: 'account:delete',
      targetId: 55,
      payload: null,
    });

    mockDeleteOperation.mockRejectedValueOnce(new ApiError({ kind: 'not_found', status: 404, message: 'Not found' }));
    mockCreateAccount.mockRejectedValueOnce(new ApiError({ kind: 'validation', status: 422, message: 'Invalid' }));
    mockDeleteAccount.mockRejectedValueOnce(new ApiError({ kind: 'network', message: 'Offline' }));

    await runOutboxSync(qc);

    const remaining = useOutboxStore.getState().items;
    expect(remaining.find(i => i.id === 'del-404')).toBeUndefined();
    expect(remaining.find(i => i.id === 'bad-422')?.status).toBe('failed');
    expect(remaining.find(i => i.id === 'net-pause')?.status).toBe('pending');
  });

  it('remaps temp category IDs inside category:reorder during sync', async () => {
    useOutboxStore.getState().enqueue({
      id: 'cat-create-1',
      kind: 'category:create',
      tempId: -2,
      payload: { name: 'Temp', type: 'EXPENSE' },
    });
    useOutboxStore.getState().enqueue({
      id: 'cat-reorder-1',
      kind: 'category:reorder',
      payload: {
        items: [
          { id: -2, sortOrder: 1 },
          { id: 10, sortOrder: 2 },
        ],
      },
    });

    mockCreateCategory.mockResolvedValueOnce({ id: 777 });
    mockReorderCategories.mockResolvedValueOnce(undefined);

    await runOutboxSync(qc);

    expect(mockReorderCategories).toHaveBeenCalledWith([
      { id: 777, sortOrder: 1 },
      { id: 10, sortOrder: 2 },
    ]);
    expect(useOutboxStore.getState().items).toHaveLength(0);
  });

  it('syncs user:uploadAvatar and registers local media cache mapping', async () => {
    useOutboxStore.getState().enqueue({
      id: 'avatar-up-1',
      kind: 'user:uploadAvatar',
      payload: null,
      localPhotoUri: 'file:///docs/media-cache/avatar_1.jpg',
    });
    mockUploadUserAvatar.mockResolvedValueOnce({
      id: 1,
      email: 'u@example.com',
      baseCurrency: 'BYN',
      avatarUrl: '/uploads/avatars/u1.jpg',
    });

    await runOutboxSync(qc);

    expect(mockUploadUserAvatar).toHaveBeenCalledWith('file:///docs/media-cache/avatar_1.jpg');
    expect(mockRegisterCachedMediaMapping).toHaveBeenCalledWith(
      '/uploads/avatars/u1.jpg',
      'file:///docs/media-cache/avatar_1.jpg',
    );
    expect(useOutboxStore.getState().items).toHaveLength(0);
  });

  it('skips query invalidation while pending outbox items remain after partial sync', async () => {
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');
    useOutboxStore.getState().enqueue({
      id: 'op-ok',
      kind: 'operation:delete',
      targetId: 10,
      payload: null,
    });
    useOutboxStore.getState().enqueue({
      id: 'op-net',
      kind: 'operation:delete',
      targetId: 11,
      payload: null,
    });

    mockDeleteOperation.mockResolvedValueOnce(undefined);
    mockDeleteOperation.mockRejectedValueOnce(new ApiError({ kind: 'network', message: 'Offline' }));

    await runOutboxSync(qc);

    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(useOutboxStore.getState().items).toHaveLength(1);
    expect(useOutboxStore.getState().items[0].id).toBe('op-net');
  });
});

