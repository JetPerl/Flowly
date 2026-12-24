import { QueryClient } from '@tanstack/react-query';
import { getIsOnline } from '@/core/offline/networkMonitor';
import { isApiError } from '@/services/http/ApiError';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60_000;

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (!getIsOnline()) {
    return false;
  }
  if (isApiError(error)) {
    return error.retryable && failureCount < 2;
  }
  return failureCount < 1;
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: SEVEN_DAYS_MS,
        networkMode: 'offlineFirst',
        retry: shouldRetryQuery,
        refetchOnReconnect: true,
        refetchOnWindowFocus: false,
      },
      mutations: {
        networkMode: 'offlineFirst',
        retry: false,
      },
    },
  });
}

export const queryClient = createAppQueryClient();

export function clearQueryCache(): void {
  queryClient.clear();
}
