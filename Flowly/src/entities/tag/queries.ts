import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type { TagCreateRequest, TagDto, TagUpdateRequest } from '@/types/tag';
import {
  createTag,
  deleteTag,
  getTagById,
  getTags,
  resetTag,
  updateTag,
} from './api';

export function findFreshestCachedTag(
  queryClient: QueryClient,
  id: number,
): TagDto | null {
  let best: TagDto | null = null;
  let bestScore = -1;

  const queries = queryClient.getQueryCache().findAll({
    queryKey: queryKeys.tags.all,
  });

  for (const query of queries) {
    const data = query.state.data;
    if (!data) continue;

    let match: TagDto | null = null;
    if (Array.isArray(data)) {
      match = (data as TagDto[]).find(t => t.id === id) ?? null;
    } else if (
      typeof data === 'object' &&
      'id' in (data as Record<string, unknown>) &&
      (data as TagDto).id === id
    ) {
      match = data as TagDto;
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

export function useTagsQuery(includeHidden = false, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tags.list(includeHidden),
    queryFn: ({ signal }) => getTags(includeHidden, signal),
    enabled,
    staleTime: 2 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useTagQuery(id: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tags.detail(id ?? 0),
    queryFn: ({ signal }) => getTagById(id as number, signal),
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0,
  });
}

export function useCreateTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TagCreateRequest) => createTag(payload),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: queryKeys.tags.all });
      qc.setQueryData(queryKeys.tags.detail(created.id), created);
    },
  });
}

export function useUpdateTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: TagUpdateRequest }) =>
      updateTag(id, payload),
    onSuccess: (updated, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.tags.all });
      qc.setQueryData(queryKeys.tags.detail(variables.id), updated);
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}

export function useResetTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => resetTag(id),
    onSuccess: (reset, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.tags.all });
      qc.setQueryData(queryKeys.tags.detail(id), reset);
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}

export function useDeleteTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteTag(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.tags.all });
      qc.removeQueries({ queryKey: queryKeys.tags.detail(id) });
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}
