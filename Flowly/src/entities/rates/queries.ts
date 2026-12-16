import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import { getRates } from './api';

export function useRatesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.rates.all,
    queryFn: ({ signal }) => getRates(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

