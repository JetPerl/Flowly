import { DeviceEventEmitter } from 'react-native';
import { getSecureItem, removeSecureItem, setSecureItem } from '@/security/secureStorage';

export const ACCESS_TOKEN_KEY = 'flowly_access_token';
export const REFRESH_TOKEN_KEY = 'flowly_refresh_token';
export const AUTH_SESSION_EXPIRED_EVENT = 'auth:session-expired';

const DEV_FALLBACK_TOKEN =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_ALLOW_DEV_TOKEN === 'true'
    ? process.env.EXPO_PUBLIC_DEV_TOKEN || ''
    : '';

export async function setAuthToken(token: string): Promise<void> {
  if (!token) {
    await removeSecureItem(ACCESS_TOKEN_KEY);
    return;
  }
  await setSecureItem(ACCESS_TOKEN_KEY, token);
}

export async function getAuthToken(): Promise<string> {
  const stored = await getSecureItem(ACCESS_TOKEN_KEY);
  return stored || DEV_FALLBACK_TOKEN || '';
}

export async function setRefreshToken(token: string | null | undefined): Promise<void> {
  if (!token) {
    await removeSecureItem(REFRESH_TOKEN_KEY);
    return;
  }
  await setSecureItem(REFRESH_TOKEN_KEY, token);
}

export async function getRefreshToken(): Promise<string> {
  const stored = await getSecureItem(REFRESH_TOKEN_KEY);
  return stored || '';
}

export async function clearSessionTokens(notifyExpired = false): Promise<void> {
  await Promise.all([
    removeSecureItem(ACCESS_TOKEN_KEY),
    removeSecureItem(REFRESH_TOKEN_KEY),
  ]);
  if (notifyExpired) {
    DeviceEventEmitter.emit(AUTH_SESSION_EXPIRED_EVENT);
  }
}

export async function removeAuthToken(): Promise<void> {
  await clearSessionTokens(false);
}

