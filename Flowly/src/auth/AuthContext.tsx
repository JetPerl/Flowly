import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DeviceEventEmitter } from 'react-native';
import { clearQueryCache, queryClient, queryKeys } from '@/core/query';
import {
  AUTH_SESSION_EXPIRED_EVENT,
  clearSessionTokens,
  getAuthToken,
  getRefreshToken,
  isApiError,
} from '@/services/http';
import { loginUser, logoutUser, registerUser } from '@/api/auth.api';
import { fetchCurrentUser, updateCurrentUser } from '@/entities/user/api';
import type { LoginRequest, RegisterRequest, UserProfile } from '@/types/auth';

type AuthContextValue = {
  isAuthenticated: boolean;
  initializing: boolean;
  user: UserProfile | null;
  login: (payload: LoginRequest) => Promise<void>;
  register: (payload: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  updateBaseCurrency: (currency: string) => Promise<UserProfile | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const profile = await fetchCurrentUser();
      setUser(profile);
      setIsAuthenticated(true);
      queryClient.setQueryData(queryKeys.user.me(), profile);
      return profile;
    } catch (err: unknown) {
      if (isApiError(err) && (err.kind === 'unauthorized' || err.kind === 'forbidden')) {
        await clearSessionTokens(false);
        clearQueryCache();
        setUser(null);
        setIsAuthenticated(false);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [access, refresh] = await Promise.all([getAuthToken(), getRefreshToken()]);
        if (!access && !refresh) {
          if (active) {
            setIsAuthenticated(false);
            setUser(null);
          }
          return;
        }
        if (active) {
          setIsAuthenticated(Boolean(access || refresh));
        }
        await refreshProfile();
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [refreshProfile]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AUTH_SESSION_EXPIRED_EVENT, () => {
      clearQueryCache();
      setIsAuthenticated(false);
      setUser(null);
    });
    return () => sub.remove();
  }, []);

  const login = useCallback(
    async (payload: LoginRequest) => {
      const res = await loginUser(payload);
      setUser({
        id: res.userId,
        email: res.email,
        baseCurrency: 'BYN',
        createdAt: new Date().toISOString(),
      });
      setIsAuthenticated(true);
      await refreshProfile();
    },
    [refreshProfile],
  );

  const register = useCallback(
    async (payload: RegisterRequest) => {
      const res = await registerUser(payload);
      setUser({
        id: res.userId,
        email: res.email,
        baseCurrency: 'BYN',
        createdAt: new Date().toISOString(),
      });
      setIsAuthenticated(true);
      await refreshProfile();
    },
    [refreshProfile],
  );

  const logout = useCallback(async () => {
    await logoutUser();
    clearQueryCache();
    setUser(null);
    setIsAuthenticated(false);
  }, []);

  const updateBaseCurrency = useCallback(async (currency: string): Promise<UserProfile | null> => {
    const normalized = currency.trim().toUpperCase();
    const updated = await updateCurrentUser({ baseCurrency: normalized });
    setUser(updated);
    queryClient.setQueryData(queryKeys.user.me(), updated);
    return updated;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated,
      initializing,
      user,
      login,
      register,
      logout,
      refreshProfile,
      updateBaseCurrency,
    }),
    [
      initializing,
      isAuthenticated,
      login,
      logout,
      refreshProfile,
      register,
      updateBaseCurrency,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
