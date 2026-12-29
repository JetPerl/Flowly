import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { API_BASE_URL } from '@/api/config';
import { getAuthToken } from '@/services/http/tokenStore';

const MEDIA_CACHE_DIR_NAME = 'media-cache';
const MEDIA_CACHE_STORAGE_KEY = 'flowly_media_cache_v1';

const mediaCacheMap = new Map<string, string>();
const inFlightDownloads = new Map<string, Promise<string | null>>();
let hydratePromise: Promise<void> | null = null;

function getMediaCacheDirectory(): Directory | null {
  try {
    if (!Paths?.document) return null;
    return new Directory(Paths.document, MEDIA_CACHE_DIR_NAME);
  } catch {
    return null;
  }
}

function isDirectLocalUri(uri: string): boolean {
  return (
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('ph://') ||
    uri.startsWith('data:')
  );
}

export function normalizeMediaCacheKey(
  uri: string | null | undefined,
  apiBaseUrl: string = API_BASE_URL,
): string | null {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed || isDirectLocalUri(trimmed)) return null;

  const base = apiBaseUrl.replace(/\/+$/, '');
  if (base && trimmed.startsWith(base)) {
    const relative = trimmed.slice(base.length);
    return relative.startsWith('/') ? relative : `/${relative}`;
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }

  return trimmed;
}

function resolveFullHttpUrl(
  uri: string,
  apiBaseUrl: string = API_BASE_URL,
): string | null {
  const trimmed = uri.trim();
  if (!trimmed || isDirectLocalUri(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const base = apiBaseUrl.replace(/\/+$/, '');
  if (!base) return null;
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${path}`;
}

function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    // eslint-disable-next-line no-bitwise
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // eslint-disable-next-line no-bitwise
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function extractFileExtension(uri: string): string {
  const clean = uri.split('?')[0].split('#')[0];
  const match = clean.match(/\.([a-zA-Z0-9]{2,5})$/);
  return match ? match[1].toLowerCase() : 'jpg';
}

function fileExistsSafe(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function localFileExists(uri: string | null | undefined): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return false;
  return fileExistsSafe(trimmed);
}

async function persistMediaCacheIndex(): Promise<void> {
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of mediaCacheMap.entries()) {
      obj[k] = v;
    }
    await AsyncStorage.setItem(MEDIA_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Non-fatal
  }
}

export async function hydrateMediaCache(): Promise<void> {
  if (hydratePromise) {
    return hydratePromise;
  }

  hydratePromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(MEDIA_CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return;

      let pruned = false;
      for (const [key, val] of Object.entries(parsed)) {
        if (typeof val !== 'string' || !val) {
          pruned = true;
          continue;
        }
        if (fileExistsSafe(val)) {
          mediaCacheMap.set(key, val);
        } else {
          pruned = true;
        }
      }
      if (pruned) {
        await persistMediaCacheIndex();
      }
    } catch {
      // Non-fatal
    }
  })().finally(() => {
    hydratePromise = null;
  });

  return hydratePromise;
}

export function getCachedMediaUriSync(
  uri: string | null | undefined,
  apiBaseUrl: string = API_BASE_URL,
): string | null {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (isDirectLocalUri(trimmed)) return trimmed;

  const key = normalizeMediaCacheKey(trimmed, apiBaseUrl);
  if (!key) return null;
  const cachedUri = mediaCacheMap.get(key);
  if (!cachedUri) return null;

  if (fileExistsSafe(cachedUri)) {
    return cachedUri;
  }
  mediaCacheMap.delete(key);
  return null;
}

export function resolveMediaUriSync(
  uri: string | null | undefined,
  apiBaseUrl: string = API_BASE_URL,
): string | null {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (isDirectLocalUri(trimmed)) return trimmed;

  const cached = getCachedMediaUriSync(trimmed, apiBaseUrl);
  if (cached) return cached;

  return resolveFullHttpUrl(trimmed, apiBaseUrl);
}

export interface AuthorizedImageSource {
  uri: string;
  headers?: { Authorization: string };
}

export function buildAuthorizedImageSource(
  uri: string | null | undefined,
  token: string | null | undefined,
): AuthorizedImageSource | null {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (isDirectLocalUri(trimmed) || !/^https?:\/\//i.test(trimmed)) {
    return { uri: trimmed };
  }
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) {
    return { uri: trimmed };
  }
  return {
    uri: trimmed,
    headers: { Authorization: `Bearer ${cleanToken}` },
  };
}

export async function saveLocalMediaCopy(
  sourceUri: string,
  prefix = 'media',
): Promise<string> {
  const dir = getMediaCacheDirectory();
  if (!dir) return sourceUri;

  try {
    const normalizedDir = dir.uri.endsWith('/') ? dir.uri : `${dir.uri}/`;
    if (sourceUri.startsWith(normalizedDir) && fileExistsSafe(sourceUri)) {
      return sourceUri;
    }
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const ext = extractFileExtension(sourceUri);
    const filename = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const destFile = new File(dir, filename);
    new File(sourceUri).copy(destFile);
    return destFile.uri;
  } catch {
    return sourceUri;
  }
}

export async function registerCachedMediaMapping(
  remoteUri: string,
  localUri: string,
  apiBaseUrl: string = API_BASE_URL,
): Promise<void> {
  const key = normalizeMediaCacheKey(remoteUri, apiBaseUrl);
  if (!key || !localUri) return;
  mediaCacheMap.set(key, localUri);
  await persistMediaCacheIndex();
}

export async function cacheRemoteMedia(
  remoteUri: string | null | undefined,
  apiBaseUrl: string = API_BASE_URL,
): Promise<string | null> {
  if (!remoteUri || typeof remoteUri !== 'string') return null;
  const trimmed = remoteUri.trim();
  if (!trimmed) return null;
  if (isDirectLocalUri(trimmed)) return trimmed;

  const existing = getCachedMediaUriSync(trimmed, apiBaseUrl);
  if (existing) return existing;

  const key = normalizeMediaCacheKey(trimmed, apiBaseUrl);
  const fullUrl = resolveFullHttpUrl(trimmed, apiBaseUrl);
  const dir = getMediaCacheDirectory();
  if (!key || !fullUrl || !dir) return null;

  const inFlight = inFlightDownloads.get(key);
  if (inFlight) {
    return inFlight;
  }

  const downloadPromise = (async (): Promise<string | null> => {
    const ext = extractFileExtension(key);
    const destFile = new File(dir, `remote_${hashString(key)}.${ext}`);
    try {
      if (!dir.exists) {
        dir.create({ intermediates: true, idempotent: true });
      }
      const token = await getAuthToken().catch(() => null);
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const downloaded = await File.downloadFileAsync(fullUrl, destFile, {
        idempotent: true,
        ...(headers ? { headers } : {}),
      });
      if (!downloaded?.uri || !fileExistsSafe(downloaded.uri)) return null;
      mediaCacheMap.set(key, downloaded.uri);
      await persistMediaCacheIndex();
      return downloaded.uri;
    } catch {
      try {
        if (destFile.exists) {
          destFile.delete();
        }
      } catch {
        // Non-fatal
      }
      return null;
    } finally {
      inFlightDownloads.delete(key);
    }
  })();

  inFlightDownloads.set(key, downloadPromise);
  return downloadPromise;
}

export async function clearAllCachedMedia(): Promise<void> {
  mediaCacheMap.clear();
  inFlightDownloads.clear();
  try {
    await AsyncStorage.removeItem(MEDIA_CACHE_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
  const dir = getMediaCacheDirectory();
  if (!dir) return;
  try {
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal
  }
}

