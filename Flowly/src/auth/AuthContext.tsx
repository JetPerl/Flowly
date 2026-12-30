import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, DeviceEventEmitter, type AppStateStatus } from 'react-native';
import { clearQueryCache, queryClient, queryKeys } from '@/core/query';
import {
  AUTH_PROFILE_SYNCED_EVENT,
  cacheRemoteMedia,
  checkConnectivityNow,
  clearAllCachedMedia,
  clearAllPendingReceiptPhotos,
  clearCachedProfile,
  clearOutboxForUser,
  clearPersistedQueryCache,
  extractKeycloakIdFromToken,
  getIsOnline,
  hasPendingUserMutations,
  hydrateMediaCache,
  hydrateOutboxForUser,
  hydrateQueryCacheForUser,
  loadCachedProfile,
  prefetchOfflineWarmData,
  resolveStorageUserKey,
  runOutboxSync,
  saveCachedProfile,
  saveLocalMediaCopy,
  subscribeQueryCachePersistence,
  useNetworkStore,
  useOutboxStore,
} from '@/core/offline';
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
import { fetchCurrentUser } from '@/entities/user/api';
import { clearCurrencyFavorites } from '@/currency/currencyStorage';
import {
  clearLastAppEntryAt,
  saveLastAppEntryAt,
} from '@/features/profile/domain/lastAppEntry';
import { setSentryUser } from '@/core/monitoring';
import { useConverterStore } from '@/features/converter/converterStore';
import { useFirstOperationTourStore } from '@/features/onboarding/store/firstOperationTourStore';
import type {
  ChangePasswordRequest,
  DeleteAccountRequest,
  LoginRequest,
  RegisterRequest,
  UpdateUserProfileRequest,
  UserProfile,
} from '@/types/auth';

type AuthContextValue = {
  isAuthenticated: boolean;
  initializing: boolean;
  bootstrapError: string | null;
  user: UserProfile | null;
  lastAppEntryAt: number | null;
  login: (payload: LoginRequest) => Promise<void>;
  register: (payload: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (payload: ChangePasswordRequest) => Promise<void>;
  deleteAccount: (payload: DeleteAccountRequest) => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  verifySession: (force?: boolean) => Promise<void>;
  retryBootstrap: () => Promise<void>;
  updateBaseCurrency: (currency: string) => Promise<UserProfile | null>;
  updateProfile: (payload: UpdateUserProfileRequest) => Promise<UserProfile | null>;
  uploadAvatar: (localUri: string) => Promise<UserProfile | null>;
  removeAvatar: () => Promise<UserProfile | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const SESSION_CHECK_COOLDOWN_MS = 15_000;

function isAuthRejection(err: unknown): boolean {
  return isApiError(err) && (err.kind === 'unauthorized' || err.kind === 'forbidden');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [lastAppEntryAt, setLastAppEntryAt] = useState<number | null>(null);
  const [activeUserKey, setActiveUserKey] = useState<string | null>(null);
  const activeUserKeyRef = useRef<string | null>(null);
  activeUserKeyRef.current = activeUserKey;
  const appStateRef = useRef<AppStateStatus | string | null | undefined>(
    AppState.currentState,
  );
  const sessionCheckInFlightRef = useRef(false);
  const lastSessionCheckAtRef = useRef(0);

  const recordAppEntry = useCallback(() => {
    const now = Date.now();
    setLastAppEntryAt(now);
    void saveLastAppEntryAt(now);
  }, []);

  const clearUserPersistedState = useCallback(async (userKey: string | null) => {
    await Promise.allSettled([
      clearPersistedQueryCache(userKey),
      clearOutboxForUser(userKey),
      clearCachedProfile(),
      clearAllPendingReceiptPhotos(),
      clearAllCachedMedia(),
      useConverterStore.getState().reset(),
      clearCurrencyFavorites(),
      clearLastAppEntryAt(),
    ]);
    clearQueryCache();
    useFirstOperationTourStore.getState().dismissTour();
    setActiveUserKey(null);
    setLastAppEntryAt(null);
  }, []);

  const activateUserPersistence = useCallback(async (userKey: string | null) => {
    if (!userKey) return;
    if (activeUserKeyRef.current && activeUserKeyRef.current !== userKey) {
      await Promise.allSettled([
        clearPersistedQueryCache(activeUserKeyRef.current),
        clearOutboxForUser(activeUserKeyRef.current),
        useConverterStore.getState().reset(),
        clearCurrencyFavorites(),
      ]);
      clearQueryCache();
    }
    setActiveUserKey(userKey);
    await hydrateOutboxForUser(userKey);
  }, []);

  // Subscribe TanStack Query disk persistence for the currently active user
  useEffect(() => {
    if (!isAuthenticated || !activeUserKey) return;
    return subscribeQueryCachePersistence(queryClient, activeUserKey);
  }, [activeUserKey, isAuthenticated]);

  // Attach opaque user ID only (no PII) to Sentry events while signed in
  useEffect(() => {
    setSentryUser(isAuthenticated ? user : null);
  }, [isAuthenticated, user]);

  const loadProfileInternal = useCallback(
    async (knownKeycloakId?: string | null): Promise<{
      profile: UserProfile | null;
      rejected: boolean;
      transientError: string | null;
    }> => {
      try {
        const profile = await fetchCurrentUser();
        const accessToken = await getAuthToken();
        const keycloakId =
          knownKeycloakId !== undefined
            ? knownKeycloakId
            : extractKeycloakIdFromToken(accessToken);
        const userKey = resolveStorageUserKey(keycloakId, profile);

        if (!hasPendingUserMutations()) {
          setUser(profile);
          queryClient.setQueryData(queryKeys.user.me(), profile);
          await saveCachedProfile(profile, keycloakId ?? undefined);
        }
        setIsAuthenticated(true);
        setBootstrapError(null);
        if (userKey) {
          setActiveUserKey(userKey);
        }
        useNetworkStore.getState().markSynced();
        if (getIsOnline()) {
          if (profile.avatarUrl) {
            void cacheRemoteMedia(profile.avatarUrl);
          }
          void prefetchOfflineWarmData(queryClient);
        }
        return { profile, rejected: false, transientError: null };
      } catch (err: unknown) {
        if (isAuthRejection(err)) {
          const prevKey = activeUserKeyRef.current;
          await clearSessionTokens(false);
          await clearUserPersistedState(prevKey);
          setUser(null);
          setIsAuthenticated(false);
          setBootstrapError(null);
          return { profile: null, rejected: true, transientError: null };
        }
        return {
          profile: null,
          rejected: false,
          transientError: getUserFacingErrorMessage(
            err,
            'Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.',
          ),
        };
      }
    },
    [clearUserPersistedState],
  );

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const { profile } = await loadProfileInternal();
    return profile;
  }, [loadProfileInternal]);

  const verifyActiveSession = useCallback(
    async (force = false) => {
      if (!getIsOnline() || sessionCheckInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastSessionCheckAtRef.current < SESSION_CHECK_COOLDOWN_MS) {
        return;
      }
      sessionCheckInFlightRef.current = true;
      lastSessionCheckAtRef.current = now;
      try {
        const profile = await fetchCurrentUser();
        if (!hasPendingUserMutations()) {
          setUser(profile);
          queryClient.setQueryData(queryKeys.user.me(), profile);
          await saveCachedProfile(profile);
        }
      } catch (err: unknown) {
        if (isAuthRejection(err)) {
          const prevKey = activeUserKeyRef.current;
          await clearSessionTokens(false);
          await clearUserPersistedState(prevKey);
          setUser(null);
          setIsAuthenticated(false);
          setBootstrapError(null);
        }
      } finally {
        sessionCheckInFlightRef.current = false;
      }
    },
    [clearUserPersistedState],
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    recordAppEntry();
    appStateRef.current = AppState.currentState;
    const sub = AppState.addEventListener('change', nextState => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (nextState === 'active') {
        if (prevState === 'background') {
          recordAppEntry();
        }
        verifyActiveSession(true).catch(() => {});
      }
    });
    const unsubNetwork = useNetworkStore.subscribe((state, prevState) => {
      if (!prevState.isOnline && state.isOnline) {
        verifyActiveSession(false).catch(() => {});
      }
    });
    return () => {
      sub.remove();
      unsubNetwork();
    };
  }, [isAuthenticated, recordAppEntry, verifyActiveSession]);

  const runBootstrap = useCallback(async () => {
    setInitializing(true);
    setBootstrapError(null);
    try {
      const [access, refresh] = await Promise.all([getAuthToken(), getRefreshToken()]);
      if (!access && !refresh) {
        setIsAuthenticated(false);
        setUser(null);
        setActiveUserKey(null);
        return;
      }

      const [cached] = await Promise.all([
        loadCachedProfile(),
        hydrateMediaCache(),
        checkConnectivityNow(),
      ]);
      const tokenSub = extractKeycloakIdFromToken(access);
      const userKey = resolveStorageUserKey(cached?.keycloakId ?? tokenSub, cached?.profile);

      if (userKey) {
        setActiveUserKey(userKey);
        const [cacheResult] = await Promise.all([
          hydrateQueryCacheForUser(queryClient, userKey),
          hydrateOutboxForUser(userKey),
        ]);
        if (cacheResult.savedAt) {
          useNetworkStore.getState().markSynced(cacheResult.savedAt);
        }
      }

      // Offline-first bootstrap: if we have a cached profile, let the user enter immediately
      if (cached?.profile) {
        setUser(cached.profile);
        setIsAuthenticated(true);
        setBootstrapError(null);
        queryClient.setQueryData(queryKeys.user.me(), cached.profile);
        setInitializing(false);

        if (getIsOnline()) {
          void loadProfileInternal(cached.keycloakId ?? tokenSub).then(result => {
            if (result.profile) {
              void runOutboxSync(queryClient);
            }
          });
        }
        return;
      }

      // First launch without any cached profile still requires reaching the server
      const { profile, transientError } = await loadProfileInternal(tokenSub);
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
    const sub = DeviceEventEmitter.addListener(
      AUTH_PROFILE_SYNCED_EVENT,
      (updatedProfile: UserProfile | undefined) => {
        if (!updatedProfile || hasPendingUserMutations()) return;
        setUser(updatedProfile);
        queryClient.setQueryData(queryKeys.user.me(), updatedProfile);
      },
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AUTH_SESSION_EXPIRED_EVENT, () => {
      const prevKey = activeUserKeyRef.current;
      void clearUserPersistedState(prevKey);
      setIsAuthenticated(false);
      setUser(null);
      setBootstrapError(null);
    });
    return () => sub.remove();
  }, [clearUserPersistedState]);

  const login = useCallback(
    async (payload: LoginRequest) => {
      const res = await loginUser(payload);
      const userKey = resolveStorageUserKey(res?.keycloakId ?? null, {
        id: 0,
        email: res?.email || payload.email,
        baseCurrency: 'BYN',
      });
      await activateUserPersistence(userKey);
      setBootstrapError(null);
      const { profile, transientError } = await loadProfileInternal(res?.keycloakId ?? null);
      if (!profile && transientError) {
        setBootstrapError(transientError);
      }
    },
    [activateUserPersistence, loadProfileInternal],
  );

  const register = useCallback(
    async (payload: RegisterRequest) => {
      const res = await registerUser(payload);
      const userKey = resolveStorageUserKey(res?.keycloakId ?? null, {
        id: 0,
        email: res?.email || payload.email,
        baseCurrency: 'BYN',
      });
      await activateUserPersistence(userKey);
      setBootstrapError(null);
      const { profile, transientError } = await loadProfileInternal(res?.keycloakId ?? null);
      if (!profile && transientError) {
        setBootstrapError(transientError);
      }
    },
    [activateUserPersistence, loadProfileInternal],
  );

  const logout = useCallback(async () => {
    const prevKey = activeUserKeyRef.current;
    await logoutUser();
    await clearUserPersistedState(prevKey);
    setUser(null);
    setIsAuthenticated(false);
    setBootstrapError(null);
  }, [clearUserPersistedState]);

  const logoutAll = useCallback(async () => {
    const prevKey = activeUserKeyRef.current;
    await logoutAllUserSessions();
    await clearUserPersistedState(prevKey);
    setUser(null);
    setIsAuthenticated(false);
    setBootstrapError(null);
  }, [clearUserPersistedState]);

  const changePassword = useCallback(async (payload: ChangePasswordRequest) => {
    await changeUserPassword(payload);
  }, []);

  const deleteAccount = useCallback(
    async (payload: DeleteAccountRequest) => {
      const prevKey = activeUserKeyRef.current;
      await deleteCurrentUserAccount(payload);
      await clearUserPersistedState(prevKey);
      setUser(null);
      setIsAuthenticated(false);
      setBootstrapError(null);
    },
    [clearUserPersistedState],
  );

  const updateBaseCurrency = useCallback(
    async (currency: string): Promise<UserProfile | null> => {
      if (!user) return null;
      const normalized = currency.trim().toUpperCase();
      const optimistic: UserProfile = { ...user, baseCurrency: normalized };
      setUser(optimistic);
      queryClient.setQueryData(queryKeys.user.me(), optimistic);
      await saveCachedProfile(optimistic);
      useOutboxStore.getState().enqueue({
        kind: 'user:updateBaseCurrency',
        payload: { baseCurrency: normalized },
        label: `Основная валюта: ${normalized}`,
      });
      if (getIsOnline()) {
        void runOutboxSync(queryClient);
      }
      return optimistic;
    },
    [user],
  );

  const updateProfile = useCallback(
    async (payload: UpdateUserProfileRequest): Promise<UserProfile | null> => {
      if (!user) return null;
      const optimistic: UserProfile = {
        ...user,
        ...(payload.baseCurrency !== undefined && payload.baseCurrency !== null
          ? { baseCurrency: payload.baseCurrency.trim().toUpperCase() }
          : {}),
        ...(payload.fullName !== undefined
          ? { fullName: payload.fullName?.trim() || null }
          : {}),
        ...(payload.country !== undefined
          ? { country: payload.country?.trim() || null }
          : {}),
        ...(payload.clearBirthDate
          ? { birthDate: null }
          : payload.birthDate !== undefined
            ? { birthDate: payload.birthDate }
            : {}),
        ...(payload.clearGender
          ? { gender: null }
          : payload.gender !== undefined
            ? { gender: payload.gender }
            : {}),
        ...(payload.onboardingCompleted !== undefined
          ? { onboardingCompleted: Boolean(payload.onboardingCompleted) }
          : {}),
      };
      setUser(optimistic);
      queryClient.setQueryData(queryKeys.user.me(), optimistic);
      await saveCachedProfile(optimistic);
      useOutboxStore.getState().enqueue({
        kind: 'user:updateProfile',
        payload,
        label: 'Обновление профиля',
      });
      if (getIsOnline()) {
        void runOutboxSync(queryClient);
      }
      return optimistic;
    },
    [user],
  );

  const uploadAvatar = useCallback(
    async (localUri: string): Promise<UserProfile | null> => {
      const permanentUri = await saveLocalMediaCopy(localUri, 'avatar');
      const optimistic: UserProfile | null = user
        ? { ...user, avatarUrl: permanentUri }
        : null;
      if (optimistic) {
        setUser(optimistic);
        queryClient.setQueryData(queryKeys.user.me(), optimistic);
        await saveCachedProfile(optimistic);
      }
      useOutboxStore.getState().enqueue({
        kind: 'user:uploadAvatar',
        payload: null,
        localPhotoUri: permanentUri,
        label: 'Обновление аватара',
      });
      if (getIsOnline()) {
        void runOutboxSync(queryClient);
      }
      return optimistic;
    },
    [user],
  );

  const removeAvatar = useCallback(async (): Promise<UserProfile | null> => {
    const optimistic: UserProfile | null = user ? { ...user, avatarUrl: null } : null;
    if (optimistic) {
      setUser(optimistic);
      queryClient.setQueryData(queryKeys.user.me(), optimistic);
      await saveCachedProfile(optimistic);
    }
    useOutboxStore.getState().enqueue({
      kind: 'user:deleteAvatar',
      payload: null,
      label: 'Удаление аватара',
    });
    if (getIsOnline()) {
      void runOutboxSync(queryClient);
    }
    return optimistic;
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated,
      initializing,
      bootstrapError,
      user,
      lastAppEntryAt,
      login,
      register,
      logout,
      logoutAll,
      changePassword,
      deleteAccount,
      refreshProfile,
      verifySession: verifyActiveSession,
      retryBootstrap: runBootstrap,
      updateBaseCurrency,
      updateProfile,
      uploadAvatar,
      removeAvatar,
    }),
    [
      bootstrapError,
      changePassword,
      deleteAccount,
      initializing,
      isAuthenticated,
      lastAppEntryAt,
      login,
      logout,
      logoutAll,
      refreshProfile,
      register,
      removeAvatar,
      runBootstrap,
      updateBaseCurrency,
      updateProfile,
      uploadAvatar,
      user,
      verifyActiveSession,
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
