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
  optimisticCreateAccount,
  optimisticDeleteAccount,
  optimisticReorderAccounts,
  optimisticUpdateAccount,
  useOutboxStore,
} from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import type {
  AccountCreateRequest,
  AccountResponse,
  AccountSortOrderItem,
  AccountUpdateRequest,
} from '@/types/account';
import {
  createAccount,
  deleteAccount,
  getAccountById,
  getAccounts,
  reorderAccounts,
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
    enabled: enabled && id !== null && Number.isFinite(id) && id > 0 && !isTempId(id),
  });
}

export function useCreateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AccountCreateRequest): Promise<AccountResponse> => {
      const enqueueLocal = () => {
        const tempId = nextTempId();
        const optimistic = optimisticCreateAccount(qc, payload, tempId);
        useOutboxStore.getState().enqueue({
          kind: 'account:create',
          tempId,
          payload,
          label: `Новый счёт: ${payload.name}`,
        });
        return optimistic;
      };

      if (!getIsOnline()) {
        return enqueueLocal();
      }
      try {
        return await createAccount(payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: created => {
      if (!isTempId(created.id)) {
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
        qc.setQueryData(queryKeys.accounts.detail(created.id), created);
      }
    },
  });
}

export function useUpdateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number;
      payload: AccountUpdateRequest;
    }): Promise<AccountResponse> => {
      const enqueueLocal = () => {
        const updated = optimisticUpdateAccount(qc, id, payload);
        useOutboxStore.getState().enqueue({
          kind: 'account:update',
          targetId: id,
          payload,
          label: `Изменение счёта${payload.name ? `: ${payload.name}` : ''}`,
        });
        return (
          updated ?? {
            id,
            name: payload.name ?? 'Счёт',
            currency: payload.currency ?? 'BYN',
            balance: payload.balance ?? 0,
            type: payload.type ?? 'CARD',
            color: payload.color ?? null,
            icon: payload.icon ?? null,
          }
        );
      };

      if (!getIsOnline() || isTempId(id)) {
        return enqueueLocal();
      }
      try {
        return await updateAccount(id, payload);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          return enqueueLocal();
        }
        throw err;
      }
    },
    onSuccess: (updated, variables) => {
      if (!isTempId(variables.id)) {
        qc.setQueryData(queryKeys.accounts.detail(variables.id), updated);
        if (getIsOnline()) {
          qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
          qc.invalidateQueries({ queryKey: queryKeys.operations.all });
        }
      }
    },
  });
}

export function useReorderAccountsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: AccountSortOrderItem[]): Promise<void> => {
      if (!Array.isArray(items) || items.length === 0) return;

      const snapshot = qc.getQueriesData<AccountResponse[] | AccountResponse | undefined>({
        queryKey: queryKeys.accounts.all,
      });

      optimisticReorderAccounts(qc, items);

      const enqueueLocal = () => {
        useOutboxStore.getState().enqueue({
          kind: 'account:reorder',
          payload: { items },
          label: 'Порядок счетов',
        });
      };

      if (!getIsOnline() || items.some(item => isTempId(item.id))) {
        enqueueLocal();
        return;
      }

      try {
        await reorderAccounts(items);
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
        .items.some(item => item.kind === 'account:reorder');
      if (getIsOnline() && !hasPendingReorder) {
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
      }
    },
  });
}

export function useDeleteAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const enqueueLocal = () => {
        optimisticDeleteAccount(qc, id);
        useOutboxStore.getState().enqueue({
          kind: 'account:delete',
          targetId: id,
          payload: null,
          label: 'Удаление счёта',
        });
      };

      if (!getIsOnline() || isTempId(id)) {
        enqueueLocal();
        return;
      }
      try {
        await deleteAccount(id);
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
        qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
        qc.removeQueries({ queryKey: queryKeys.accounts.detail(id) });
        qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      }
    },
  });
}
