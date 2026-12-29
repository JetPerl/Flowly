import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import { getAccounts } from '@/entities/account/api';
import { getCategories } from '@/entities/category/api';
import {
  getConverterCurrencies,
  getCurrencies,
  getFavoriteCurrencies,
} from '@/entities/currency/api';
import { getOperations } from '@/entities/operation/api';
import { getRates } from '@/entities/rates/api';
import { getTags } from '@/entities/tag/api';
import { syncCurrencyCatalogCache } from '@/utils/currency';
import type { UserProfile } from '@/types/auth';
import type { OperationPageResponse } from '@/types/operation';
import { cacheRemoteMedia } from './mediaCache';
import { getIsOnline } from './networkMonitor';
import { useOutboxStore } from './outboxStore';
import { persistQueryCacheNow } from './queryPersistence';

const WARM_THROTTLE_MS = 30_000;
const WARM_STALE_TIME_MS = 2 * 60_000;
const WARM_OPERATIONS_PAGE_SIZE = 100;
const MAX_WARM_OPERATION_PAGES = 50;

let inFlightWarm: Promise<void> | null = null;
let lastWarmAt = 0;

async function drainRemainingOperationPages(queryClient: QueryClient): Promise<void> {
  const opsKey = queryKeys.operations.infinite({ limit: WARM_OPERATIONS_PAGE_SIZE });
  const seenCursors = new Set<string>();

  for (;;) {
    if (!getIsOnline()) {
      return;
    }
    const cached = queryClient.getQueryData<InfiniteData<OperationPageResponse, string | null>>(
      opsKey,
    );
    if (!cached || !Array.isArray(cached.pages) || cached.pages.length === 0) {
      return;
    }
    if (cached.pages.length >= MAX_WARM_OPERATION_PAGES) {
      return;
    }

    const lastPage = cached.pages[cached.pages.length - 1];
    const nextCursor = lastPage?.pageInfo?.hasNext ? lastPage.pageInfo.nextCursor : null;
    if (!nextCursor || seenCursors.has(nextCursor)) {
      return;
    }
    seenCursors.add(nextCursor);

    let fetchedPage: OperationPageResponse;
    try {
      fetchedPage = await getOperations({
        limit: WARM_OPERATIONS_PAGE_SIZE,
        cursor: nextCursor,
      });
    } catch {
      return;
    }

    queryClient.setQueryData<InfiniteData<OperationPageResponse, string | null>>(
      opsKey,
      current => {
        if (!current || !Array.isArray(current.pages)) {
          return {
            pages: [fetchedPage],
            pageParams: [nextCursor],
          };
        }
        const existingParams = Array.isArray(current.pageParams) ? current.pageParams : [];
        if (existingParams.includes(nextCursor)) {
          return current;
        }
        return {
          pages: [...current.pages, fetchedPage],
          pageParams: [...existingParams, nextCursor],
        };
      },
    );
  }
}

/**
 * Warms all datasets needed for offline browsing and editing (accounts, rates,
 * category flat/tree variants with and without hidden items, tags, and all
 * operations pages) so every screen and modal opens instantaneously without Wi-Fi.
 */
export function prefetchOfflineWarmData(
  queryClient: QueryClient,
  force = false,
  userKey?: string | null,
): Promise<void> {
  if (!getIsOnline()) {
    return Promise.resolve();
  }
  if (inFlightWarm) {
    return inFlightWarm;
  }
  const now = Date.now();
  if (!force && lastWarmAt > 0 && now - lastWarmAt < WARM_THROTTLE_MS) {
    return Promise.resolve();
  }

  lastWarmAt = now;
  inFlightWarm = Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.accounts.all,
      queryFn: ({ signal }) => getAccounts(signal),
      staleTime: WARM_STALE_TIME_MS,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.rates.all,
      queryFn: ({ signal }) => getRates(signal),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.currencies.catalog(),
      queryFn: async ({ signal }) => {
        const items = await getCurrencies(signal);
        syncCurrencyCatalogCache(items);
        return items;
      },
      staleTime: 60 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.currencies.favorites(),
      queryFn: ({ signal }) => getFavoriteCurrencies(signal),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.converter.currencies(),
      queryFn: ({ signal }) => getConverterCurrencies(undefined, signal),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.byType('EXPENSE'),
      queryFn: ({ signal }) => getCategories('EXPENSE', signal),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.byType('INCOME'),
      queryFn: ({ signal }) => getCategories('INCOME', signal),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.list({
        type: 'EXPENSE',
        includeHidden: false,
        asTree: true,
      }),
      queryFn: ({ signal }) =>
        getCategories('EXPENSE', signal, { includeHidden: false, asTree: true }),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.list({
        type: 'INCOME',
        includeHidden: false,
        asTree: true,
      }),
      queryFn: ({ signal }) =>
        getCategories('INCOME', signal, { includeHidden: false, asTree: true }),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.list({
        type: 'EXPENSE',
        includeHidden: true,
        asTree: true,
      }),
      queryFn: ({ signal }) =>
        getCategories('EXPENSE', signal, { includeHidden: true, asTree: true }),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories.list({
        type: 'INCOME',
        includeHidden: true,
        asTree: true,
      }),
      queryFn: ({ signal }) =>
        getCategories('INCOME', signal, { includeHidden: true, asTree: true }),
      staleTime: 5 * 60_000,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.tags.list(false),
      queryFn: ({ signal }) => getTags(false, signal),
      staleTime: WARM_STALE_TIME_MS,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.tags.list(true),
      queryFn: ({ signal }) => getTags(true, signal),
      staleTime: WARM_STALE_TIME_MS,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.operations.list({ limit: 200 }),
      queryFn: ({ signal }) => getOperations({ limit: 200 }, signal),
      staleTime: WARM_STALE_TIME_MS,
    }),
    queryClient.prefetchInfiniteQuery<
      OperationPageResponse,
      Error,
      OperationPageResponse,
      ReturnType<typeof queryKeys.operations.infinite>,
      string | null
    >({
      queryKey: queryKeys.operations.infinite({ limit: WARM_OPERATIONS_PAGE_SIZE }),
      queryFn: ({ pageParam, signal }) =>
        getOperations(
          { limit: WARM_OPERATIONS_PAGE_SIZE, cursor: pageParam ?? undefined },
          signal,
        ),
      initialPageParam: null,
      getNextPageParam: lastPage =>
        lastPage.pageInfo?.hasNext ? lastPage.pageInfo.nextCursor ?? undefined : undefined,
      pages: MAX_WARM_OPERATION_PAGES,
      staleTime: WARM_STALE_TIME_MS,
    }),
  ])
    .then(() => drainRemainingOperationPages(queryClient))
    .then(async () => {
      const resolvedUserKey = userKey ?? useOutboxStore.getState().userKey;
      if (resolvedUserKey) {
        await persistQueryCacheNow(queryClient, resolvedUserKey);
      }
      // Warm remote avatar and recent receipt photos into disk cache (max 40, concurrency 3)
      if (!getIsOnline()) return;
      const urls = new Set<string>();
      const profile = queryClient.getQueryData<UserProfile>(queryKeys.user.me());
      if (profile?.avatarUrl && typeof profile.avatarUrl === 'string') {
        urls.add(profile.avatarUrl);
      }
      const opsList = queryClient.getQueryData<OperationPageResponse>(
        queryKeys.operations.list({ limit: 200 }),
      );
      for (const op of opsList?.items ?? []) {
        if (urls.size >= 40) break;
        if (op?.photoUrl && typeof op.photoUrl === 'string') {
          urls.add(op.photoUrl);
        }
      }
      const queue = Array.from(urls);
      if (queue.length > 0) {
        const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
          while (queue.length > 0 && getIsOnline()) {
            const nextUrl = queue.shift();
            if (!nextUrl) break;
            await cacheRemoteMedia(nextUrl);
          }
        });
        void Promise.allSettled(workers);
      }
    })
    .finally(() => {
      inFlightWarm = null;
    });

  return inFlightWarm;
}
