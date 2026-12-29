import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type QueryClient,
} from '@tanstack/react-query';
import type { OperationPageResponse } from '@/types/operation';

const CACHE_KEY_PREFIX = 'flowly_qcache_v1:';
const CACHE_SCHEMA_VERSION = 1;
const PERSIST_DEBOUNCE_MS = 500;
const MAX_PERSISTED_OPS_ITEMS = 5000;
const MAX_PERSISTED_INFINITE_PAGES = 50;

const PERSISTABLE_ROOT_KEYS = new Set([
  'user',
  'accounts',
  'rates',
  'currencies',
  'converter',
  'categories',
  'tags',
  'operations',
]);

interface PersistedEnvelope {
  version: number;
  userKey: string;
  savedAt: number;
  state: DehydratedState;
}

export function getQueryCacheStorageKey(userKey: string): string {
  return `${CACHE_KEY_PREFIX}${userKey}`;
}

function capOperationsData(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;

  // InfiniteData<OperationPageResponse>
  if ('pages' in data && Array.isArray((data as { pages: unknown[] }).pages)) {
    const inf = data as { pages: OperationPageResponse[]; pageParams: unknown[] };
    if (inf.pages.length <= MAX_PERSISTED_INFINITE_PAGES) {
      return data;
    }
    const cappedPages = inf.pages.slice(0, MAX_PERSISTED_INFINITE_PAGES);
    const cappedParams = Array.isArray(inf.pageParams)
      ? inf.pageParams.slice(0, MAX_PERSISTED_INFINITE_PAGES)
      : [];
    return {
      ...inf,
      pages: cappedPages,
      pageParams: cappedParams,
    };
  }

  // OperationPageResponse
  if ('items' in data && Array.isArray((data as OperationPageResponse).items)) {
    const page = data as OperationPageResponse;
    if (page.items.length <= MAX_PERSISTED_OPS_ITEMS) {
      return data;
    }
    return {
      ...page,
      items: page.items.slice(0, MAX_PERSISTED_OPS_ITEMS),
      pageInfo: {
        ...page.pageInfo,
        displayed: MAX_PERSISTED_OPS_ITEMS,
        hasNext: true,
      },
    };
  }

  return data;
}

export function buildPersistedQueryState(queryClient: QueryClient): DehydratedState {
  const dehydrated = dehydrate(queryClient, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: query => {
      if (query.state.data === undefined) return false;
      const rootKey = query.queryKey?.[0];
      return typeof rootKey === 'string' && PERSISTABLE_ROOT_KEYS.has(rootKey);
    },
  });

  const queries = dehydrated.queries.map(q => {
    const normalizedData =
      q.queryKey?.[0] === 'operations' ? capOperationsData(q.state.data) : q.state.data;
    return {
      ...q,
      state: {
        ...q.state,
        status: 'success' as const,
        error: null,
        fetchStatus: 'idle' as const,
        data: normalizedData,
      },
    };
  });

  return {
    mutations: [],
    queries,
  };
}

export async function persistQueryCacheNow(
  queryClient: QueryClient,
  userKey: string,
): Promise<void> {
  if (!userKey) return;
  try {
    const state = buildPersistedQueryState(queryClient);
    if (state.queries.length === 0) {
      return;
    }
    const envelope: PersistedEnvelope = {
      version: CACHE_SCHEMA_VERSION,
      userKey,
      savedAt: Date.now(),
      state,
    };
    await AsyncStorage.setItem(getQueryCacheStorageKey(userKey), JSON.stringify(envelope));
  } catch {
    // Non-fatal persistence error (e.g. quota exceeded)
  }
}

export async function hydrateQueryCacheForUser(
  queryClient: QueryClient,
  userKey: string,
): Promise<{ hydrated: boolean; savedAt: number | null }> {
  if (!userKey) return { hydrated: false, savedAt: null };
  try {
    const raw = await AsyncStorage.getItem(getQueryCacheStorageKey(userKey));
    if (!raw) return { hydrated: false, savedAt: null };
    const envelope = JSON.parse(raw) as Partial<PersistedEnvelope>;
    if (
      envelope?.version !== CACHE_SCHEMA_VERSION ||
      envelope?.userKey !== userKey ||
      !envelope?.state ||
      !Array.isArray(envelope.state.queries)
    ) {
      return { hydrated: false, savedAt: null };
    }
    const normalizedState: DehydratedState = {
      mutations: [],
      queries: envelope.state.queries.map(q =>
        q.state?.data !== undefined
          ? {
              ...q,
              state: {
                ...q.state,
                status: 'success' as const,
                error: null,
                fetchStatus: 'idle' as const,
              },
            }
          : q,
      ),
    };
    hydrate(queryClient, normalizedState);
    return {
      hydrated: normalizedState.queries.length > 0,
      savedAt: typeof envelope.savedAt === 'number' ? envelope.savedAt : null,
    };
  } catch {
    return { hydrated: false, savedAt: null };
  }
}

export function subscribeQueryCachePersistence(
  queryClient: QueryClient,
  userKey: string,
): () => void {
  if (!userKey) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedulePersist = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void persistQueryCacheNow(queryClient, userKey);
    }, PERSIST_DEBOUNCE_MS);
  };

  const unsubscribeCache = queryClient.getQueryCache().subscribe(event => {
    if (
      event.type === 'updated' &&
      event.query.state.data !== undefined &&
      typeof event.query.queryKey?.[0] === 'string' &&
      PERSISTABLE_ROOT_KEYS.has(event.query.queryKey[0])
    ) {
      schedulePersist();
    }
  });

  const appStateSub =
    Platform.OS === 'web'
      ? null
      : AppState.addEventListener('change', (status: AppStateStatus) => {
          if (status === 'background' || status === 'inactive') {
            if (timer) {
              clearTimeout(timer);
              timer = null;
            }
            void persistQueryCacheNow(queryClient, userKey);
          }
        });

  return () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    unsubscribeCache();
    appStateSub?.remove();
  };
}

export async function clearPersistedQueryCache(userKey: string | null): Promise<void> {
  if (!userKey) return;
  try {
    await AsyncStorage.removeItem(getQueryCacheStorageKey(userKey));
  } catch {
    // Non-fatal
  }
}

