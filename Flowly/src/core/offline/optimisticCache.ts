import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  AccountCreateRequest,
  AccountResponse,
  AccountSortOrderItem,
  AccountUpdateRequest,
} from '@/types/account';
import type {
  CategoryCreateRequest,
  CategoryDto,
  CategorySortOrderItem,
  CategoryUpdateRequest,
} from '@/types/category';
import type {
  OperationCreateRequest,
  OperationPageResponse,
  OperationPatchRequest,
  OperationResponse,
} from '@/types/operation';
import type { TagCreateRequest, TagDto, TagUpdateRequest } from '@/types/tag';
import { convertCurrency } from '@/utils/currency';
import { nextTempId } from './tempId';

// ============================================================================
// Accounts
// ============================================================================

function compareAccountsBySortOrder(a: AccountResponse, b: AccountResponse): number {
  const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
  const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  return a.id - b.id;
}

export function optimisticCreateAccount(
  qc: QueryClient,
  payload: AccountCreateRequest,
  tempId: number,
): AccountResponse {
  const existing = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all);
  const maxOrder = Array.isArray(existing)
    ? existing.reduce(
        (max, acc) => (typeof acc.sortOrder === 'number' && acc.sortOrder > max ? acc.sortOrder : max),
        0,
      )
    : 0;

  const created: AccountResponse = {
    id: tempId,
    name: payload.name.trim(),
    currency: payload.currency.trim().toUpperCase(),
    balance: Number.isFinite(payload.balance) ? payload.balance : 0,
    type: payload.type,
    color: payload.color ?? null,
    icon: payload.icon ?? null,
    sortOrder: maxOrder + 1,
  };

  qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, prev =>
    Array.isArray(prev) ? [...prev, created] : [created],
  );
  qc.setQueryData(queryKeys.accounts.detail(tempId), created);
  return created;
}

export function optimisticReorderAccounts(
  qc: QueryClient,
  items: AccountSortOrderItem[],
): void {
  if (!Array.isArray(items) || items.length === 0) return;

  const orderById = new Map<number, number>();
  for (const item of items) {
    orderById.set(item.id, item.sortOrder);
  }

  qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, prev => {
    if (!Array.isArray(prev)) return prev;
    const mapped = prev.map(acc => {
      const nextSortOrder = orderById.get(acc.id);
      return nextSortOrder !== undefined ? { ...acc, sortOrder: nextSortOrder } : acc;
    });
    return [...mapped].sort(compareAccountsBySortOrder);
  });

  for (const [accountId, sortOrder] of orderById.entries()) {
    qc.setQueryData<AccountResponse>(queryKeys.accounts.detail(accountId), prev =>
      prev ? { ...prev, sortOrder } : prev,
    );
  }
}

export function optimisticUpdateAccount(
  qc: QueryClient,
  id: number,
  payload: AccountUpdateRequest,
): AccountResponse | null {
  let updated: AccountResponse | null = null;
  const applyPatch = (acc: AccountResponse): AccountResponse => {
    const next: AccountResponse = {
      ...acc,
      ...(payload.name !== undefined && payload.name !== null ? { name: payload.name.trim() } : {}),
      ...(payload.currency !== undefined && payload.currency !== null
        ? { currency: payload.currency.trim().toUpperCase() }
        : {}),
      ...(payload.balance !== undefined && payload.balance !== null
        ? { balance: payload.balance }
        : {}),
      ...(payload.type !== undefined && payload.type !== null ? { type: payload.type } : {}),
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.icon !== undefined ? { icon: payload.icon } : {}),
    };
    updated = next;
    return next;
  };

  qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, prev =>
    Array.isArray(prev) ? prev.map(acc => (acc.id === id ? applyPatch(acc) : acc)) : prev,
  );
  qc.setQueryData<AccountResponse>(queryKeys.accounts.detail(id), prev =>
    prev ? applyPatch(prev) : updated ?? undefined,
  );

  return updated;
}

export function optimisticDeleteAccount(qc: QueryClient, id: number): void {
  qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, prev =>
    Array.isArray(prev) ? prev.filter(acc => acc.id !== id) : prev,
  );
  qc.removeQueries({ queryKey: queryKeys.accounts.detail(id) });
  // Remove operations belonging to the deleted account from local caches
  forEachOperationCache(qc, items =>
    items.filter(op => op.accountId !== id && op.relatedAccountId !== id),
  );
}

export function adjustAccountBalance(
  qc: QueryClient,
  accountId: number,
  delta: number,
): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  qc.setQueryData<AccountResponse[]>(queryKeys.accounts.all, prev =>
    Array.isArray(prev)
      ? prev.map(acc =>
          acc.id === accountId
            ? { ...acc, balance: round2((Number(acc.balance) || 0) + delta) }
            : acc,
        )
      : prev,
  );
  qc.setQueryData<AccountResponse>(queryKeys.accounts.detail(accountId), prev =>
    prev ? { ...prev, balance: round2((Number(prev.balance) || 0) + delta) } : prev,
  );
}

function findAccountInCache(qc: QueryClient, id: number): AccountResponse | null {
  const list = qc.getQueryData<AccountResponse[]>(queryKeys.accounts.all);
  if (Array.isArray(list)) {
    const found = list.find(a => a.id === id);
    if (found) return found;
  }
  return qc.getQueryData<AccountResponse>(queryKeys.accounts.detail(id)) ?? null;
}

function getNormalizedRatesMap(qc: QueryClient): Record<string, number> {
  const cached = qc.getQueryData<Record<string, number>>(queryKeys.rates.all);
  return {
    BYN: 1,
    ...(cached && typeof cached === 'object' ? cached : {}),
  };
}

function convertToAccountCurrency(
  qc: QueryClient,
  amount: number,
  opCurrency: string | null | undefined,
  accountId: number,
): number {
  const account = findAccountInCache(qc, accountId);
  if (!account || !opCurrency) return amount;
  const from = opCurrency.trim().toUpperCase();
  const to = (account.currency || '').trim().toUpperCase();
  if (!from || !to || from === to) return amount;
  return convertCurrency(amount, from, to, getNormalizedRatesMap(qc), 'BYN');
}

// ============================================================================
// Categories (flat + nested tree caches)
// ============================================================================

function findCategoryInAnyList(items: CategoryDto[], id: number): CategoryDto | null {
  for (const item of items) {
    if (item.id === id) return item;
    if (Array.isArray(item.children) && item.children.length > 0) {
      const nested = findCategoryInAnyList(item.children, id);
      if (nested) return nested;
    }
  }
  return null;
}

function findCategoryInCache(qc: QueryClient, id: number): CategoryDto | null {
  const detail = qc.getQueryData<CategoryDto>(queryKeys.categories.detail(id));
  if (detail) return detail;
  const queries = qc.getQueryCache().findAll({ queryKey: queryKeys.categories.all });
  for (const q of queries) {
    const data = q.state.data;
    if (Array.isArray(data)) {
      const match = findCategoryInAnyList(data as CategoryDto[], id);
      if (match) return match;
    }
  }
  return null;
}

function insertCategoryIntoTree(
  nodes: CategoryDto[],
  created: CategoryDto,
  parentId: number | null | undefined,
): CategoryDto[] {
  if (!parentId) {
    return [...nodes, { ...created, children: created.children ?? [] }];
  }
  let inserted = false;
  const mapped = nodes.map(node => {
    if (node.id === parentId) {
      inserted = true;
      const children = Array.isArray(node.children) ? node.children : [];
      return {
        ...node,
        children: [...children, { ...created, children: created.children ?? [] }],
      };
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const nextChildren = insertCategoryIntoTree(node.children, created, parentId);
      if (nextChildren !== node.children) {
        inserted = true;
        return { ...node, children: nextChildren };
      }
    }
    return node;
  });
  return inserted ? mapped : nodes;
}

function removeCategoryFromList(
  nodes: CategoryDto[],
  id: number,
  isTree: boolean,
): CategoryDto[] {
  const result: CategoryDto[] = [];
  for (const node of nodes) {
    if (node.id === id) continue;
    if (isTree && Array.isArray(node.children) && node.children.length > 0) {
      result.push({
        ...node,
        children: removeCategoryFromList(node.children, id, true),
      });
    } else {
      result.push(node);
    }
  }
  return result;
}

function compareCategoriesBySortOrder(a: CategoryDto, b: CategoryDto): number {
  const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
  const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  return a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' });
}

function hasNonSortCustomization(patch: CategoryUpdateRequest): boolean {
  return (
    (patch.name !== undefined && patch.name !== null) ||
    patch.parentId !== undefined ||
    patch.icon !== undefined ||
    patch.color !== undefined ||
    patch.isHidden === true
  );
}

function reorderCategoryList(
  nodes: CategoryDto[],
  orderById: ReadonlyMap<number, number>,
  isTree: boolean,
): CategoryDto[] {
  const mapped = nodes.map(node => {
    const nextSortOrder = orderById.get(node.id);
    const nextChildren =
      isTree && Array.isArray(node.children) && node.children.length > 0
        ? reorderCategoryList(node.children, orderById, true)
        : node.children;
    if (nextSortOrder === undefined && nextChildren === node.children) {
      return node;
    }
    return {
      ...node,
      ...(nextSortOrder !== undefined ? { sortOrder: nextSortOrder } : {}),
      ...(nextChildren !== node.children ? { children: nextChildren } : {}),
    };
  });
  return [...mapped].sort(compareCategoriesBySortOrder);
}

function patchCategoryInList(
  nodes: CategoryDto[],
  id: number,
  patch: CategoryUpdateRequest,
  includeHidden: boolean,
  isTree: boolean,
): CategoryDto[] {
  const marksCustomized = hasNonSortCustomization(patch);
  const next: CategoryDto[] = [];
  for (const node of nodes) {
    if (node.id === id) {
      const updated: CategoryDto = {
        ...node,
        ...(patch.name !== undefined && patch.name !== null ? { name: patch.name.trim() } : {}),
        ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
        ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        ...(patch.color !== undefined ? { color: patch.color } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
        ...(patch.isHidden !== undefined && patch.isHidden !== null
          ? { isHidden: patch.isHidden }
          : {}),
        isCustomized: node.isSystem && marksCustomized ? true : node.isCustomized,
      };
      if (!includeHidden && updated.isHidden) {
        continue;
      }
      next.push(updated);
      continue;
    }
    if (isTree && Array.isArray(node.children) && node.children.length > 0) {
      next.push({
        ...node,
        children: patchCategoryInList(node.children, id, patch, includeHidden, true),
      });
    } else {
      next.push(node);
    }
  }
  return patch.sortOrder !== undefined ? [...next].sort(compareCategoriesBySortOrder) : next;
}

function extractCategoryKeyMeta(
  queryKey: readonly unknown[],
): { typeFilter: string | null; includeHidden: boolean; asTree: boolean } | null {
  if (queryKey[0] !== 'categories') return null;
  if (queryKey[1] === 'detail') return null;
  if (queryKey[1] === 'list' && queryKey[2] && typeof queryKey[2] === 'object') {
    const p = queryKey[2] as { type?: string; includeHidden?: boolean; asTree?: boolean };
    return {
      typeFilter: p.type && p.type !== 'ALL' ? p.type : null,
      includeHidden: Boolean(p.includeHidden),
      asTree: Boolean(p.asTree),
    };
  }
  if (typeof queryKey[1] === 'string') {
    return {
      typeFilter: queryKey[1] === 'ALL' ? null : queryKey[1],
      includeHidden: false,
      asTree: false,
    };
  }
  return null;
}

export function optimisticCreateCategory(
  qc: QueryClient,
  payload: CategoryCreateRequest,
  tempId: number,
): CategoryDto {
  const created: CategoryDto = {
    id: tempId,
    name: payload.name.trim(),
    type: payload.type,
    parentId: payload.parentId ?? null,
    icon: payload.icon ?? null,
    color: payload.color ?? null,
    sortOrder: payload.sortOrder ?? 999,
    isSystem: false,
    isCustomized: false,
    isHidden: false,
    children: [],
  };

  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.categories.all })) {
    const meta = extractCategoryKeyMeta(query.queryKey);
    if (!meta) continue;
    if (meta.typeFilter && meta.typeFilter !== created.type) continue;
    qc.setQueryData<CategoryDto[]>(query.queryKey, prev => {
      if (!Array.isArray(prev)) return prev;
      return meta.asTree
        ? insertCategoryIntoTree(prev, created, created.parentId)
        : [...prev, created];
    });
  }
  qc.setQueryData(queryKeys.categories.detail(tempId), created);
  return created;
}

export function optimisticUpdateCategory(
  qc: QueryClient,
  id: number,
  payload: CategoryUpdateRequest,
): CategoryDto | null {
  const existing = findCategoryInCache(qc, id);
  const marksCustomized = hasNonSortCustomization(payload);
  const updated: CategoryDto | null = existing
    ? {
        ...existing,
        ...(payload.name !== undefined && payload.name !== null ? { name: payload.name.trim() } : {}),
        ...(payload.parentId !== undefined ? { parentId: payload.parentId } : {}),
        ...(payload.icon !== undefined ? { icon: payload.icon } : {}),
        ...(payload.color !== undefined ? { color: payload.color } : {}),
        ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {}),
        ...(payload.isHidden !== undefined && payload.isHidden !== null
          ? { isHidden: payload.isHidden }
          : {}),
        isCustomized: existing.isSystem && marksCustomized ? true : existing.isCustomized,
      }
    : null;

  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.categories.all })) {
    const meta = extractCategoryKeyMeta(query.queryKey);
    if (!meta) continue;
    qc.setQueryData<CategoryDto[]>(query.queryKey, prev => {
      if (!Array.isArray(prev)) return prev;
      // Handle moving category to a different parent in tree mode
      if (
        meta.asTree &&
        updated &&
        payload.parentId !== undefined &&
        existing &&
        payload.parentId !== existing.parentId
      ) {
        const without = removeCategoryFromList(prev, id, true);
        if (!meta.includeHidden && updated.isHidden) return without;
        return insertCategoryIntoTree(without, updated, updated.parentId);
      }
      return patchCategoryInList(prev, id, payload, meta.includeHidden, meta.asTree);
    });
  }

  if (updated) {
    qc.setQueryData(queryKeys.categories.detail(id), updated);
  }
  return updated;
}

export function optimisticReorderCategories(
  qc: QueryClient,
  items: CategorySortOrderItem[],
): void {
  if (!Array.isArray(items) || items.length === 0) return;
  const orderById = new Map<number, number>();
  for (const item of items) {
    orderById.set(item.id, item.sortOrder);
  }

  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.categories.all })) {
    const meta = extractCategoryKeyMeta(query.queryKey);
    if (!meta) continue;
    qc.setQueryData<CategoryDto[]>(query.queryKey, prev =>
      Array.isArray(prev) ? reorderCategoryList(prev, orderById, meta.asTree) : prev,
    );
  }

  for (const [id, sortOrder] of orderById.entries()) {
    qc.setQueryData<CategoryDto | undefined>(queryKeys.categories.detail(id), prev =>
      prev ? { ...prev, sortOrder } : prev,
    );
  }
}

export function optimisticResetCategory(qc: QueryClient, id: number): CategoryDto | null {
  return optimisticUpdateCategory(qc, id, { isHidden: false });
}

export function optimisticDeleteCategory(qc: QueryClient, id: number): void {
  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.categories.all })) {
    const meta = extractCategoryKeyMeta(query.queryKey);
    if (!meta) continue;
    qc.setQueryData<CategoryDto[]>(query.queryKey, prev =>
      Array.isArray(prev) ? removeCategoryFromList(prev, id, meta.asTree) : prev,
    );
  }
  qc.removeQueries({ queryKey: queryKeys.categories.detail(id) });
  forEachOperationCache(qc, items =>
    items.map(op =>
      op.categoryId === id
        ? { ...op, categoryId: null, category: 'Без категории', categoryIcon: null, categoryColor: null }
        : op,
    ),
  );
}

// ============================================================================
// Tags
// ============================================================================

function findTagInCache(qc: QueryClient, id: number): TagDto | null {
  const detail = qc.getQueryData<TagDto>(queryKeys.tags.detail(id));
  if (detail) return detail;
  for (const q of qc.getQueryCache().findAll({ queryKey: queryKeys.tags.all })) {
    if (Array.isArray(q.state.data)) {
      const match = (q.state.data as TagDto[]).find(t => t.id === id);
      if (match) return match;
    }
  }
  return null;
}

function extractTagIncludeHidden(queryKey: readonly unknown[]): boolean | null {
  if (queryKey[0] !== 'tags' || queryKey[1] !== 'list') return null;
  const p = queryKey[2] as { includeHidden?: boolean } | undefined;
  return Boolean(p?.includeHidden);
}

export function optimisticCreateTag(
  qc: QueryClient,
  payload: TagCreateRequest,
  tempId: number,
): TagDto {
  const created: TagDto = {
    id: tempId,
    name: payload.name.trim(),
    color: payload.color ?? null,
    icon: payload.icon ?? null,
    sortOrder: payload.sortOrder ?? 999,
    isSystem: false,
    isCustomized: false,
    isHidden: false,
  };
  for (const q of qc.getQueryCache().findAll({ queryKey: queryKeys.tags.all })) {
    if (extractTagIncludeHidden(q.queryKey) === null) continue;
    qc.setQueryData<TagDto[]>(q.queryKey, prev => (Array.isArray(prev) ? [...prev, created] : prev));
  }
  qc.setQueryData(queryKeys.tags.detail(tempId), created);
  return created;
}

export function optimisticUpdateTag(
  qc: QueryClient,
  id: number,
  payload: TagUpdateRequest,
): TagDto | null {
  const existing = findTagInCache(qc, id);
  const updated: TagDto | null = existing
    ? {
        ...existing,
        ...(payload.name !== undefined && payload.name !== null ? { name: payload.name.trim() } : {}),
        ...(payload.color !== undefined ? { color: payload.color } : {}),
        ...(payload.icon !== undefined ? { icon: payload.icon } : {}),
        ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {}),
        ...(payload.isHidden !== undefined && payload.isHidden !== null
          ? { isHidden: payload.isHidden }
          : {}),
        isCustomized: existing.isSystem ? true : existing.isCustomized,
      }
    : null;

  for (const q of qc.getQueryCache().findAll({ queryKey: queryKeys.tags.all })) {
    const includeHidden = extractTagIncludeHidden(q.queryKey);
    if (includeHidden === null) continue;
    qc.setQueryData<TagDto[]>(q.queryKey, prev => {
      if (!Array.isArray(prev)) return prev;
      const mapped = prev.map(tag => {
        if (tag.id !== id) return tag;
        return {
          ...tag,
          ...(payload.name !== undefined && payload.name !== null
            ? { name: payload.name.trim() }
            : {}),
          ...(payload.color !== undefined ? { color: payload.color } : {}),
          ...(payload.icon !== undefined ? { icon: payload.icon } : {}),
          ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {}),
          ...(payload.isHidden !== undefined && payload.isHidden !== null
            ? { isHidden: payload.isHidden }
            : {}),
          isCustomized: tag.isSystem ? true : tag.isCustomized,
        };
      });
      return includeHidden ? mapped : mapped.filter(t => !t.isHidden);
    });
  }
  if (updated) {
    qc.setQueryData(queryKeys.tags.detail(id), updated);
  }
  return updated;
}

export function optimisticResetTag(qc: QueryClient, id: number): TagDto | null {
  return optimisticUpdateTag(qc, id, { isHidden: false });
}

export function optimisticDeleteTag(qc: QueryClient, id: number): void {
  for (const q of qc.getQueryCache().findAll({ queryKey: queryKeys.tags.all })) {
    if (extractTagIncludeHidden(q.queryKey) === null) continue;
    qc.setQueryData<TagDto[]>(q.queryKey, prev =>
      Array.isArray(prev) ? prev.filter(t => t.id !== id) : prev,
    );
  }
  qc.removeQueries({ queryKey: queryKeys.tags.detail(id) });
  forEachOperationCache(qc, items =>
    items.map(op =>
      Array.isArray(op.tags) ? { ...op, tags: op.tags.filter(t => t.id !== id) } : op,
    ),
  );
}

// ============================================================================
// Operations
// ============================================================================

function sortOpsDesc(items: OperationResponse[]): OperationResponse[] {
  return items.slice().sort((a, b) => {
    const ta = new Date(a.dateTime).getTime();
    const tb = new Date(b.dateTime).getTime();
    if (Number.isFinite(tb) && Number.isFinite(ta) && tb !== ta) {
      return tb - ta;
    }
    return b.id - a.id;
  });
}

function forEachOperationCache(
  qc: QueryClient,
  updater: (items: OperationResponse[], accountIdFilter?: number) => OperationResponse[],
): void {
  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.operations.all })) {
    const root = query.queryKey;
    if (root[1] === 'detail') continue;
    const params = (root[2] as { accountId?: number } | undefined) ?? {};
    const accountIdFilter = typeof params.accountId === 'number' ? params.accountId : undefined;

    if (root[1] === 'list') {
      qc.setQueryData<OperationPageResponse>(query.queryKey, prev => {
        if (!prev || !Array.isArray(prev.items)) return prev;
        const nextItems = updater(prev.items, accountIdFilter);
        return {
          ...prev,
          items: nextItems,
          pageInfo: { ...prev.pageInfo, displayed: nextItems.length },
        };
      });
    } else if (root[1] === 'infinite') {
      qc.setQueryData<InfiniteData<OperationPageResponse>>(query.queryKey, prev => {
        if (!prev || !Array.isArray(prev.pages) || prev.pages.length === 0) return prev;
        const nextPages = prev.pages.map((page, idx) => {
          if (idx === 0) {
            const nextItems = updater(page.items ?? [], accountIdFilter);
            return {
              ...page,
              items: nextItems,
              pageInfo: { ...page.pageInfo, displayed: nextItems.length },
            };
          }
          const filtered = (page.items ?? []).filter(() => true);
          const nextItems = updater(filtered, accountIdFilter).filter(op =>
            page.items?.some(orig => orig.id === op.id),
          );
          return nextItems.length === (page.items?.length ?? 0) ? page : { ...page, items: nextItems };
        });
        return { ...prev, pages: nextPages };
      });
    }
  }
}

function findOperationGroupInCache(qc: QueryClient, targetId: number): OperationResponse[] {
  const detail = qc.getQueryData<OperationResponse>(queryKeys.operations.detail(targetId));
  const collected = new Map<number, OperationResponse>();
  if (detail) collected.set(detail.id, detail);

  let transferId: number | null = detail?.transferId ?? null;

  for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.operations.all })) {
    if (query.queryKey[1] === 'list') {
      const page = query.state.data as OperationPageResponse | undefined;
      for (const op of page?.items ?? []) {
        if (op.id === targetId) {
          collected.set(op.id, op);
          if (op.transferId !== null && op.transferId !== undefined) {
            transferId = op.transferId;
          }
        }
      }
    } else if (query.queryKey[1] === 'infinite') {
      const data = query.state.data as InfiniteData<OperationPageResponse> | undefined;
      for (const page of data?.pages ?? []) {
        for (const op of page.items ?? []) {
          if (op.id === targetId) {
            collected.set(op.id, op);
            if (op.transferId !== null && op.transferId !== undefined) {
              transferId = op.transferId;
            }
          }
        }
      }
    }
  }

  if (transferId !== null && transferId !== undefined) {
    for (const query of qc.getQueryCache().findAll({ queryKey: queryKeys.operations.all })) {
      const scan = (items: OperationResponse[]) => {
        for (const op of items) {
          if (op.transferId === transferId) {
            collected.set(op.id, op);
          }
        }
      };
      if (query.queryKey[1] === 'list') {
        scan((query.state.data as OperationPageResponse | undefined)?.items ?? []);
      } else if (query.queryKey[1] === 'infinite') {
        for (const page of (query.state.data as InfiniteData<OperationPageResponse> | undefined)
          ?.pages ?? []) {
          scan(page.items ?? []);
        }
      }
    }
  }

  return Array.from(collected.values());
}

function resolveTagsForIds(qc: QueryClient, tagIds: number[] | undefined): TagDto[] {
  if (!Array.isArray(tagIds) || tagIds.length === 0) return [];
  const tags: TagDto[] = [];
  for (const id of tagIds) {
    const found = findTagInCache(qc, id);
    if (found) tags.push(found);
  }
  return tags;
}

export function optimisticCreateOperation(
  qc: QueryClient,
  payload: OperationCreateRequest,
  tempId: number,
): OperationResponse {
  const sourceAccount = findAccountInCache(qc, payload.accountId);
  const category = payload.categoryId ? findCategoryInCache(qc, payload.categoryId) : null;
  const tags = resolveTagsForIds(qc, payload.tagIds);
  const amount = Number(payload.amount) || 0;
  const baseCurrency = (payload.currency || sourceAccount?.currency || 'BYN').toUpperCase();

  if (payload.type === 'TRANSFER' && payload.relatedAccountId) {
    const targetAccount = findAccountInCache(qc, payload.relatedAccountId);
    const targetCurrency = (targetAccount?.currency || baseCurrency).toUpperCase();
    const targetAmount =
      typeof payload.targetAmount === 'number' && Number.isFinite(payload.targetAmount)
        ? payload.targetAmount
        : Math.round(
            convertCurrency(amount, baseCurrency, targetCurrency, getNormalizedRatesMap(qc), 'BYN') *
              100,
          ) / 100;
    const secondTempId = nextTempId();

    const outgoing: OperationResponse = {
      id: tempId,
      type: 'EXPENSE',
      amount,
      currency: baseCurrency,
      category: 'Перевод',
      categoryIcon: null,
      categoryColor: null,
      categoryId: null,
      account: sourceAccount?.name ?? 'Счёт',
      accountId: payload.accountId,
      accountIcon: sourceAccount?.icon ?? null,
      accountColor: sourceAccount?.color ?? null,
      relatedAccountId: payload.relatedAccountId,
      transferId: tempId,
      note: payload.note ?? null,
      recipient: payload.recipient ?? targetAccount?.name ?? null,
      place: payload.place ?? null,
      tags,
      merchant: payload.merchant ?? null,
      photoUrl: payload.photoUrl ?? null,
      isPinned: Boolean(payload.isPinned),
      dateTime: payload.dateTime,
    };

    const incoming: OperationResponse = {
      id: secondTempId,
      type: 'INCOME',
      amount: targetAmount,
      currency: targetCurrency,
      category: 'Перевод',
      categoryIcon: null,
      categoryColor: null,
      categoryId: null,
      account: targetAccount?.name ?? 'Счёт',
      accountId: payload.relatedAccountId,
      accountIcon: targetAccount?.icon ?? null,
      accountColor: targetAccount?.color ?? null,
      relatedAccountId: payload.accountId,
      transferId: tempId,
      note: payload.note ?? null,
      recipient: payload.recipient ?? sourceAccount?.name ?? null,
      place: payload.place ?? null,
      tags,
      merchant: payload.merchant ?? null,
      photoUrl: payload.photoUrl ?? null,
      isPinned: Boolean(payload.isPinned),
      dateTime: payload.dateTime,
    };

    forEachOperationCache(qc, (items, filterAccId) => {
      const toInsert: OperationResponse[] = [];
      if (!filterAccId || outgoing.accountId === filterAccId) toInsert.push(outgoing);
      if (!filterAccId || incoming.accountId === filterAccId) toInsert.push(incoming);
      return toInsert.length > 0 ? sortOpsDesc([...toInsert, ...items]) : items;
    });
    qc.setQueryData(queryKeys.operations.detail(tempId), outgoing);
    adjustAccountBalance(qc, payload.accountId, -amount);
    adjustAccountBalance(qc, payload.relatedAccountId, +targetAmount);
    return outgoing;
  }

  const created: OperationResponse = {
    id: tempId,
    type: payload.type,
    amount,
    currency: baseCurrency,
    category: category?.name ?? 'Без категории',
    categoryIcon: category?.icon ?? null,
    categoryColor: category?.color ?? null,
    categoryId: payload.categoryId ?? null,
    account: sourceAccount?.name ?? 'Счёт',
    accountId: payload.accountId,
    accountIcon: sourceAccount?.icon ?? null,
    accountColor: sourceAccount?.color ?? null,
    relatedAccountId: null,
    transferId: null,
    note: payload.note ?? null,
    recipient: payload.recipient ?? null,
    place: payload.place ?? null,
    tags,
    merchant: payload.merchant ?? null,
    photoUrl: payload.photoUrl ?? null,
    isPinned: Boolean(payload.isPinned),
    dateTime: payload.dateTime,
  };

  forEachOperationCache(qc, (items, filterAccId) => {
    if (filterAccId && created.accountId !== filterAccId) return items;
    return sortOpsDesc([created, ...items]);
  });
  qc.setQueryData(queryKeys.operations.detail(tempId), created);

  const deltaSign = payload.type === 'INCOME' ? 1 : -1;
  const convertedAmount = convertToAccountCurrency(qc, amount, baseCurrency, payload.accountId);
  adjustAccountBalance(qc, payload.accountId, deltaSign * convertedAmount);
  return created;
}

export function optimisticPatchOperation(
  qc: QueryClient,
  targetId: number,
  patch: OperationPatchRequest,
): OperationResponse | null {
  const existingGroup = findOperationGroupInCache(qc, targetId);
  const existing = existingGroup.find(o => o.id === targetId) ?? existingGroup[0];
  if (!existing) return null;

  const isTransfer = existing.transferId !== null && existing.transferId !== undefined;
  if (isTransfer && existingGroup.length >= 2) {
    const outgoing = existingGroup.find(o => o.type === 'EXPENSE') ?? existing;
    const incoming = existingGroup.find(o => o.type === 'INCOME' && o.id !== outgoing.id);

    const newAmount = patch.amount !== undefined ? Number(patch.amount) : outgoing.amount;
    const amountDiff = newAmount - outgoing.amount;
    if (amountDiff !== 0) {
      adjustAccountBalance(qc, outgoing.accountId, -amountDiff);
      if (incoming) {
        const ratio = outgoing.amount > 0 ? incoming.amount / outgoing.amount : 1;
        adjustAccountBalance(qc, incoming.accountId, amountDiff * ratio);
      }
    }

    const updatedOutgoing: OperationResponse = {
      ...outgoing,
      amount: newAmount,
      ...(patch.dateTime !== undefined ? { dateTime: patch.dateTime } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.recipient !== undefined ? { recipient: patch.recipient } : {}),
      ...(patch.place !== undefined ? { place: patch.place } : {}),
      ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
      ...(patch.isPinned !== undefined ? { isPinned: patch.isPinned } : {}),
      ...(patch.tagIds !== undefined ? { tags: resolveTagsForIds(qc, patch.tagIds) } : {}),
    };

    const updatedIncoming: OperationResponse | null = incoming
      ? {
          ...incoming,
          amount:
            amountDiff !== 0
              ? Math.round(
                  (incoming.amount +
                    amountDiff * (outgoing.amount > 0 ? incoming.amount / outgoing.amount : 1)) *
                    100,
                ) / 100
              : incoming.amount,
          ...(patch.dateTime !== undefined ? { dateTime: patch.dateTime } : {}),
          ...(patch.note !== undefined ? { note: patch.note } : {}),
          ...(patch.place !== undefined ? { place: patch.place } : {}),
          ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
          ...(patch.isPinned !== undefined ? { isPinned: patch.isPinned } : {}),
          ...(patch.tagIds !== undefined ? { tags: resolveTagsForIds(qc, patch.tagIds) } : {}),
        }
      : null;

    forEachOperationCache(qc, items =>
      sortOpsDesc(
        items.map(op => {
          if (op.id === updatedOutgoing.id) return updatedOutgoing;
          if (updatedIncoming && op.id === updatedIncoming.id) return updatedIncoming;
          return op;
        }),
      ),
    );
    qc.setQueryData(queryKeys.operations.detail(updatedOutgoing.id), updatedOutgoing);
    return updatedOutgoing;
  }

  // Regular operation: reverse old balance impact, then apply new balance impact
  const oldSign = existing.type === 'INCOME' ? 1 : -1;
  const oldConverted = convertToAccountCurrency(
    qc,
    existing.amount,
    existing.currency,
    existing.accountId,
  );
  adjustAccountBalance(qc, existing.accountId, -oldSign * oldConverted);

  const nextType = patch.type ?? existing.type;
  const nextAmount = patch.amount !== undefined ? Number(patch.amount) : existing.amount;
  const nextAccountId = patch.accountId ?? existing.accountId;
  const nextAccount = findAccountInCache(qc, nextAccountId);
  const nextCategoryId = patch.categoryId !== undefined ? patch.categoryId : existing.categoryId;
  const nextCategory = nextCategoryId ? findCategoryInCache(qc, nextCategoryId) : null;

  const updated: OperationResponse = {
    ...existing,
    type: nextType,
    amount: nextAmount,
    accountId: nextAccountId,
    account: nextAccount?.name ?? existing.account,
    accountIcon: nextAccount?.icon ?? existing.accountIcon,
    accountColor: nextAccount?.color ?? existing.accountColor,
    categoryId: nextCategoryId,
    category: nextCategory?.name ?? (nextCategoryId ? existing.category : 'Без категории'),
    categoryIcon: nextCategory?.icon ?? (nextCategoryId ? existing.categoryIcon : null),
    categoryColor: nextCategory?.color ?? (nextCategoryId ? existing.categoryColor : null),
    ...(patch.currency !== undefined ? { currency: patch.currency.toUpperCase() } : {}),
    ...(patch.dateTime !== undefined ? { dateTime: patch.dateTime } : {}),
    ...(patch.merchant !== undefined ? { merchant: patch.merchant } : {}),
    ...(patch.place !== undefined ? { place: patch.place } : {}),
    ...(patch.recipient !== undefined ? { recipient: patch.recipient } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
    ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
    ...(patch.isPinned !== undefined ? { isPinned: patch.isPinned } : {}),
    ...(patch.tagIds !== undefined ? { tags: resolveTagsForIds(qc, patch.tagIds) } : {}),
  };

  const newSign = nextType === 'INCOME' ? 1 : -1;
  const newConverted = convertToAccountCurrency(
    qc,
    nextAmount,
    updated.currency,
    nextAccountId,
  );
  adjustAccountBalance(qc, nextAccountId, newSign * newConverted);

  forEachOperationCache(qc, (items, filterAccId) => {
    const mapped = items.map(op => (op.id === updated.id ? updated : op));
    const filtered = filterAccId ? mapped.filter(op => op.accountId === filterAccId) : mapped;
    return sortOpsDesc(filtered);
  });
  qc.setQueryData(queryKeys.operations.detail(updated.id), updated);
  return updated;
}

export function optimisticDeleteOperation(qc: QueryClient, targetId: number): void {
  const existingGroup = findOperationGroupInCache(qc, targetId);
  const removedIds = new Set<number>([targetId]);

  for (const op of existingGroup) {
    removedIds.add(op.id);
    const sign = op.type === 'INCOME' ? 1 : -1;
    const converted = convertToAccountCurrency(qc, op.amount, op.currency, op.accountId);
    adjustAccountBalance(qc, op.accountId, -sign * converted);
  }

  forEachOperationCache(qc, items => items.filter(op => !removedIds.has(op.id)));
  for (const id of removedIds) {
    qc.removeQueries({ queryKey: queryKeys.operations.detail(id) });
  }
}
