import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type { UserProfile } from '@/types/auth';
import { fetchCurrentUser, updateCurrentUser } from './api';

export function useCurrentUserQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.user.me(),
    queryFn: ({ signal }) => fetchCurrentUser(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useUpdateBaseCurrencyMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (currency: string) =>
      updateCurrentUser({ baseCurrency: currency.trim().toUpperCase() }),
    onMutate: async (currency: string) => {
      const normalized = currency.trim().toUpperCase();
      await qc.cancelQueries({ queryKey: queryKeys.user.me() });
      const previous = qc.getQueryData<UserProfile>(queryKeys.user.me());
      if (previous) {
        qc.setQueryData<UserProfile>(queryKeys.user.me(), {
          ...previous,
          baseCurrency: normalized,
        });
      }
      return { previous };
    },
    onError: (_err, _currency, context) => {
      if (context?.previous) {
        qc.setQueryData(queryKeys.user.me(), context.previous);
      }
    },
    onSuccess: updated => {
      qc.setQueryData(queryKeys.user.me(), updated);
    },
  });
}

