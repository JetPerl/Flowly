import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  AccountCreateRequest,
  AccountResponse,
  AccountUpdateRequest,
} from '@/types/account';
import {
  createAccount,
  deleteAccount,
  getAccountById,
  getAccounts,
  updateAccount,
} from './api';

export function findFreshestCachedAccount(
  queryClient: QueryClient,
  id: number,
): AccountResponse | null {
  let best: AccountResponse | null = null;
  let bestScore = -1;

  const queries = queryClient.getQueryCache().findAll({
    queryKey: queryKeys.accounts.all,
  });

  for (const query of queries) {
    const data = query.state.data;
    if (!data) continue;

    let match: AccountResponse | null = null;
    if (Array.isArray(data)) {
      match = (data as AccountResponse[]).find(a => a.id === id) ?? null;
    } else if (
      typeof data === 'object' &&
      'id' in (data as Record<string, unknown>) &&
      (data as AccountResponse).id === id
    ) {
      match = data as AccountResponse;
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

export function useAccountsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.accounts.all,
    queryFn: ({ signal }) => getAccounts(signal),
    enabled,
    staleTime: 30_000,
  });
}

export function useAccountQuery(id: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.accounts.detail(id ?? 0),
    queryFn: ({ signal }) => getAccountById(id as number, signal),
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0,
  });
}

export function useCreateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AccountCreateRequest) => createAccount(payload),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      qc.setQueryData(queryKeys.accounts.detail(created.id), created);
    },
  });
}

export function useUpdateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AccountUpdateRequest }) =>
      updateAccount(id, payload),
    onSuccess: (updated, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      qc.setQueryData(queryKeys.accounts.detail(variables.id), updated);
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}

export function useDeleteAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteAccount(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      qc.removeQueries({ queryKey: queryKeys.accounts.detail(id) });
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
    },
  });
}
