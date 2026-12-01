import { DeviceEventEmitter } from 'react-native';
import { API_BASE_URL, API_PREFIX } from './config';
import { getSecureItem, removeSecureItem, setSecureItem } from '../security/secureStorage';
import type { AuthResponse } from '../types/auth';
import type { OperationPageResponse } from '../types/operation';

export { API_BASE_URL };

export const ACCESS_TOKEN_KEY = 'flowly_access_token';
export const REFRESH_TOKEN_KEY = 'flowly_refresh_token';
export const AUTH_SESSION_EXPIRED_EVENT = 'auth:session-expired';

const DEV_FALLBACK_TOKEN =
  __DEV__ && process.env.EXPO_PUBLIC_ALLOW_DEV_TOKEN === 'true'
    ? process.env.EXPO_PUBLIC_DEV_TOKEN || ''
    : '';

let refreshInFlightPromise: Promise<string | null> | null = null;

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

async function performTokenRefresh(): Promise<string | null> {
  const currentRefresh = await getRefreshToken();
  if (!currentRefresh) {
    await clearSessionTokens(true);
    return null;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${API_PREFIX}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken: currentRefresh }),
    });

    if (!response.ok) {
      await clearSessionTokens(true);
      return null;
    }

    const data = (await response.json()) as Partial<AuthResponse>;
    if (!data?.token) {
      await clearSessionTokens(true);
      return null;
    }

    await setAuthToken(data.token);
    if (data.refreshToken) {
      await setRefreshToken(data.refreshToken);
    }
    return data.token;
  } catch {
    await clearSessionTokens(true);
    return null;
  }
}

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshInFlightPromise) {
    refreshInFlightPromise = performTokenRefresh().finally(() => {
      refreshInFlightPromise = null;
    });
  }
  return refreshInFlightPromise;
}

function isAuthEndpoint(path: string): boolean {
  return (
    path.endsWith('/auth/login') ||
    path.endsWith('/auth/register') ||
    path.endsWith('/auth/refresh') ||
    path.endsWith('/auth/logout')
  );
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  isRetry = false,
): Promise<T> {
  const token = await getAuthToken();

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const path = cleanEndpoint.startsWith(API_PREFIX)
    ? cleanEndpoint
    : `${API_PREFIX}${cleanEndpoint}`;

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && !isRetry && !isAuthEndpoint(path)) {
    const nextToken = await refreshAccessTokenSingleFlight();
    if (nextToken) {
      return apiRequest<T>(
        endpoint,
        {
          ...options,
          headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${nextToken}`,
          },
        },
        true,
      );
    }
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`API Error [${response.status}]: ${errorText}`);
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json();
}

export { OperationPageResponse };

export function groupOperationsIntoSections(items: any[]): { id: string; items: any[] }[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const groups: Record<string, any[]> = {};

  items.forEach(op => {
    const rawDate: string | undefined = op?.dateTime || op?.date_time || op?.date;
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const dateKey =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`
        : rawDate
          ? rawDate.split('T')[0]
          : 'unknown';
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(op);
  });

  return Object.entries(groups)
    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : -1))
    .map(([dateKey, groupItems]) => ({
      id: dateKey,
      items: groupItems,
    }));
}

export async function uploadImageFile(
  fileUri: string,
  isRetry = false,
): Promise<{ url: string }> {
  const token = await getAuthToken();
  const filename = fileUri.split('/').pop() || 'photo.jpg';
  const match = /\.(\w+)$/.exec(filename);
  const ext = match ? match[1].toLowerCase() : 'jpg';
  const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;

  const fileRes = await fetch(fileUri);
  if (!fileRes.ok) {
    throw new Error(`Не удалось прочитать файл [${fileRes.status}]`);
  }
  const blob = await fileRes.blob();

  const formData = new FormData();
  formData.append('file', blob, filename);

  const cleanEndpoint = `${API_PREFIX}/files/upload`;
  const response = await fetch(`${API_BASE_URL}${cleanEndpoint}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  if (response.status === 401 && !isRetry) {
    const nextToken = await refreshAccessTokenSingleFlight();
    if (nextToken) {
      return uploadImageFile(fileUri, true);
    }
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Ошибка загрузки фото [${response.status}]: ${errorText}`);
  }

  return response.json();
}

export async function apiMultipartRequest<T>(
  endpoint: string,
  buildFormData: () => FormData,
  isRetry = false,
): Promise<T> {
  const token = await getAuthToken();

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const path = cleanEndpoint.startsWith(API_PREFIX)
    ? cleanEndpoint
    : `${API_PREFIX}${cleanEndpoint}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: buildFormData(),
  });

  if (response.status === 401 && !isRetry && !isAuthEndpoint(path)) {
    const nextToken = await refreshAccessTokenSingleFlight();
    if (nextToken) {
      return apiMultipartRequest<T>(endpoint, buildFormData, true);
    }
  }

  if (!response.ok) {
    const rawText = await response.text().catch(() => '');
    let message = rawText;
    try {
      const parsed = JSON.parse(rawText);
      message = parsed?.message || parsed?.detail || parsed?.error || rawText;
    } catch {
      // plain text error
    }
    throw new Error(message || `API Error [${response.status}]`);
  }

  return response.json();
}
