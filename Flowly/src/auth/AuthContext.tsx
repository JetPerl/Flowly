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
  getUserFacingErrorMessage,
  isApiError,
} from '@/services/http';
import {
  changeUserPassword,
  deleteCurrentUserAccount,
  loginUser,
  logoutAllUserSessions,
  logoutUser,
  registerUser,
} from '@/api/auth.api';
import { fetchCurrentUser, updateCurrentUser } from '@/entities/user/api';
import type {
  ChangePasswordRequest,
  DeleteAccountRequest,
  LoginRequest,
  RegisterRequest,
  UserProfile,
} from '@/types/auth';

type AuthContextValue = {
  isAuthenticated: boolean;
  initializing: boolean;
  bootstrapError: string | null;
  user: UserProfile | null;
  login: (payload: LoginRequest) => Promise<void>;
  register: (payload: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (payload: ChangePasswordRequest) => Promise<void>;
  deleteAccount: (payload: DeleteAccountRequest) => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  retryBootstrap: () => Promise<void>;
  updateBaseCurrency: (currency: string) => Promise<UserProfile | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isAuthRejection(err: unknown): boolean {
  return isApiError(err) && (err.kind === 'unauthorized' || err.kind === 'forbidden');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  const loadProfileInternal = useCallback(async (): Promise<{
    profile: UserProfile | null;
    transientError: string | null;
  }> => {
    try {
      const profile = await fetchCurrentUser();
      setUser(profile);
      setIsAuthenticated(true);
      setBootstrapError(null);
      queryClient.setQueryData(queryKeys.user.me(), profile);
      return { profile, transientError: null };
    } catch (err: unknown) {
      if (isAuthRejection(err)) {
        await clearSessionTokens(false);
        clearQueryCache();
        setUser(null);
        setIsAuthenticated(false);
        setBootstrapError(null);
        return { profile: null, transientError: null };
      }
      return {
        profile: null,
        transientError: getUserFacingErrorMessage(
          err,
          'Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.',
        ),
      };
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const { profile } = await loadProfileInternal();
    return profile;
  }, [loadProfileInternal]);

  const runBootstrap = useCallback(async () => {
    setInitializing(true);
    setBootstrapError(null);
    try {
      const [access, refresh] = await Promise.all([getAuthToken(), getRefreshToken()]);
      if (!access && !refresh) {
        setIsAuthenticated(false);
        setUser(null);
        return;
      }
      const { profile, transientError } = await loadProfileInternal();
      if (!profile && transientError) {
        setBootstrapError(transientError);
      }
    } finally {
      setInitializing(false);
    }
  }, [loadProfileInternal]);

  useEffect(() => {
    void runBootstrap();
  }, [runBootstrap]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AUTH_SESSION_EXPIRED_EVENT, () => {
      clearQueryCache();
      setIsAuthenticated(false);
      setUser(null);
      setBootstrapError(null);
    });
    return () => sub.remove();
  }, []);

  const login = useCallback(
    async (payload: LoginRequest) => {
      await loginUser(payload);
      setBootstrapError(null);
      const { profile, transientError } = await loadProfileInternal();
      if (!profile && transientError) {
        setBootstrapError(transientError);
      }
    },
    [loadProfileInternal],
  );

  const register = useCallback(
    async (payload: RegisterRequest) => {
      await registerUser(payload);
      setBootstrapError(null);
      const { profile, transientError } = await loadProfileInternal();
      if (!profile && transientError) {
        setBootstrapError(transientError);
      }
    },
    [loadProfileInternal],
  );

  const logout = useCallback(async () => {
    await logoutUser();
    clearQueryCache();
    setUser(null);
    setIsAuthenticated(false);
    setBootstrapError(null);
  }, []);

  const logoutAll = useCallback(async () => {
    await logoutAllUserSessions();
    clearQueryCache();
    setUser(null);
    setIsAuthenticated(false);
    setBootstrapError(null);
  }, []);

  const changePassword = useCallback(async (payload: ChangePasswordRequest) => {
    await changeUserPassword(payload);
  }, []);

  const deleteAccount = useCallback(async (payload: DeleteAccountRequest) => {
    await deleteCurrentUserAccount(payload);
    clearQueryCache();
    setUser(null);
    setIsAuthenticated(false);
    setBootstrapError(null);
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
      bootstrapError,
      user,
      login,
      register,
      logout,
      logoutAll,
      changePassword,
      deleteAccount,
      refreshProfile,
      retryBootstrap: runBootstrap,
      updateBaseCurrency,
    }),
    [
      bootstrapError,
      changePassword,
      deleteAccount,
      initializing,
      isAuthenticated,
      login,
      logout,
      logoutAll,
      refreshProfile,
      register,
      runBootstrap,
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
