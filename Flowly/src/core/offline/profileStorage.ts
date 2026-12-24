import AsyncStorage from '@react-native-async-storage/async-storage';
import type { UserProfile } from '@/types/auth';

const CACHED_PROFILE_STORAGE_KEY = 'flowly_cached_profile_v1';

export interface CachedProfileRecord {
  keycloakId: string | null;
  profile: UserProfile;
  cachedAt: number;
}

function base64UrlDecode(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);

    if (typeof atob === 'function') {
      return atob(padded);
    }

    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let output = '';
    for (let i = 0; i < padded.length; ) {
      const enc1 = chars.indexOf(padded.charAt(i++));
      const enc2 = chars.indexOf(padded.charAt(i++));
      const enc3 = chars.indexOf(padded.charAt(i++));
      const enc4 = chars.indexOf(padded.charAt(i++));

      const chr1 = (enc1 << 2) | (enc2 >> 4);
      const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
      const chr3 = ((enc3 & 3) << 6) | enc4;

      output += String.fromCharCode(chr1);
      if (enc3 !== 64 && enc3 !== -1) output += String.fromCharCode(chr2);
      if (enc4 !== 64 && enc4 !== -1) output += String.fromCharCode(chr3);
    }
    return output;
  } catch {
    return null;
  }
}

export function extractKeycloakIdFromToken(jwt: string | null | undefined): string | null {
  if (!jwt || typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length < 2) return null;
  const decoded = base64UrlDecode(parts[1]);
  if (!decoded) return null;
  try {
    const payload = JSON.parse(decoded) as { sub?: unknown };
    return typeof payload?.sub === 'string' && payload.sub.trim()
      ? payload.sub.trim()
      : null;
  } catch {
    return null;
  }
}

export function resolveStorageUserKey(
  keycloakId: string | null | undefined,
  profile: Partial<UserProfile> | null | undefined,
): string | null {
  if (keycloakId && keycloakId.trim()) {
    return keycloakId.trim();
  }
  if (profile?.email && profile.email.trim()) {
    return profile.email.trim().toLowerCase();
  }
  if (profile?.id !== undefined && profile?.id !== null) {
    return `id_${profile.id}`;
  }
  return null;
}

export async function loadCachedProfile(): Promise<CachedProfileRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHED_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedProfileRecord>;
    if (!parsed?.profile || typeof parsed.profile !== 'object') {
      return null;
    }
    return {
      keycloakId: typeof parsed.keycloakId === 'string' ? parsed.keycloakId : null,
      profile: parsed.profile,
      cachedAt: typeof parsed.cachedAt === 'number' ? parsed.cachedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function saveCachedProfile(
  profile: UserProfile,
  keycloakId?: string | null,
): Promise<void> {
  try {
    const existing = keycloakId === undefined ? await loadCachedProfile() : null;
    const record: CachedProfileRecord = {
      keycloakId: keycloakId !== undefined ? keycloakId : existing?.keycloakId ?? null,
      profile,
      cachedAt: Date.now(),
    };
    await AsyncStorage.setItem(CACHED_PROFILE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Non-fatal storage error
  }
}

export async function clearCachedProfile(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CACHED_PROFILE_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}
