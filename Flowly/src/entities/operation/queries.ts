import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getIsOnline,
  isLocalFileUri,
  isOfflineOrNetworkError,
  isTempId,
  nextTempId,
  optimisticCreateOperation,
  optimisticDeleteOperation,
  optimisticPatchOperation,
  useOutboxStore,
} from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  OperationCreateRequest,
  OperationPatchRequest,
  OperationResponse,
} from '@/types/operation';
import {
  createOperation,
  deleteOperation,
  getOperationById,
  getOperations,
  patchOperation,
  type GetOperationsParams,
} from './api';

function hasPendingTempRefInCreate(payload: OperationCreateRequest): boolean {
  if (isTempId(payload.accountId)) return true;
  if (isTempId(payload.relatedAccountId)) return true;
  if (isTempId(payload.categoryId)) return true;
  if (Array.isArray(payload.tagIds) && payload.tagIds.some(isTempId)) return true;
  return false;
}

function hasPendingTempRefInPatch(
  id: number | string,
  payload: OperationPatchRequest,
): boolean {
  if (isTempId(id)) return true;
  if (isTempId(payload.accountId)) return true;
  if (isTempId(payload.relatedAccountId)) return true;
  if (isTempId(payload.categoryId)) return true;
  if (Array.isArray(payload.tagIds) && payload.tagIds.some(isTempId)) return true;
  return false;
}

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
      const enqueueLocal = () => {
        const tempId = nextTempId();
        const optimistic = optimisticCreateOperation(qc, payload, tempId);
        useOutboxStore.getState().enqueue({
          kind: 'operation:create',
          tempId,
          payload: localPhotoUri ? { ...payload, photoUrl: null } : payload,
          localPhotoUri,
          label: `Операция ${payload.amount} ${payload.currency}`,
        });
        return optimistic;
      };

      if (!getIsOnline() || localPhotoUri || hasPendingTempRefInCreate(payload)) {
        return enqueueLocal();
      }
      try {
        return await createOperation(payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: created => {
      if (!isTempId(created.id) && getIsOnline()) {
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      }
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
      const enqueueLocal = () => {
        const updated = optimisticPatchOperation(qc, numericId, payload);
        useOutboxStore.getState().enqueue({
          kind: 'operation:patch',
          targetId: numericId,
          payload: localPhotoUri ? { ...payload, photoUrl: null } : payload,
          ...(localPhotoUri ? { localPhotoUri } : {}),
          label: 'Изменение операции',
        });
        return updated;
      };

      if (!getIsOnline() || localPhotoUri || hasPendingTempRefInPatch(id, payload)) {
        return enqueueLocal();
      }
      try {
        return await patchOperation(id, payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (_data, variables) => {
      if (!isTempId(variables.id) && getIsOnline()) {
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
        qc.invalidateQueries({ queryKey: queryKeys.operations.detail(variables.id) });
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      }
    },
  });
}

export function useDeleteOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number | string): Promise<void> => {
      const numericId = Number(id);
      const enqueueLocal = () => {
        optimisticDeleteOperation(qc, numericId);
        useOutboxStore.getState().enqueue({
          kind: 'operation:delete',
          targetId: numericId,
          payload: null,
          label: 'Удаление операции',
        });
      };

      if (!getIsOnline() || isTempId(id)) {
        enqueueLocal();
        return;
      }
      try {
        await deleteOperation(id);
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
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
        qc.removeQueries({ queryKey: queryKeys.operations.detail(id) });
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      }
    },
  });
}
