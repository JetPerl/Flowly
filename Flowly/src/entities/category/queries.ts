import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { findCategoryInTree } from '@/components/crud/entityConstants';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  CategoryCreateRequest,
  CategoryDto,
  CategoryType,
  CategoryUpdateRequest,
} from '@/types/category';
import {
  createCategory,
  deleteCategory,
  getCategories,
  getCategoryById,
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
  return useQuery({
    queryKey: queryKeys.categories.list({ type, includeHidden, asTree }),
    queryFn: ({ signal }) => getCategories(type, signal, { includeHidden, asTree }),
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useCategoryQuery(id: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.categories.detail(id ?? 0),
    queryFn: ({ signal }) => getCategoryById(id as number, signal),
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0,
  });
}

export function useCreateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CategoryCreateRequest) => createCategory(payload),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      qc.setQueryData(queryKeys.categories.detail(created.id), created);
    },
  });
}

export function useUpdateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: CategoryUpdateRequest }) =>
      updateCategory(id, payload),
    onSuccess: (updated, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      qc.setQueryData(queryKeys.categories.detail(variables.id), updated);
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}

export function useResetCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => resetCategory(id),
    onSuccess: (reset, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      qc.setQueryData(queryKeys.categories.detail(id), reset);
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}

export function useDeleteCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCategory(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.categories.all });
      qc.removeQueries({ queryKey: queryKeys.categories.detail(id) });
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}
