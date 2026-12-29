import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildAuthorizedImageSource,
  cacheRemoteMedia,
  getCachedMediaUriSync,
  isLocalFileUri,
  localFileExists,
  useNetworkStore,
} from '@/core/offline';
import { API_BASE_URL } from '@/services/http';
import { getAuthToken } from '@/services/http/tokenStore';
import { useAuth } from '../auth/AuthContext';
import { pickImmediateAvatarUri, resolveAvatarUrl } from './avatarResolution';

const LEGACY_STORAGE_KEY = 'flowly:avatarUri';
const getUserAvatarStorageKey = (userId: number) => `flowly:avatarUri:${userId}`;
const DEFAULT_AVATAR = require('../../assets/icon.png');

type AvatarContextValue = {
  avatarUri: string | null;
  avatarSource: { uri: string; headers?: { Authorization: string } } | number;
  setAvatar: (localUri: string | null) => Promise<void>;
  resetAvatar: () => Promise<void>;
  uploading: boolean;
  loading: boolean;
};

const AvatarContext = createContext<AvatarContextValue | undefined>(undefined);

export const AvatarProvider = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated, uploadAvatar, removeAvatar } = useAuth();
  const isOnline = useNetworkStore(s => s.isOnline);
  const userId = isAuthenticated && user?.id ? user.id : null;
  const serverAvatarUrl = useMemo(
    () => resolveAvatarUrl(user?.avatarUrl, API_BASE_URL),
    [user?.avatarUrl],
  );
  const hasExplicitNullAvatar = Boolean(
    user && 'avatarUrl' in user && user.avatarUrl === null,
  );

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!avatarUri || !/^https?:\/\//i.test(avatarUri)) {
      return;
    }
    void getAuthToken()
      .then(token => {
        if (active) setAuthToken(token);
      })
      .catch(() => {
        if (active) setAuthToken(null);
      });
    return () => {
      active = false;
    };
  }, [avatarUri]);

  const persist = useCallback(
    async (uri: string | null) => {
      if (!userId) return;
      const storageKey = getUserAvatarStorageKey(userId);
      try {
        if (uri) {
          await AsyncStorage.setItem(storageKey, uri);
        } else {
          await AsyncStorage.removeItem(storageKey);
        }
      } catch (e) {
        console.warn('Avatar persist error', e);
      }
    },
    [userId],
  );

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!userId) {
        if (active) {
          setAvatarUri(null);
          setLoading(false);
        }
        return;
      }

      // If server explicitly has no avatar and we're online, clear any stale local cache
      if (!serverAvatarUrl && isOnline && hasExplicitNullAvatar) {
        if (active) {
          setAvatarUri(null);
          setLoading(false);
        }
        await persist(null);
        return;
      }

      const cachedLocal =
        serverAvatarUrl && !isLocalFileUri(serverAvatarUrl)
          ? getCachedMediaUriSync(serverAvatarUrl)
          : null;

      let stored: string | null = null;
      if (!cachedLocal && (!serverAvatarUrl || !isLocalFileUri(serverAvatarUrl))) {
        const storageKey = getUserAvatarStorageKey(userId);
        try {
          stored =
            (await AsyncStorage.getItem(storageKey)) ??
            (await AsyncStorage.getItem(LEGACY_STORAGE_KEY));
        } catch (e) {
          console.warn('Avatar load error', e);
          stored = null;
        }
      }

      const resolution = pickImmediateAvatarUri({
        serverAvatarUrl,
        cachedLocalUri: cachedLocal,
        storedUri: stored,
        isLocalUri: isLocalFileUri,
        fileExists: localFileExists,
      });

      if (resolution.shouldPruneStored) {
        await persist(null);
      }

      if (active) {
        setAvatarUri(resolution.immediateUri);
        setLoading(false);
      }

      if (
        serverAvatarUrl &&
        isLocalFileUri(serverAvatarUrl) &&
        resolution.immediateUri === serverAvatarUrl
      ) {
        await persist(serverAvatarUrl);
      } else if (cachedLocal && resolution.immediateUri === cachedLocal) {
        await persist(cachedLocal);
      }

      if (resolution.needsRemoteDownload && serverAvatarUrl && isOnline) {
        void cacheRemoteMedia(serverAvatarUrl).then(async downloadedUri => {
          if (!downloadedUri || !localFileExists(downloadedUri)) return;
          await persist(downloadedUri);
          if (active) {
            setAvatarUri(downloadedUri);
          }
        });
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [hasExplicitNullAvatar, isOnline, persist, serverAvatarUrl, userId]);

  const setAvatar = useCallback(
    async (localUri: string | null) => {
      if (!localUri) {
        await removeAvatar();
        setAvatarUri(null);
        await persist(null);
        return;
      }

      const prevUri = avatarUri;
      setAvatarUri(localUri);
      setUploading(true);
      try {
        const updated = await uploadAvatar(localUri);
        const remoteUri = resolveAvatarUrl(updated?.avatarUrl, API_BASE_URL) ?? localUri;
        setAvatarUri(remoteUri);
        await persist(remoteUri);
      } catch (err) {
        setAvatarUri(prevUri);
        throw err;
      } finally {
        setUploading(false);
      }
    },
    [avatarUri, persist, removeAvatar, uploadAvatar],
  );

  const resetAvatar = useCallback(async () => {
    setUploading(true);
    try {
      await removeAvatar();
      setAvatarUri(null);
      await persist(null);
    } finally {
      setUploading(false);
    }
  }, [persist, removeAvatar]);

  const avatarSource = useMemo(() => {
    const authorized = buildAuthorizedImageSource(avatarUri, authToken);
    return authorized ?? DEFAULT_AVATAR;
  }, [authToken, avatarUri]);

  const value = useMemo<AvatarContextValue>(
    () => ({
      avatarUri,
      avatarSource,
      setAvatar,
      resetAvatar,
      uploading,
      loading,
    }),
    [avatarUri, avatarSource, setAvatar, resetAvatar, uploading, loading],
  );

  return <AvatarContext.Provider value={value}>{children}</AvatarContext.Provider>;
};

export const useAvatar = (): AvatarContextValue => {
  const ctx = useContext(AvatarContext);
  if (!ctx) {
    throw new Error('useAvatar must be used within AvatarProvider');
  }
  return ctx;
};

export { DEFAULT_AVATAR };
