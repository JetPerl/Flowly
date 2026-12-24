import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import {
  createAccount,
  deleteAccount,
  reorderAccounts,
  updateAccount,
} from '@/entities/account/api';
import {
  createCategory,
  deleteCategory,
  reorderCategories,
  resetCategory,
  updateCategory,
} from '@/entities/category/api';
import { createOperation, deleteOperation, patchOperation } from '@/entities/operation/api';
import { createTag, deleteTag, resetTag, updateTag } from '@/entities/tag/api';
import { updateCurrentUser } from '@/entities/user/api';
import { getUserFacingErrorMessage, isApiError, uploadImageFile } from '@/services/http';
import type {
  AccountCreateRequest,
  AccountReorderRequest,
  AccountUpdateRequest,
} from '@/types/account';
import type {
  CategoryCreateRequest,
  CategoryReorderRequest,
  CategoryUpdateRequest,
} from '@/types/category';
import type { OperationCreateRequest, OperationPatchRequest } from '@/types/operation';
import type { TagCreateRequest, TagUpdateRequest } from '@/types/tag';
import type { UpdateUserProfileRequest } from '@/types/auth';
import { getIsOnline, useNetworkStore } from './networkMonitor';
import {
  type EntityIdMap,
  type OutboxItem,
  useOutboxStore,
} from './outboxStore';
import { deletePendingReceiptPhoto } from './pendingMedia';
import { saveCachedProfile } from './profileStorage';
import { isTempId } from './tempId';

let inFlightSync: Promise<void> | null = null;

export function isOfflineOrNetworkError(err: unknown): boolean {
  if (!getIsOnline()) return true;
  if (isApiError(err)) {
    return err.kind === 'network' || err.kind === 'timeout';
  }
  return false;
}

function isTransientSyncError(err: unknown): boolean {
  if (!getIsOnline()) return true;
  if (isApiError(err)) {
    return (
      err.kind === 'network' ||
      err.kind === 'timeout' ||
      err.kind === 'server' ||
      err.kind === 'rate_limit' ||
      err.kind === 'unauthorized'
    );
  }
  return false;
}

function isNotFoundError(err: unknown): boolean {
  return isApiError(err) && (err.kind === 'not_found' || err.status === 404);
}

class UnresolvedTempDependencyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnresolvedTempDependencyError';
  }
}

function resolveId(
  map: Record<number, number>,
  rawId: number | null | undefined,
  requiredLabel: string,
): number | null {
  if (rawId === null || rawId === undefined) return null;
  if (!isTempId(rawId)) return rawId;
  const mapped = map[rawId];
  if (mapped === undefined) {
    throw new UnresolvedTempDependencyError(
      `Ожидает синхронизации зависимого элемента (${requiredLabel})`,
    );
  }
  return mapped;
}

function resolveRequiredId(
  map: Record<number, number>,
  rawId: number | undefined,
  label: string,
): number {
  const resolved = resolveId(map, rawId, label);
  if (resolved === null) {
    throw new UnresolvedTempDependencyError(`Отсутствует идентификатор (${label})`);
  }
  return resolved;
}

function resolveOperationCreatePayload(
  payload: OperationCreateRequest,
  idMap: EntityIdMap,
): OperationCreateRequest {
  const accountId = resolveRequiredId(idMap.account, payload.accountId, 'счёт');
  const relatedAccountId = resolveId(idMap.account, payload.relatedAccountId, 'счёт зачисления');
  const categoryId = resolveId(idMap.category, payload.categoryId, 'категория');
  const tagIds = Array.isArray(payload.tagIds)
    ? payload.tagIds
        .map(id => resolveId(idMap.tag, id, 'метка'))
        .filter((id): id is number => id !== null)
    : undefined;

  return {
    ...payload,
    accountId,
    ...(payload.relatedAccountId !== undefined ? { relatedAccountId } : {}),
    ...(payload.categoryId !== undefined ? { categoryId } : {}),
    ...(tagIds !== undefined ? { tagIds } : {}),
  };
}

function resolveOperationPatchPayload(
  payload: OperationPatchRequest,
  idMap: EntityIdMap,
): OperationPatchRequest {
  const next: OperationPatchRequest = { ...payload };
  if (payload.accountId !== undefined) {
    next.accountId = resolveRequiredId(idMap.account, payload.accountId, 'счёт');
  }
  if (payload.relatedAccountId !== undefined) {
    next.relatedAccountId = resolveId(idMap.account, payload.relatedAccountId, 'счёт зачисления');
  }
  if (payload.categoryId !== undefined) {
    next.categoryId = resolveId(idMap.category, payload.categoryId, 'категория');
  }
  if (Array.isArray(payload.tagIds)) {
    next.tagIds = payload.tagIds
      .map(id => resolveId(idMap.tag, id, 'метка'))
      .filter((id): id is number => id !== null);
  }
  return next;
}

async function ensurePhotoUploaded(item: OutboxItem): Promise<string | null | undefined> {
  if (!item.localPhotoUri) {
    return (item.payload as { photoUrl?: string | null } | null)?.photoUrl;
  }
  const uploaded = await uploadImageFile(item.localPhotoUri);
  const remoteUrl = uploaded?.url ?? null;

  const currentPayload = (item.payload ?? {}) as Record<string, unknown>;
  const nextPayload = {
    ...currentPayload,
    photoUrl: remoteUrl,
  };
  useOutboxStore.getState().updateItem(item.id, {
    payload: nextPayload as OutboxItem['payload'],
    localPhotoUri: null,
  });
  void deletePendingReceiptPhoto(item.localPhotoUri);
  return remoteUrl;
}

async function executeOutboxItem(item: OutboxItem): Promise<void> {
  const store = useOutboxStore.getState();
  const idMap = store.idMap;

  switch (item.kind) {
    case 'account:create': {
      const created = await createAccount(item.payload as AccountCreateRequest, item.id);
      if (item.tempId !== undefined) {
        store.recordIdMapping('account', item.tempId, created.id);
      }
      return;
    }
    case 'account:update': {
      const targetId = resolveRequiredId(idMap.account, item.targetId, 'счёт');
      await updateAccount(targetId, item.payload as AccountUpdateRequest);
      return;
    }
    case 'account:reorder': {
      const raw = item.payload as AccountReorderRequest;
      const items = Array.isArray(raw?.items) ? raw.items : [];
      const resolvedItems = items.map(entry => ({
        id: resolveRequiredId(idMap.account, entry.id, 'счёт'),
        sortOrder: entry.sortOrder,
      }));
      if (resolvedItems.length === 0) return;
      await reorderAccounts(resolvedItems);
      return;
    }
    case 'account:delete': {
      const targetId = resolveRequiredId(idMap.account, item.targetId, 'счёт');
      try {
        await deleteAccount(targetId);
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }
      return;
    }
    case 'category:create': {
      const raw = item.payload as CategoryCreateRequest;
      const resolvedPayload: CategoryCreateRequest = {
        ...raw,
        parentId: resolveId(idMap.category, raw.parentId, 'родительская категория'),
      };
      const created = await createCategory(resolvedPayload, item.id);
      if (item.tempId !== undefined) {
        store.recordIdMapping('category', item.tempId, created.id);
      }
      return;
    }
    case 'category:update': {
      const targetId = resolveRequiredId(idMap.category, item.targetId, 'категория');
      const raw = item.payload as CategoryUpdateRequest;
      const resolvedPayload: CategoryUpdateRequest = {
        ...raw,
        ...(raw.parentId !== undefined
          ? { parentId: resolveId(idMap.category, raw.parentId, 'родительская категория') }
          : {}),
      };
      await updateCategory(targetId, resolvedPayload);
      return;
    }
    case 'category:reorder': {
      const raw = item.payload as CategoryReorderRequest;
      const items = Array.isArray(raw?.items) ? raw.items : [];
      const resolvedItems = items.map(entry => ({
        id: resolveRequiredId(idMap.category, entry.id, 'категория'),
        sortOrder: entry.sortOrder,
      }));
      if (resolvedItems.length === 0) return;
      await reorderCategories(resolvedItems);
      return;
    }
    case 'category:reset': {
      const targetId = resolveRequiredId(idMap.category, item.targetId, 'категория');
      await resetCategory(targetId);
      return;
    }
    case 'category:delete': {
      const targetId = resolveRequiredId(idMap.category, item.targetId, 'категория');
      try {
        await deleteCategory(targetId);
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }
      return;
    }
    case 'tag:create': {
      const created = await createTag(item.payload as TagCreateRequest, item.id);
      if (item.tempId !== undefined) {
        store.recordIdMapping('tag', item.tempId, created.id);
      }
      return;
    }
    case 'tag:update': {
      const targetId = resolveRequiredId(idMap.tag, item.targetId, 'метка');
      await updateTag(targetId, item.payload as TagUpdateRequest);
      return;
    }
    case 'tag:reset': {
      const targetId = resolveRequiredId(idMap.tag, item.targetId, 'метка');
      await resetTag(targetId);
      return;
    }
    case 'tag:delete': {
      const targetId = resolveRequiredId(idMap.tag, item.targetId, 'метка');
      try {
        await deleteTag(targetId);
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }
      return;
    }
    case 'operation:create': {
      const resolvedPayload = resolveOperationCreatePayload(
        item.payload as OperationCreateRequest,
        idMap,
      );
      if (item.localPhotoUri) {
        resolvedPayload.photoUrl = await ensurePhotoUploaded(item);
      }
      const created = await createOperation(resolvedPayload, item.id);
      if (item.tempId !== undefined) {
        store.recordIdMapping('operation', item.tempId, created.id);
      }
      return;
    }
    case 'operation:patch': {
      const targetId = resolveRequiredId(idMap.operation, item.targetId, 'операция');
      const resolvedPayload = resolveOperationPatchPayload(
        item.payload as OperationPatchRequest,
        idMap,
      );
      if (item.localPhotoUri) {
        resolvedPayload.photoUrl = await ensurePhotoUploaded(item);
      }
      await patchOperation(targetId, resolvedPayload);
      return;
    }
    case 'operation:delete': {
      const targetId = resolveRequiredId(idMap.operation, item.targetId, 'операция');
      try {
        await deleteOperation(targetId);
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }
      return;
    }
    case 'user:updateBaseCurrency': {
      const payload = item.payload as { baseCurrency: string };
      const updated = await updateCurrentUser({ baseCurrency: payload.baseCurrency });
      await saveCachedProfile(updated);
      return;
    }
    case 'user:updateProfile': {
      const payload = item.payload as UpdateUserProfileRequest;
      const updated = await updateCurrentUser(payload);
      await saveCachedProfile(updated);
      return;
    }
  }
}

async function performOutboxSync(queryClient: QueryClient): Promise<void> {
  if (!getIsOnline()) return;

  const store = useOutboxStore.getState();
  const pendingSnapshot = store.items.filter(it => it.status === 'pending');
  if (pendingSnapshot.length === 0) return;

  store.setSyncing(true);
  store.setLastSyncError(null);
  let syncedCount = 0;

  try {
    for (const entry of pendingSnapshot) {
      if (!getIsOnline()) break;

      const freshItem = useOutboxStore.getState().items.find(it => it.id === entry.id);
      if (!freshItem || freshItem.status !== 'pending') continue;

      useOutboxStore.getState().updateItem(freshItem.id, {
        status: 'syncing',
        attempts: freshItem.attempts + 1,
      });

      try {
        await executeOutboxItem(freshItem);
        useOutboxStore.getState().removeItem(freshItem.id);
        syncedCount += 1;
      } catch (err) {
        if (err instanceof UnresolvedTempDependencyError) {
          useOutboxStore.getState().updateItem(freshItem.id, {
            status: 'pending',
            lastError: err.message,
          });
          continue;
        }
        if (isTransientSyncError(err)) {
          useOutboxStore.getState().updateItem(freshItem.id, {
            status: 'pending',
            lastError: getUserFacingErrorMessage(err, 'Ошибка сети'),
          });
          break; // Preserve FIFO ordering until connectivity returns
        }
        const message = getUserFacingErrorMessage(err, 'Сервер отклонил изменение');
        useOutboxStore.getState().updateItem(freshItem.id, {
          status: 'failed',
          lastError: message,
        });
        useOutboxStore.getState().setLastSyncError(message);
      }
    }

    if (syncedCount > 0) {
      useOutboxStore.getState().resetIdMapIfEmpty();
      useNetworkStore.getState().markSynced();
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tags.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.operations.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.user.me() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rates.all }),
      ]);
    }
  } finally {
    useOutboxStore.getState().setSyncing(false);
  }
}

export function runOutboxSync(queryClient: QueryClient): Promise<void> {
  if (!inFlightSync) {
    inFlightSync = performOutboxSync(queryClient).finally(() => {
      inFlightSync = null;
    });
  }
  return inFlightSync;
}

