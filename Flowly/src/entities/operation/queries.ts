import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getIsOnline,
  isLocalFileUri,
  isTempId,
  nextTempId,
  optimisticCreateOperation,
  optimisticDeleteOperation,
  optimisticPatchOperation,
  runOutboxSync,
  useOutboxStore,
} from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  OperationCreateRequest,
  OperationPatchRequest,
  OperationResponse,
} from '@/types/operation';
import {
  getOperationById,
  getOperations,
  type GetOperationsParams,
} from './api';

export function useOperationsQuery(params: GetOperationsParams = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.operations.list(params),
    queryFn: ({ signal }) => getOperations(params, signal),
    enabled,
    staleTime: 30_000,
  });
}

export function useOperationsInfiniteQuery(
  params: Omit<GetOperationsParams, 'cursor'> = {},
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.operations.infinite(params),
    queryFn: ({ pageParam, signal }) =>
      getOperations(
        {
          ...params,
          cursor: pageParam ?? undefined,
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage =>
      lastPage.pageInfo?.hasNext ? lastPage.pageInfo.nextCursor ?? undefined : undefined,
    enabled,
    staleTime: 30_000,
  });
}

export function useOperationQuery(id: number | string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.operations.detail(id ?? ''),
    queryFn: ({ signal }) => getOperationById(id as number | string, signal),
    enabled:
      enabled &&
      id !== null &&
      String(id).trim().length > 0 &&
      !isTempId(id),
  });
}

export function useCreateOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: OperationCreateRequest): Promise<OperationResponse> => {
      const localPhotoUri = isLocalFileUri(payload.photoUrl) ? payload.photoUrl : null;
      const tempId = nextTempId();
      const optimistic = optimisticCreateOperation(qc, payload, tempId);
      useOutboxStore.getState().enqueue({
        kind: 'operation:create',
        tempId,
        payload: localPhotoUri ? { ...payload, photoUrl: null } : payload,
        localPhotoUri,
        label: `Операция ${payload.amount} ${payload.currency}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return optimistic;
    },
  });
}

export function usePatchOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number | string;
      payload: OperationPatchRequest;
    }): Promise<OperationResponse | null> => {
      const numericId = Number(id);
      const localPhotoUri = isLocalFileUri(payload.photoUrl) ? payload.photoUrl : null;
      const updated = optimisticPatchOperation(qc, numericId, payload);
      useOutboxStore.getState().enqueue({
        kind: 'operation:patch',
        targetId: numericId,
        payload: localPhotoUri ? { ...payload, photoUrl: null } : payload,
        ...(localPhotoUri ? { localPhotoUri } : {}),
        label: 'Изменение операции',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return updated;
    },
  });
}

export function useDeleteOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number | string): Promise<void> => {
      const numericId = Number(id);
      optimisticDeleteOperation(qc, numericId);
      useOutboxStore.getState().enqueue({
        kind: 'operation:delete',
        targetId: numericId,
        payload: null,
        label: 'Удаление операции',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
    },
  });
}
