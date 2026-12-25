import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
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
import { deletePendingReceiptPhoto } from './pendingMedia';
import { generateUuidV4, isTempId } from './tempId';

const OUTBOX_KEY_PREFIX = 'flowly_outbox_v1:';

export type OutboxItemKind =
  | 'account:create'
  | 'account:update'
  | 'account:reorder'
  | 'account:delete'
  | 'category:create'
  | 'category:update'
  | 'category:reorder'
  | 'category:reset'
  | 'category:delete'
  | 'tag:create'
  | 'tag:update'
  | 'tag:reset'
  | 'tag:delete'
  | 'operation:create'
  | 'operation:patch'
  | 'operation:delete'
  | 'user:updateBaseCurrency'
  | 'user:updateProfile'
  | 'user:uploadAvatar'
  | 'user:deleteAvatar';

export type OutboxItemStatus = 'pending' | 'syncing' | 'failed';

export type OutboxPayload =
  | AccountCreateRequest
  | AccountReorderRequest
  | AccountUpdateRequest
  | CategoryCreateRequest
  | CategoryReorderRequest
  | CategoryUpdateRequest
  | TagCreateRequest
  | TagUpdateRequest
  | OperationCreateRequest
  | OperationPatchRequest
  | { baseCurrency: string }
  | UpdateUserProfileRequest
  | null;

export interface OutboxItem {
  id: string; // UUID sent as Idempotency-Key
  kind: OutboxItemKind;
  tempId?: number; // Negative local ID for *:create items
  targetId?: number; // Server or temp ID for update/patch/reset/delete items
  payload: OutboxPayload;
  localPhotoUri?: string | null;
  label?: string; // Short human-readable label for failed sync dialog
  createdAt: number;
  attempts: number;
  status: OutboxItemStatus;
  lastError?: string;
}

export interface EntityIdMap {
  account: Record<number, number>;
  category: Record<number, number>;
  tag: Record<number, number>;
  operation: Record<number, number>;
}

export type OutboxEntity = keyof EntityIdMap;

export interface OutboxState {
  userKey: string | null;
  items: OutboxItem[];
  idMap: EntityIdMap;
  isSyncing: boolean;
  lastSyncError: string | null;
  setUserKey: (userKey: string | null) => void;
  setHydratedState: (userKey: string, items: OutboxItem[], idMap: EntityIdMap) => void;
  enqueue: (input: EnqueueInput) => OutboxItem | null;
  updateItem: (id: string, patch: Partial<OutboxItem>) => void;
  removeItem: (id: string) => void;
  recordIdMapping: (entity: OutboxEntity, tempId: number, serverId: number) => void;
  resetIdMapIfEmpty: () => void;
  setSyncing: (syncing: boolean) => void;
  setLastSyncError: (err: string | null) => void;
  retryFailedItems: () => void;
  discardFailedItem: (id: string) => void;
  reset: () => void;
}

export type EnqueueInput = Omit<OutboxItem, 'id' | 'createdAt' | 'attempts' | 'status'> & {
  id?: string;
  createdAt?: number;
};

interface PersistedOutboxEnvelope {
  version: number;
  userKey: string;
  items: OutboxItem[];
  idMap: EntityIdMap;
}

const OUTBOX_SCHEMA_VERSION = 1;

export function createEmptyIdMap(): EntityIdMap {
  return {
    account: {},
    category: {},
    tag: {},
    operation: {},
  };
}

export function getOutboxStorageKey(userKey: string): string {
  return `${OUTBOX_KEY_PREFIX}${userKey}`;
}

function entityForKind(kind: OutboxItemKind): OutboxEntity | null {
  if (kind.startsWith('account:')) return 'account';
  if (kind.startsWith('category:')) return 'category';
  if (kind.startsWith('tag:')) return 'tag';
  if (kind.startsWith('operation:')) return 'operation';
  return null;
}

function isCreateKind(kind: OutboxItemKind): boolean {
  return kind.endsWith(':create');
}

function isUpdateKind(kind: OutboxItemKind): boolean {
  return kind.endsWith(':update') || kind.endsWith(':patch');
}

function isDeleteKind(kind: OutboxItemKind): boolean {
  return kind.endsWith(':delete');
}

function isResetKind(kind: OutboxItemKind): boolean {
  return kind.endsWith(':reset');
}

function mergePayload(existing: OutboxPayload, incoming: OutboxPayload): OutboxPayload {
  if (!existing || typeof existing !== 'object') return incoming;
  if (!incoming || typeof incoming !== 'object') return existing;
  return {
    ...(existing as Record<string, unknown>),
    ...(incoming as Record<string, unknown>),
  } as OutboxPayload;
}

function itemReferencesDeletedTempEntity(
  item: OutboxItem,
  entity: OutboxEntity,
  deletedTempId: number,
): boolean {
  if (entityForKind(item.kind) === entity && item.targetId === deletedTempId) {
    return true;
  }
  const p = item.payload as Record<string, unknown> | null;
  if (!p) return false;
  if (entity === 'account' && entityForKind(item.kind) === 'operation') {
    return p.accountId === deletedTempId || p.relatedAccountId === deletedTempId;
  }
  if (entity === 'category' && entityForKind(item.kind) === 'category') {
    return p.parentId === deletedTempId;
  }
  return false;
}

function stripDeletedTempRef(
  item: OutboxItem,
  entity: OutboxEntity,
  deletedTempId: number,
): OutboxItem {
  const p = item.payload as Record<string, unknown> | null;
  if (!p) return item;
  if (entity === 'account' && item.kind === 'account:reorder' && Array.isArray(p.items)) {
    const nextReorderItems = (p.items as AccountReorderRequest['items']).filter(
      entry => entry.id !== deletedTempId,
    );
    return {
      ...item,
      payload: { ...p, items: nextReorderItems } as OutboxPayload,
    };
  }
  if (entity === 'category' && item.kind === 'category:reorder' && Array.isArray(p.items)) {
    const nextReorderItems = (p.items as CategoryReorderRequest['items']).filter(
      entry => entry.id !== deletedTempId,
    );
    return {
      ...item,
      payload: { ...p, items: nextReorderItems } as OutboxPayload,
    };
  }
  if (entity === 'category' && entityForKind(item.kind) === 'operation' && p.categoryId === deletedTempId) {
    return { ...item, payload: { ...p, categoryId: null } as OutboxPayload };
  }
  if (entity === 'tag' && entityForKind(item.kind) === 'operation' && Array.isArray(p.tagIds)) {
    const nextTagIds = (p.tagIds as number[]).filter(id => id !== deletedTempId);
    return { ...item, payload: { ...p, tagIds: nextTagIds } as OutboxPayload };
  }
  return item;
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(state: Pick<OutboxState, 'userKey' | 'items' | 'idMap'>): void {
  if (!state.userKey) return;
  const { userKey, items, idMap } = state;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistOutboxNow(userKey, items, idMap);
  }, 80);
}

export async function persistOutboxNow(
  userKey: string,
  items: OutboxItem[],
  idMap: EntityIdMap,
): Promise<void> {
  if (!userKey) return;
  try {
    const envelope: PersistedOutboxEnvelope = {
      version: OUTBOX_SCHEMA_VERSION,
      userKey,
      items: items.map(item =>
        item.status === 'syncing' ? { ...item, status: 'pending' } : item,
      ),
      idMap,
    };
    await AsyncStorage.setItem(getOutboxStorageKey(userKey), JSON.stringify(envelope));
  } catch {
    // Non-fatal
  }
}

export function coalesceEnqueue(
  currentItems: OutboxItem[],
  input: EnqueueInput,
): { nextItems: OutboxItem[]; enqueued: OutboxItem | null; removedPhotoUris: string[] } {
  const removedPhotoUris: string[] = [];
  const nextItem: OutboxItem = {
    id: input.id ?? generateUuidV4(),
    kind: input.kind,
    tempId: input.tempId,
    targetId: input.targetId,
    payload: input.payload,
    localPhotoUri: input.localPhotoUri,
    label: input.label,
    createdAt: input.createdAt ?? Date.now(),
    attempts: 0,
    status: 'pending',
  };

  // Special case: baseCurrency update replaces any earlier pending baseCurrency update
  if (input.kind === 'user:updateBaseCurrency') {
    const filtered = currentItems.filter(
      it => !(it.kind === 'user:updateBaseCurrency' && it.status !== 'syncing'),
    );
    return { nextItems: [...filtered, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  // Special case: user:updateProfile merges consecutive pending profile updates cleanly
  if (input.kind === 'user:updateProfile') {
    const existingIdx = currentItems.findIndex(
      it => it.kind === 'user:updateProfile' && it.status !== 'syncing',
    );
    if (existingIdx !== -1) {
      const existing = currentItems[existingIdx];
      const prevPayload = (existing.payload ?? {}) as UpdateUserProfileRequest;
      const incomingPayload = (input.payload ?? {}) as UpdateUserProfileRequest;
      const mergedPayload: UpdateUserProfileRequest = {
        ...prevPayload,
        ...incomingPayload,
      };
      if (incomingPayload.clearBirthDate) {
        delete mergedPayload.birthDate;
        mergedPayload.clearBirthDate = true;
      } else if (incomingPayload.birthDate) {
        delete mergedPayload.clearBirthDate;
      }
      if (incomingPayload.clearGender) {
        delete mergedPayload.gender;
        mergedPayload.clearGender = true;
      } else if (incomingPayload.gender) {
        delete mergedPayload.clearGender;
      }
      const merged: OutboxItem = {
        ...existing,
        payload: mergedPayload,
        label: input.label ?? existing.label,
        status: 'pending',
        lastError: undefined,
      };
      const copy = currentItems.slice();
      copy[existingIdx] = merged;
      return { nextItems: copy, enqueued: merged, removedPhotoUris };
    }
    return { nextItems: [...currentItems, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  // Special case: user:uploadAvatar / user:deleteAvatar replaces earlier pending avatar mutations
  if (input.kind === 'user:uploadAvatar' || input.kind === 'user:deleteAvatar') {
    const filtered = currentItems.filter(
      it =>
        !(
          (it.kind === 'user:uploadAvatar' || it.kind === 'user:deleteAvatar') &&
          it.status !== 'syncing'
        ),
    );
    return { nextItems: [...filtered, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  // Special case: account:reorder coalesces pending reorder payloads by account id
  if (input.kind === 'account:reorder') {
    const incomingPayload = input.payload as AccountReorderRequest | null;
    const incomingItems = Array.isArray(incomingPayload?.items) ? incomingPayload.items : [];
    const existingIdx = currentItems.findIndex(
      it => it.kind === 'account:reorder' && it.status !== 'syncing',
    );
    if (existingIdx !== -1) {
      const existing = currentItems[existingIdx];
      const existingPayload = existing.payload as AccountReorderRequest | null;
      const mergedMap = new Map<number, number>();
      for (const entry of Array.isArray(existingPayload?.items) ? existingPayload.items : []) {
        mergedMap.set(entry.id, entry.sortOrder);
      }
      for (const entry of incomingItems) {
        mergedMap.set(entry.id, entry.sortOrder);
      }
      const mergedPayload: AccountReorderRequest = {
        items: Array.from(mergedMap.entries()).map(([id, sortOrder]) => ({ id, sortOrder })),
      };
      const merged: OutboxItem = {
        ...existing,
        payload: mergedPayload,
        label: input.label ?? existing.label,
        status: 'pending',
        lastError: undefined,
      };
      const copy = currentItems.slice();
      copy[existingIdx] = merged;
      return { nextItems: copy, enqueued: merged, removedPhotoUris };
    }
    return { nextItems: [...currentItems, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  // Special case: category:reorder coalesces pending reorder payloads by category id
  if (input.kind === 'category:reorder') {
    const incomingPayload = input.payload as CategoryReorderRequest | null;
    const incomingItems = Array.isArray(incomingPayload?.items) ? incomingPayload.items : [];
    const existingIdx = currentItems.findIndex(
      it => it.kind === 'category:reorder' && it.status !== 'syncing',
    );
    if (existingIdx !== -1) {
      const existing = currentItems[existingIdx];
      const existingPayload = existing.payload as CategoryReorderRequest | null;
      const mergedMap = new Map<number, number>();
      for (const entry of Array.isArray(existingPayload?.items) ? existingPayload.items : []) {
        mergedMap.set(entry.id, entry.sortOrder);
      }
      for (const entry of incomingItems) {
        mergedMap.set(entry.id, entry.sortOrder);
      }
      const mergedPayload: CategoryReorderRequest = {
        items: Array.from(mergedMap.entries()).map(([id, sortOrder]) => ({ id, sortOrder })),
      };
      const merged: OutboxItem = {
        ...existing,
        payload: mergedPayload,
        label: input.label ?? existing.label,
        status: 'pending',
        lastError: undefined,
      };
      const copy = currentItems.slice();
      copy[existingIdx] = merged;
      return { nextItems: copy, enqueued: merged, removedPhotoUris };
    }
    return { nextItems: [...currentItems, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  const entity = entityForKind(input.kind);
  if (!entity) {
    return { nextItems: [...currentItems, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  // Update / patch coalescing
  if (isUpdateKind(input.kind) && input.targetId !== undefined) {
    // 1. If targeting a tempId whose :create is still pending, merge into that :create
    if (isTempId(input.targetId)) {
      const createIdx = currentItems.findIndex(
        it =>
          entityForKind(it.kind) === entity &&
          isCreateKind(it.kind) &&
          it.tempId === input.targetId &&
          it.status !== 'syncing',
      );
      if (createIdx !== -1) {
        const existing = currentItems[createIdx];
        const mergedPhoto =
          input.localPhotoUri !== undefined ? input.localPhotoUri : existing.localPhotoUri;
        if (
          existing.localPhotoUri &&
          input.localPhotoUri !== undefined &&
          input.localPhotoUri !== existing.localPhotoUri
        ) {
          removedPhotoUris.push(existing.localPhotoUri);
        }
        const merged: OutboxItem = {
          ...existing,
          payload: mergePayload(existing.payload, input.payload),
          localPhotoUri: mergedPhoto,
          label: input.label ?? existing.label,
          status: 'pending',
          lastError: undefined,
        };
        const copy = currentItems.slice();
        copy[createIdx] = merged;
        return { nextItems: copy, enqueued: merged, removedPhotoUris };
      }
    }

    // 2. If there is already a pending update/patch for the same targetId, merge payloads
    const updateIdx = currentItems.findIndex(
      it =>
        entityForKind(it.kind) === entity &&
        isUpdateKind(it.kind) &&
        it.targetId === input.targetId &&
        it.status !== 'syncing',
    );
    if (updateIdx !== -1) {
      const existing = currentItems[updateIdx];
      const mergedPhoto =
        input.localPhotoUri !== undefined ? input.localPhotoUri : existing.localPhotoUri;
      if (
        existing.localPhotoUri &&
        input.localPhotoUri !== undefined &&
        input.localPhotoUri !== existing.localPhotoUri
      ) {
        removedPhotoUris.push(existing.localPhotoUri);
      }
      const merged: OutboxItem = {
        ...existing,
        payload: mergePayload(existing.payload, input.payload),
        localPhotoUri: mergedPhoto,
        label: input.label ?? existing.label,
        status: 'pending',
        lastError: undefined,
      };
      const copy = currentItems.slice();
      copy[updateIdx] = merged;
      return { nextItems: copy, enqueued: merged, removedPhotoUris };
    }
  }

  // Delete coalescing
  if (isDeleteKind(input.kind) && input.targetId !== undefined) {
    if (isTempId(input.targetId)) {
      const createIdx = currentItems.findIndex(
        it =>
          entityForKind(it.kind) === entity &&
          isCreateKind(it.kind) &&
          it.tempId === input.targetId &&
          it.status !== 'syncing',
      );
      if (createIdx !== -1) {
        const deletedTempId = input.targetId;
        const filtered: OutboxItem[] = [];
        for (const it of currentItems) {
          if (
            entityForKind(it.kind) === entity &&
            isCreateKind(it.kind) &&
            it.tempId === deletedTempId &&
            it.status !== 'syncing'
          ) {
            if (it.localPhotoUri) removedPhotoUris.push(it.localPhotoUri);
            continue;
          }
          if (it.status !== 'syncing' && itemReferencesDeletedTempEntity(it, entity, deletedTempId)) {
            if (it.localPhotoUri) removedPhotoUris.push(it.localPhotoUri);
            continue;
          }
          const stripped = stripDeletedTempRef(it, entity, deletedTempId);
          if (
            entity === 'account' &&
            stripped.kind === 'account:reorder' &&
            Array.isArray((stripped.payload as AccountReorderRequest | null)?.items) &&
            (stripped.payload as AccountReorderRequest).items.length === 0
          ) {
            continue;
          }
          if (
            entity === 'category' &&
            stripped.kind === 'category:reorder' &&
            Array.isArray((stripped.payload as CategoryReorderRequest | null)?.items) &&
            (stripped.payload as CategoryReorderRequest).items.length === 0
          ) {
            continue;
          }
          filtered.push(stripped);
        }
        return { nextItems: filtered, enqueued: null, removedPhotoUris };
      }
    }

    // Server entity delete drops earlier pending updates/resets for that same entity ID
    // and strips the deleted category ID from any pending category:reorder item
    const filtered: OutboxItem[] = [];
    for (const it of currentItems) {
      const sameEntityTarget =
        entityForKind(it.kind) === entity &&
        it.targetId === input.targetId &&
        (isUpdateKind(it.kind) || isResetKind(it.kind)) &&
        it.status !== 'syncing';
      if (sameEntityTarget) {
        if (it.localPhotoUri) removedPhotoUris.push(it.localPhotoUri);
        continue;
      }
      if (
        entity === 'account' &&
        it.kind === 'account:reorder' &&
        it.status !== 'syncing'
      ) {
        const stripped = stripDeletedTempRef(it, entity, input.targetId);
        const strippedItems = (stripped.payload as AccountReorderRequest | null)?.items;
        if (Array.isArray(strippedItems) && strippedItems.length === 0) {
          continue;
        }
        filtered.push(stripped);
        continue;
      }
      if (
        entity === 'category' &&
        it.kind === 'category:reorder' &&
        it.status !== 'syncing'
      ) {
        const stripped = stripDeletedTempRef(it, entity, input.targetId);
        const strippedItems = (stripped.payload as CategoryReorderRequest | null)?.items;
        if (Array.isArray(strippedItems) && strippedItems.length === 0) {
          continue;
        }
        filtered.push(stripped);
        continue;
      }
      filtered.push(it);
    }
    return { nextItems: [...filtered, nextItem], enqueued: nextItem, removedPhotoUris };
  }

  return { nextItems: [...currentItems, nextItem], enqueued: nextItem, removedPhotoUris };
}

export const useOutboxStore = create<OutboxState>((set, get) => ({
  userKey: null,
  items: [],
  idMap: createEmptyIdMap(),
  isSyncing: false,
  lastSyncError: null,

  setUserKey: userKey => set({ userKey }),

  setHydratedState: (userKey, items, idMap) =>
    set({
      userKey,
      items: items.map(it => (it.status === 'syncing' ? { ...it, status: 'pending' } : it)),
      idMap,
      isSyncing: false,
      lastSyncError: null,
    }),

  enqueue: input => {
    const state = get();
    const { nextItems, enqueued, removedPhotoUris } = coalesceEnqueue(state.items, input);
    for (const uri of removedPhotoUris) {
      void deletePendingReceiptPhoto(uri);
    }
    set({ items: nextItems });
    schedulePersist({ userKey: state.userKey, items: nextItems, idMap: state.idMap });
    return enqueued;
  },

  updateItem: (id, patch) => {
    const state = get();
    const nextItems = state.items.map(it => (it.id === id ? { ...it, ...patch } : it));
    set({ items: nextItems });
    schedulePersist({ userKey: state.userKey, items: nextItems, idMap: state.idMap });
  },

  removeItem: id => {
    const state = get();
    const nextItems = state.items.filter(it => it.id !== id);
    set({ items: nextItems });
    schedulePersist({ userKey: state.userKey, items: nextItems, idMap: state.idMap });
  },

  recordIdMapping: (entity, tempId, serverId) => {
    const state = get();
    const nextIdMap: EntityIdMap = {
      ...state.idMap,
      [entity]: {
        ...state.idMap[entity],
        [tempId]: serverId,
      },
    };
    set({ idMap: nextIdMap });
    schedulePersist({ userKey: state.userKey, items: state.items, idMap: nextIdMap });
  },

  resetIdMapIfEmpty: () => {
    const state = get();
    if (state.items.length === 0) {
      const empty = createEmptyIdMap();
      set({ idMap: empty });
      schedulePersist({ userKey: state.userKey, items: state.items, idMap: empty });
    }
  },

  setSyncing: isSyncing => set({ isSyncing }),
  setLastSyncError: lastSyncError => set({ lastSyncError }),

  retryFailedItems: () => {
    const state = get();
    const nextItems = state.items.map(it =>
      it.status === 'failed' ? { ...it, status: 'pending' as const, lastError: undefined } : it,
    );
    set({ items: nextItems, lastSyncError: null });
    schedulePersist({ userKey: state.userKey, items: nextItems, idMap: state.idMap });
  },

  discardFailedItem: id => {
    const state = get();
    const target = state.items.find(it => it.id === id);
    if (target?.localPhotoUri) {
      void deletePendingReceiptPhoto(target.localPhotoUri);
    }
    const nextItems = state.items.filter(it => it.id !== id);
    set({ items: nextItems });
    schedulePersist({ userKey: state.userKey, items: nextItems, idMap: state.idMap });
  },

  reset: () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    set({
      userKey: null,
      items: [],
      idMap: createEmptyIdMap(),
      isSyncing: false,
      lastSyncError: null,
    });
  },
}));

export function getPendingOperationIds(): Set<number> {
  const result = new Set<number>();
  for (const item of useOutboxStore.getState().items) {
    if (item.kind === 'operation:create' && item.tempId !== undefined) {
      result.add(item.tempId);
    } else if (item.kind === 'operation:patch' && item.targetId !== undefined) {
      result.add(item.targetId);
    }
  }
  return result;
}

export function hasPendingUserMutations(): boolean {
  return useOutboxStore
    .getState()
    .items.some(
      item =>
        item.kind.startsWith('user:') &&
        (item.status === 'pending' || item.status === 'syncing'),
    );
}

export async function hydrateOutboxForUser(userKey: string): Promise<OutboxItem[]> {
  if (!userKey) return [];
  try {
    const raw = await AsyncStorage.getItem(getOutboxStorageKey(userKey));
    if (!raw) {
      useOutboxStore.getState().setHydratedState(userKey, [], createEmptyIdMap());
      return [];
    }
    const parsed = JSON.parse(raw) as Partial<PersistedOutboxEnvelope>;
    if (parsed?.version !== OUTBOX_SCHEMA_VERSION || !Array.isArray(parsed.items)) {
      useOutboxStore.getState().setHydratedState(userKey, [], createEmptyIdMap());
      return [];
    }
    const idMap: EntityIdMap = {
      account: parsed.idMap?.account ?? {},
      category: parsed.idMap?.category ?? {},
      tag: parsed.idMap?.tag ?? {},
      operation: parsed.idMap?.operation ?? {},
    };
    useOutboxStore.getState().setHydratedState(userKey, parsed.items, idMap);
    return parsed.items;
  } catch {
    useOutboxStore.getState().setHydratedState(userKey, [], createEmptyIdMap());
    return [];
  }
}

export async function clearOutboxForUser(userKey: string | null): Promise<void> {
  const items = useOutboxStore.getState().items;
  for (const item of items) {
    if (item.localPhotoUri) {
      void deletePendingReceiptPhoto(item.localPhotoUri);
    }
  }
  useOutboxStore.getState().reset();
  if (!userKey) return;
  try {
    await AsyncStorage.removeItem(getOutboxStorageKey(userKey));
  } catch {
    // Non-fatal
  }
}

