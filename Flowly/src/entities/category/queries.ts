import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { findCategoryInTree } from '@/components/crud/entityConstants';
import {
  getIsOnline,
  isOfflineOrNetworkError,
  isTempId,
  nextTempId,
  optimisticCreateCategory,
  optimisticDeleteCategory,
  optimisticReorderCategories,
  optimisticResetCategory,
  optimisticUpdateCategory,
  useOutboxStore,
} from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  CategoryCreateRequest,
  CategoryDto,
  CategorySortOrderItem,
  CategoryType,
  CategoryUpdateRequest,
} from '@/types/category';
import {
  createCategory,
  deleteCategory,
  getCategories,
  getCategoryById,
  reorderCategories,
  resetCategory,
  updateCategory,
  type GetCategoriesOptions,
} from './api';

export function findFreshestCachedCategory(
  queryClient: QueryClient,
  id: number,
): CategoryDto | null {
  let best: CategoryDto | null = null;
  let bestScore = -1;

  const queries = queryClient.getQueryCache().findAll({
    queryKey: queryKeys.categories.all,
  });

  for (const query of queries) {
    const data = query.state.data;
    if (!data) continue;

    let match: CategoryDto | null = null;
    if (Array.isArray(data)) {
      match = findCategoryInTree(data as CategoryDto[], id);
    } else if (
      typeof data === 'object' &&
      'id' in (data as Record<string, unknown>) &&
      (data as CategoryDto).id === id
    ) {
      match = data as CategoryDto;
    }

    if (!match) continue;

    const freshBonus = query.state.isInvalidated ? 0 : 1e15;
    const score = freshBonus + (query.state.dataUpdatedAt || 0);
    if (score > bestScore) {
      bestScore = score;
      best = match;
    }
  }

  return best;
}

export function useCategoriesQuery(type?: CategoryType, enabled = true) {
  return useQuery({
    queryKey: queryKeys.categories.byType(type),
    queryFn: ({ signal }) => getCategories(type, signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export interface UseCategoriesListOptions extends GetCategoriesOptions {
  type?: CategoryType;
  enabled?: boolean;
}

export function useCategoriesListQuery({
  type,
  includeHidden = false,
  asTree = false,
  enabled = true,
}: UseCategoriesListOptions = {}) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.categories.list({ type, includeHidden, asTree }),
    queryFn: ({ signal }) => getCategories(type, signal, { includeHidden, asTree }),
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: previousData => {
      if (previousData && previousData.length > 0) {
        return previousData;
      }
      // Fall back to another cached variant of the same type so entering Edit Mode
      // or switching tree/flat views offline never shows an empty list.
      const altTree = qc.getQueryData<CategoryDto[]>(
        queryKeys.categories.list({ type, includeHidden: !includeHidden, asTree }),
      );
      if (Array.isArray(altTree) && altTree.length > 0) {
        return altTree;
      }
      if (!asTree && type) {
        const byType = qc.getQueryData<CategoryDto[]>(queryKeys.categories.byType(type));
        if (Array.isArray(byType) && byType.length > 0) {
          return byType;
        }
      }
      return previousData;
    },
  });
}

export function useCategoryQuery(id: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.categories.detail(id ?? 0),
    queryFn: ({ signal }) => getCategoryById(id as number, signal),
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0 && !isTempId(id),
  });
}

export function useCreateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CategoryCreateRequest): Promise<CategoryDto> => {
      const enqueueLocal = () => {
        const tempId = nextTempId();
        const optimistic = optimisticCreateCategory(qc, payload, tempId);
        useOutboxStore.getState().enqueue({
          kind: 'category:create',
          tempId,
          payload,
          label: `Новая категория: ${payload.name}`,
        });
        return optimistic;
      };

      if (!getIsOnline() || isTempId(payload.parentId)) {
        return enqueueLocal();
      }
      try {
        return await createCategory(payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: created => {
      if (!isTempId(created.id)) {
        qc.invalidateQueries({ queryKey: queryKeys.categories.all });
        qc.setQueryData(queryKeys.categories.detail(created.id), created);
      }
    },
  });
}

export function useUpdateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number;
      payload: CategoryUpdateRequest;
    }): Promise<CategoryDto> => {
      const enqueueLocal = () => {
        const updated = optimisticUpdateCategory(qc, id, payload);
        useOutboxStore.getState().enqueue({
          kind: 'category:update',
          targetId: id,
          payload,
          label: `Изменение категории${payload.name ? `: ${payload.name}` : ''}`,
        });
        return (
          updated ?? {
            id,
            name: payload.name ?? 'Категория',
            type: 'EXPENSE',
            parentId: payload.parentId ?? null,
            icon: payload.icon ?? null,
            color: payload.color ?? null,
          }
        );
      };

      if (!getIsOnline() || isTempId(id) || isTempId(payload.parentId)) {
        return enqueueLocal();
      }
      try {
        return await updateCategory(id, payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (updated, variables) => {
      if (!isTempId(variables.id) && !isTempId(variables.payload.parentId)) {
        qc.setQueryData(queryKeys.categories.detail(variables.id), updated);
        if (getIsOnline()) {
          qc.invalidateQueries({ queryKey: queryKeys.categories.all });
          const onlySortOrder =
            variables.payload.sortOrder !== undefined &&
            variables.payload.name === undefined &&
            variables.payload.parentId === undefined &&
            variables.payload.icon === undefined &&
            variables.payload.color === undefined &&
            variables.payload.isHidden === undefined;
          if (!onlySortOrder) {
            qc.invalidateQueries({ queryKey: queryKeys.operations.all });
          }
        }
      }
    },
  });
}

export function useReorderCategoriesMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: CategorySortOrderItem[]): Promise<void> => {
      if (!Array.isArray(items) || items.length === 0) return;

      const snapshot = qc.getQueriesData<CategoryDto[] | CategoryDto | undefined>({
        queryKey: queryKeys.categories.all,
      });

      // Immediately update and re-sort every cached category list (tree/flat, hidden/visible)
      optimisticReorderCategories(qc, items);

      const enqueueLocal = () => {
        useOutboxStore.getState().enqueue({
          kind: 'category:reorder',
          payload: { items },
          label: 'Порядок категорий',
        });
      };

      if (!getIsOnline() || items.some(item => isTempId(item.id))) {
        enqueueLocal();
        return;
      }

      try {
        await reorderCategories(items);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          enqueueLocal();
          return;
        }
        for (const [key, data] of snapshot) {
          qc.setQueryData(key, data);
        }
        throw err;
      }
    },
    onSuccess: () => {
      const hasPendingReorder = useOutboxStore
        .getState()
        .items.some(item => item.kind === 'category:reorder');
      if (getIsOnline() && !hasPendingReorder) {
        qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      }
    },
  });
}

export function useResetCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<CategoryDto> => {
      const enqueueLocal = () => {
        const updated = optimisticResetCategory(qc, id);
        useOutboxStore.getState().enqueue({
          kind: 'category:reset',
          targetId: id,
          payload: null,
          label: 'Сброс категории',
        });
        return (
          updated ?? {
            id,
            name: 'Категория',
            type: 'EXPENSE',
            icon: null,
            color: null,
          }
        );
      };

      if (!getIsOnline() || isTempId(id)) {
        return enqueueLocal();
      }
      try {
        return await resetCategory(id);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (reset, id) => {
      if (!isTempId(id) && getIsOnline()) {
        qc.invalidateQueries({ queryKey: queryKeys.categories.all });
        qc.setQueryData(queryKeys.categories.detail(id), reset);
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      }
    },
  });
}

export function useDeleteCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const enqueueLocal = () => {
        optimisticDeleteCategory(qc, id);
        useOutboxStore.getState().enqueue({
          kind: 'category:delete',
          targetId: id,
          payload: null,
          label: 'Удаление категории',
        });
      };

      if (!getIsOnline() || isTempId(id)) {
        enqueueLocal();
        return;
      }
      try {
        await deleteCategory(id);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          enqueueLocal();
          return;
        }
        throw err;
      }
    },
    onSuccess: (_data, id) => {
      if (!isTempId(id) && getIsOnline()) {
        qc.invalidateQueries({ queryKey: queryKeys.categories.all });
        qc.removeQueries({ queryKey: queryKeys.categories.detail(id) });
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      }
    },
  });
}
