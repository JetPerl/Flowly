import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  OperationCreateRequest,
  OperationPatchRequest,
} from '@/types/operation';
import {
  createOperation,
  deleteOperation,
  getOperationById,
  getOperations,
  patchOperation,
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
    enabled: enabled && id !== null && String(id).trim().length > 0,
  });
}

export function useCreateOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: OperationCreateRequest) => createOperation(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
    },
  });
}

export function usePatchOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number | string; payload: OperationPatchRequest }) =>
      patchOperation(id, payload),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      qc.invalidateQueries({ queryKey: queryKeys.operations.detail(variables.id) });
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
    },
  });
}

export function useDeleteOperationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number | string) => deleteOperation(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      qc.removeQueries({ queryKey: queryKeys.operations.detail(id) });
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
    },
  });
}

