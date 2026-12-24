import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  getIsOnline,
  isOfflineOrNetworkError,
  isTempId,
  nextTempId,
  optimisticCreateTag,
  optimisticDeleteTag,
  optimisticResetTag,
  optimisticUpdateTag,
  useOutboxStore,
} from '@/core/offline';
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
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.tags.list(includeHidden),
    queryFn: ({ signal }) => getTags(includeHidden, signal),
    enabled,
    staleTime: 2 * 60_000,
    placeholderData: previousData => {
      if (previousData && previousData.length > 0) {
        return previousData;
      }
      const alt = qc.getQueryData<TagDto[]>(queryKeys.tags.list(!includeHidden));
      if (Array.isArray(alt) && alt.length > 0) {
        return alt;
      }
      return previousData;
    },
  });
}

export function useTagQuery(id: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tags.detail(id ?? 0),
    queryFn: ({ signal }) => getTagById(id as number, signal),
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0 && !isTempId(id),
  });
}

export function useCreateTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: TagCreateRequest): Promise<TagDto> => {
      const enqueueLocal = () => {
        const tempId = nextTempId();
        const optimistic = optimisticCreateTag(qc, payload, tempId);
        useOutboxStore.getState().enqueue({
          kind: 'tag:create',
          tempId,
          payload,
          label: `Новая метка: ${payload.name}`,
        });
        return optimistic;
      };

      if (!getIsOnline()) {
        return enqueueLocal();
      }
      try {
        return await createTag(payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: created => {
      if (!isTempId(created.id)) {
        qc.invalidateQueries({ queryKey: queryKeys.tags.all });
        qc.setQueryData(queryKeys.tags.detail(created.id), created);
      }
    },
  });
}

export function useUpdateTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number;
      payload: TagUpdateRequest;
    }): Promise<TagDto> => {
      const enqueueLocal = () => {
        const updated = optimisticUpdateTag(qc, id, payload);
        useOutboxStore.getState().enqueue({
          kind: 'tag:update',
          targetId: id,
          payload,
          label: `Изменение метки${payload.name ? `: ${payload.name}` : ''}`,
        });
        return (
          updated ?? {
            id,
            name: payload.name ?? 'Метка',
            color: payload.color ?? null,
          }
        );
      };

      if (!getIsOnline() || isTempId(id)) {
        return enqueueLocal();
      }
      try {
        return await updateTag(id, payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (updated, variables) => {
      if (!isTempId(variables.id)) {
        qc.setQueryData(queryKeys.tags.detail(variables.id), updated);
        if (getIsOnline()) {
          qc.invalidateQueries({ queryKey: queryKeys.tags.all });
          qc.invalidateQueries({ queryKey: queryKeys.operations.all });
        }
      }
    },
  });
}

export function useResetTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<TagDto> => {
      const enqueueLocal = () => {
        const updated = optimisticResetTag(qc, id);
        useOutboxStore.getState().enqueue({
          kind: 'tag:reset',
          targetId: id,
          payload: null,
          label: 'Сброс метки',
        });
        return (
          updated ?? {
            id,
            name: 'Метка',
            color: null,
          }
        );
      };

      if (!getIsOnline() || isTempId(id)) {
        return enqueueLocal();
      }
      try {
        return await resetTag(id);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (reset, id) => {
      if (!isTempId(id) && getIsOnline()) {
        qc.invalidateQueries({ queryKey: queryKeys.tags.all });
        qc.setQueryData(queryKeys.tags.detail(id), reset);
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      }
    },
  });
}

export function useDeleteTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const enqueueLocal = () => {
        optimisticDeleteTag(qc, id);
        useOutboxStore.getState().enqueue({
          kind: 'tag:delete',
          targetId: id,
          payload: null,
          label: 'Удаление метки',
        });
      };

      if (!getIsOnline() || isTempId(id)) {
        enqueueLocal();
        return;
      }
      try {
        await deleteTag(id);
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
        qc.invalidateQueries({ queryKey: queryKeys.tags.all });
        qc.removeQueries({ queryKey: queryKeys.tags.detail(id) });
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      }
    },
  });
}
