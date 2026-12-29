import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import { isApiError } from '@/services/http';
import { syncCurrencyCatalogCache } from '@/utils/currency';
import {
  addConverterCurrency,
  addFavoriteCurrency,
  getConverterCurrencies,
  getCurrencies,
  getFavoriteCurrencies,
  removeConverterCurrency,
  removeFavoriteCurrency,
  reorderConverterCurrenciesApi,
} from './api';

export function useCurrenciesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.currencies.catalog(),
    queryFn: async ({ signal }) => {
      const items = await getCurrencies(signal);
      syncCurrencyCatalogCache(items);
      return items;
    },
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useFavoriteCurrenciesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.currencies.favorites(),
    queryFn: ({ signal }) => getFavoriteCurrencies(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useToggleFavoriteCurrencyMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ code, nextIsFavorite }: { code: string; nextIsFavorite: boolean }) => {
      return nextIsFavorite ? addFavoriteCurrency(code) : removeFavoriteCurrency(code);
    },
    onMutate: async ({ code, nextIsFavorite }) => {
      const key = queryKeys.currencies.favorites();
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<string[]>(key);
      const upper = code.trim().toUpperCase();
      const base = Array.isArray(previous) ? previous : ['EUR', 'USD'];
      const next = nextIsFavorite
        ? base.includes(upper)
          ? base
          : [...base, upper]
        : base.filter(item => item !== upper);
      queryClient.setQueryData<string[]>(key, next);
      return { previous };
    },
    onSuccess: serverList => {
      queryClient.setQueryData<string[]>(queryKeys.currencies.favorites(), serverList);
    },
    onError: (err, _variables, context) => {
      // Preserve optimistic state while offline; revert only on real server rejection
      if (isApiError(err) && err.kind !== 'network' && err.kind !== 'timeout') {
        if (context?.previous !== undefined) {
          queryClient.setQueryData<string[]>(queryKeys.currencies.favorites(), context.previous);
        }
      }
    },
  });
}

export function useConverterCurrenciesQuery(mainCurrency?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.converter.currencies(),
    queryFn: ({ signal }) => getConverterCurrencies(mainCurrency, signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useAddConverterCurrencyMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (code: string) => addConverterCurrency(code),
    onSuccess: serverList => {
      queryClient.setQueryData<string[]>(queryKeys.converter.currencies(), serverList);
    },
  });
}

export function useRemoveConverterCurrencyMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (code: string) => removeConverterCurrency(code),
    onSuccess: serverList => {
      queryClient.setQueryData<string[]>(queryKeys.converter.currencies(), serverList);
    },
  });
}

export function useReorderConverterCurrenciesMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (currencies: string[]) => reorderConverterCurrenciesApi(currencies),
    onSuccess: serverList => {
      queryClient.setQueryData<string[]>(queryKeys.converter.currencies(), serverList);
    },
  });
}

