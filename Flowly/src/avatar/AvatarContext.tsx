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
  cacheRemoteMedia,
  getCachedMediaUriSync,
  getIsOnline,
  isLocalFileUri,
} from '@/core/offline';
import { API_BASE_URL } from '@/services/http';
import { useAuth } from '../auth/AuthContext';

const LEGACY_STORAGE_KEY = 'flowly:avatarUri';
const getUserAvatarStorageKey = (userId: number) => `flowly:avatarUri:${userId}`;
const DEFAULT_AVATAR = require('../../assets/icon.png');

function resolveAvatarUrl(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const normalizedBase = API_BASE_URL.replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${normalizedBase}${normalizedPath}`;
}

type AvatarContextValue = {
  avatarUri: string | null;
  avatarSource: { uri: string } | number;
  setAvatar: (localUri: string | null) => Promise<void>;
  resetAvatar: () => Promise<void>;
  uploading: boolean;
  loading: boolean;
};

const AvatarContext = createContext<AvatarContextValue | undefined>(undefined);

export const AvatarProvider = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated, uploadAvatar, removeAvatar } = useAuth();
  const userId = isAuthenticated && user?.id ? user.id : null;
  const serverAvatarUrl = useMemo(
    () => resolveAvatarUrl(user?.avatarUrl),
    [user?.avatarUrl],
  );

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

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

      if (serverAvatarUrl) {
        if (isLocalFileUri(serverAvatarUrl)) {
          if (active) {
            setAvatarUri(serverAvatarUrl);
            setLoading(false);
          }
          await persist(serverAvatarUrl);
          return;
        }

        const cachedLocal = getCachedMediaUriSync(serverAvatarUrl);
        if (cachedLocal) {
          if (active) {
            setAvatarUri(cachedLocal);
            setLoading(false);
          }
          await persist(cachedLocal);
          return;
        }

        // Fall back to previously saved local file URI while offline or downloading
        const storageKey = getUserAvatarStorageKey(userId);
        let stored: string | null = null;
        try {
          stored =
            (await AsyncStorage.getItem(storageKey)) ??
            (await AsyncStorage.getItem(LEGACY_STORAGE_KEY));
        } catch {
          stored = null;
        }

        if (active) {
          setAvatarUri(stored && isLocalFileUri(stored) ? stored : serverAvatarUrl);
          setLoading(false);
        }

        if (getIsOnline()) {
          void cacheRemoteMedia(serverAvatarUrl).then(async downloadedUri => {
            if (!downloadedUri) return;
            await persist(downloadedUri);
            if (active) {
              setAvatarUri(downloadedUri);
            }
          });
        }
        return;
      }

      // If server explicitly has no avatar and we're online, clear any stale local cache
      if (getIsOnline() && user && 'avatarUrl' in user && user.avatarUrl === null) {
        if (active) {
          setAvatarUri(null);
          setLoading(false);
        }
        await persist(null);
        return;
      }

      const storageKey = getUserAvatarStorageKey(userId);
      try {
        const stored =
          (await AsyncStorage.getItem(storageKey)) ??
          (await AsyncStorage.getItem(LEGACY_STORAGE_KEY));
        if (active) {
          setAvatarUri(stored ?? null);
        }
      } catch (e) {
        console.warn('Avatar load error', e);
        if (active) {
          setAvatarUri(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [persist, serverAvatarUrl, user, userId]);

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
        const remoteUri = resolveAvatarUrl(updated?.avatarUrl) ?? localUri;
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

  const avatarSource = useMemo(
    () => (avatarUri ? { uri: avatarUri } : DEFAULT_AVATAR),
    [avatarUri],
  );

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
