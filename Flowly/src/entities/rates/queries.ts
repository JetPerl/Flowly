import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import {
  getRateHistory,
  getRates,
  type RateHistoryPeriod,
} from './api';

export function useRatesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.rates.all,
    queryFn: ({ signal }) => getRates(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useRateHistoryQuery(
  from: string,
  to: string,
  period: RateHistoryPeriod,
  enabled = true,
) {
  const normalizedFrom = from.trim().toUpperCase();
  const normalizedTo = to.trim().toUpperCase();
  return useQuery({
    queryKey: queryKeys.rates.history(normalizedFrom, normalizedTo, period),
    queryFn: ({ signal }) =>
      getRateHistory(normalizedFrom, normalizedTo, period, signal),
    enabled:
      enabled && Boolean(normalizedFrom) && Boolean(normalizedTo),
    staleTime: 10 * 60_000,
  });
}

