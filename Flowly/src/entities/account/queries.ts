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
  optimisticCreateAccount,
  optimisticDeleteAccount,
  optimisticReorderAccounts,
  optimisticUpdateAccount,
  runOutboxSync,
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
  getAccountById,
  getAccounts,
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
      const tempId = nextTempId();
      const optimistic = optimisticCreateAccount(qc, payload, tempId);
      useOutboxStore.getState().enqueue({
        kind: 'account:create',
        tempId,
        payload,
        label: `Новый счёт: ${payload.name}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
      return optimistic;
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
      const updated = optimisticUpdateAccount(qc, id, payload);
      useOutboxStore.getState().enqueue({
        kind: 'account:update',
        targetId: id,
        payload,
        label: `Изменение счёта${payload.name ? `: ${payload.name}` : ''}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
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
    },
  });
}

export function useReorderAccountsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: AccountSortOrderItem[]): Promise<void> => {
      if (!Array.isArray(items) || items.length === 0) return;

      optimisticReorderAccounts(qc, items);
      useOutboxStore.getState().enqueue({
        kind: 'account:reorder',
        payload: { items },
        label: 'Порядок счетов',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
    },
  });
}

export function useDeleteAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      optimisticDeleteAccount(qc, id);
      useOutboxStore.getState().enqueue({
        kind: 'account:delete',
        targetId: id,
        payload: null,
        label: 'Удаление счёта',
      });
      if (getIsOnline()) {
        void runOutboxSync(qc);
      }
    },
  });
}
