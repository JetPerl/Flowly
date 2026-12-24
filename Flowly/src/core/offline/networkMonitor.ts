import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

export interface NetworkState {
  isOnline: boolean;
  lastSyncedAt: number | null;
  setOnline: (online: boolean) => void;
  markSynced: (ts?: number) => void;
}

export const useNetworkStore = create<NetworkState>(set => ({
  isOnline: true,
  lastSyncedAt: null,
  setOnline: (online: boolean) =>
    set(state => (state.isOnline === online ? state : { isOnline: online })),
  markSynced: (ts?: number) => set({ lastSyncedAt: ts ?? Date.now() }),
}));

export function getIsOnline(): boolean {
  return useNetworkStore.getState().isOnline;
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

