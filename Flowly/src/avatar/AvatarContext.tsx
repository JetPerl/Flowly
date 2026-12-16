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
import { useAuth } from '../auth/AuthContext';

const LEGACY_STORAGE_KEY = 'flowly:avatarUri';
const getUserAvatarStorageKey = (userId: number) => `flowly:avatarUri:${userId}`;
const DEFAULT_AVATAR = require('../../assets/icon.png');

type AvatarContextValue = {
  avatarUri: string | null;
  avatarSource: { uri: string } | number;
  setAvatar: (uri: string | null) => Promise<void>;
  resetAvatar: () => Promise<void>;
  loading: boolean;
};

const AvatarContext = createContext<AvatarContextValue | undefined>(undefined);

export const AvatarProvider = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated } = useAuth();
  const userId = isAuthenticated && user?.id ? user.id : null;

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

      if (active) {
        setLoading(true);
      }

      const storageKey = getUserAvatarStorageKey(userId);
      try {
        let stored = await AsyncStorage.getItem(storageKey);
        if (!stored) {
          const legacyStored = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
          if (legacyStored) {
            await AsyncStorage.setItem(storageKey, legacyStored);
            await AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => undefined);
            stored = legacyStored;
          }
        }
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

    load();
    return () => {
      active = false;
    };
  }, [userId]);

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

  const setAvatar = useCallback(
    async (uri: string | null) => {
      setAvatarUri(uri);
      await persist(uri);
    },
    [persist],
  );

  const resetAvatar = useCallback(async () => {
    await setAvatar(null);
  }, [setAvatar]);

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
      loading,
    }),
    [avatarUri, avatarSource, setAvatar, resetAvatar, loading],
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