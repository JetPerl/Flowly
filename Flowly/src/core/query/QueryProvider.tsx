import React, { useEffect, type ReactNode } from 'react';
import { AppState, DeviceEventEmitter, Platform, type AppStateStatus } from 'react-native';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { AUTH_SESSION_EXPIRED_EVENT } from '@/services/http';
import { clearQueryCache, queryClient } from './queryClient';

export function QueryProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleAppStateChange = (status: AppStateStatus) => {
      focusManager.setFocused(status === 'active');
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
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

