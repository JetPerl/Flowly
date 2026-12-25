import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

export interface NetworkState {
  isOnline: boolean;
  isServerReachable: boolean;
  lastSyncedAt: number | null;
  setOnline: (online: boolean) => void;
  setServerReachable: (reachable: boolean) => void;
  markSynced: (ts?: number) => void;
}

export const useNetworkStore = create<NetworkState>(set => ({
  isOnline: true,
  isServerReachable: true,
  lastSyncedAt: null,
  setOnline: (online: boolean) =>
    set(state =>
      state.isOnline === online && (online || !state.isServerReachable)
        ? state
        : {
            isOnline: online,
            isServerReachable: online ? state.isServerReachable : false,
          },
    ),
  setServerReachable: (reachable: boolean) =>
    set(state =>
      state.isServerReachable === reachable ? state : { isServerReachable: reachable },
    ),
  markSynced: (ts?: number) => set({ lastSyncedAt: ts ?? Date.now() }),
}));

export function getIsOnline(): boolean {
  return useNetworkStore.getState().isOnline;
}

export function getIsServerReachable(): boolean {
  const state = useNetworkStore.getState();
  return state.isOnline && state.isServerReachable;
}

type ExpoNetworkStateLike = {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
};

type ExpoNetworkModule = {
  getNetworkStateAsync: () => Promise<ExpoNetworkStateLike>;
  addNetworkStateListener: (
    listener: (state: ExpoNetworkStateLike) => void,
  ) => { remove: () => void };
};

function resolveExpoNetwork(): ExpoNetworkModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-network') as Partial<ExpoNetworkModule>;
    if (
      typeof mod?.getNetworkStateAsync === 'function' &&
      typeof mod?.addNetworkStateListener === 'function'
    ) {
      return mod as ExpoNetworkModule;
    }
    return null;
  } catch {
    return null;
  }
}

export function deriveIsOnline(state: ExpoNetworkStateLike | null | undefined): boolean {
  if (!state) return true;
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

function applyNetworkState(online: boolean): void {
  useNetworkStore.getState().setOnline(online);
  onlineManager.setOnline(online);
}

export async function checkConnectivityNow(): Promise<boolean> {
  const network = resolveExpoNetwork();
  if (!network) {
    return getIsOnline();
  }
  try {
    const state = await network.getNetworkStateAsync();
    const online = deriveIsOnline(state);
    applyNetworkState(online);
    return online;
  } catch {
    return getIsOnline();
  }
}

export async function probeServerReachability(timeoutMs = 2500): Promise<boolean> {
  const online = await checkConnectivityNow();
  if (!online) {
    useNetworkStore.getState().setServerReachable(false);
    return false;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    if (controller && timeoutMs > 0) {
      timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { API_BASE_URL, API_PREFIX } = require('@/api/config') as {
      API_BASE_URL: string;
      API_PREFIX: string;
    };
    await fetch(`${API_BASE_URL}${API_PREFIX}/rates`, {
      method: 'HEAD',
      ...(controller ? { signal: controller.signal } : {}),
    });
    useNetworkStore.getState().setServerReachable(true);
    return true;
  } catch {
    useNetworkStore.getState().setServerReachable(false);
    return false;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

export function initNetworkMonitor(): () => void {
  const network = resolveExpoNetwork();
  if (!network) {
    return () => {};
  }

  let active = true;
  network
    .getNetworkStateAsync()
    .then(state => {
      if (!active) return;
      applyNetworkState(deriveIsOnline(state));
    })
    .catch(() => {
      // Keep optimistic default if OS probe fails
    });

  const subscription = network.addNetworkStateListener(state => {
    if (!active) return;
    applyNetworkState(deriveIsOnline(state));
  });

  return () => {
    active = false;
    subscription?.remove?.();
  };
}

