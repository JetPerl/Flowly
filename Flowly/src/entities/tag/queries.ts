import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  getIsOnline,
  isTempId,
  nextTempId,
  optimisticCreateTag,
  optimisticDeleteTag,
  optimisticResetTag,
  optimisticUpdateTag,
  runOutboxSync,
  useOutboxStore,
} from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import type { TagCreateRequest, TagDto, TagUpdateRequest } from '@/types/tag';
import {
  getTagById,
  getTags,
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
      const tempId = nextTempId();
      const optimistic = optimisticCreateTag(qc, payload, tempId);
      useOutboxStore.getState().enqueue({
        kind: 'tag:create',
        tempId,
        payload,
        label: `Новая метка: ${payload.name}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return optimistic;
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
      const updated = optimisticUpdateTag(qc, id, payload);
      useOutboxStore.getState().enqueue({
        kind: 'tag:update',
        targetId: id,
        payload,
        label: `Изменение метки${payload.name ? `: ${payload.name}` : ''}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return (
        updated ?? {
          id,
          name: payload.name ?? 'Метка',
          color: payload.color ?? null,
        }
      );
    },
  });
}

export function useResetTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<TagDto> => {
      const updated = optimisticResetTag(qc, id);
      useOutboxStore.getState().enqueue({
        kind: 'tag:reset',
        targetId: id,
        payload: null,
        label: 'Сброс метки',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return (
        updated ?? {
          id,
          name: 'Метка',
          color: null,
        }
      );
    },
  });
}

export function useDeleteTagMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      optimisticDeleteTag(qc, id);
      useOutboxStore.getState().enqueue({
        kind: 'tag:delete',
        targetId: id,
        payload: null,
        label: 'Удаление метки',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
    },
  });
}
