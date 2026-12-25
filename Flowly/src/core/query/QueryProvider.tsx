import React, { useEffect, useRef, type ReactNode } from 'react';
import { AppState, DeviceEventEmitter, Platform, type AppStateStatus } from 'react-native';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import {
  getIsOnline,
  initNetworkMonitor,
  initTempIdGenerator,
  prefetchOfflineWarmData,
  runOutboxSync,
  useNetworkStore,
  useOutboxStore,
} from '@/core/offline';
import { AUTH_SESSION_EXPIRED_EVENT } from '@/services/http';
import { clearQueryCache, queryClient } from './queryClient';

export function QueryProvider({ children }: { children: ReactNode }) {
  const isOnline = useNetworkStore(s => s.isOnline);
  const wasOnlineRef = useRef(isOnline);

  useEffect(() => {
    void initTempIdGenerator();
    return initNetworkMonitor();
  }, []);

  // Automatically flush queued offline mutations when connectivity is restored
  useEffect(() => {
    const prev = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!prev && isOnline) {
      void runOutboxSync(queryClient).finally(() => {
        void prefetchOfflineWarmData(queryClient);
      });
    }
  }, [isOnline]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleAppStateChange = (status: AppStateStatus) => {
      const active = status === 'active';
      focusManager.setFocused(active);
      if (active && getIsOnline()) {
        void runOutboxSync(queryClient);
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    const retryInterval = setInterval(() => {
      if (AppState.currentState !== 'active' || !getIsOnline()) return;
      const hasPending = useOutboxStore.getState().items.some(it => it.status === 'pending');
      if (hasPending) {
        void runOutboxSync(queryClient);
      }
    }, 30_000);

    return () => {
      subscription.remove();
      clearInterval(retryInterval);
    };
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AUTH_SESSION_EXPIRED_EVENT, () => {
      clearQueryCache();
    });
    return () => {
      sub.remove();
    };
  }, []);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
