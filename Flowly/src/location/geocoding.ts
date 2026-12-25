import { Platform } from 'react-native';
import * as ExpoLocation from 'expo-location';
import type { Region } from 'react-native-maps';
import type { ReverseGeocodeResult } from './locationService';
import {
  buildSearchCacheKey,
  formatAddressLabel,
  formatPlacemarkAddress,
  parseNominatimItems,
  type LocationSearchResult,
} from './geocodingHelpers';

export {
  buildSearchCacheKey,
  formatAddressLabel,
  formatPlacemarkAddress,
  parseNominatimItems,
  type LocationSearchResult,
};

const rawBase = process.env.EXPO_PUBLIC_GEOCODER_URL?.trim();
const GEOCODER_BASE_URL = (
  rawBase && rawBase.length > 0
    ? rawBase
    : 'https://nominatim.openstreetmap.org'
).replace(/\/+$/, '');
const GEOCODER_USER_AGENT = 'Flowly/1.0 (+https://flowly.app)';
const MIN_REMOTE_INTERVAL_MS = 1100;
const MAX_CACHE_ENTRIES = 50;
const MAX_NATIVE_FALLBACK_HITS = 3;

const searchCache = new Map<string, LocationSearchResult[]>();
let lastRemoteRequestAt = 0;

function writeCache(key: string, value: LocationSearchResult[]) {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) {
      searchCache.delete(oldestKey);
    }
  }
  searchCache.set(key, value);
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function runNativeGeocodeFallback(
  query: string,
): Promise<LocationSearchResult[]> {
  if (Platform.OS === 'web') return [];
  try {
    const hits = await ExpoLocation.geocodeAsync(query);
    if (!Array.isArray(hits) || hits.length === 0) return [];
    const results: LocationSearchResult[] = [];
    for (const hit of hits.slice(0, MAX_NATIVE_FALLBACK_HITS)) {
      let title = query;
      let subtitle = '';
      try {
        const placemarks = await ExpoLocation.reverseGeocodeAsync({
          latitude: hit.latitude,
          longitude: hit.longitude,
        });
        const formatted = formatPlacemarkAddress(placemarks[0]);
        if (formatted) {
          title = formatted.title;
          subtitle = formatted.subtitle;
        }
      } catch {
        // Keep raw query as title when reverse geocoding fails
      }
      results.push({
        title,
        subtitle,
        lat: hit.latitude,
        lng: hit.longitude,
      });
    }
    return results;
  } catch (err) {
    console.warn('Native geocode fallback error', err);
    return [];
  }
}

export async function searchLocations(
  query: string,
  region?: Region,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<LocationSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const limit = options?.limit ?? 12;
  const signal = options?.signal;
  const cacheKey = buildSearchCacheKey(trimmed, region);
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const params = [
    'format=jsonv2',
    'addressdetails=0',
    `limit=${limit}`,
    'accept-language=ru',
    `q=${encodeURIComponent(trimmed)}`,
  ];

  if (region) {
    const latHalf = region.latitudeDelta / 2;
    const lngHalf = region.longitudeDelta / 2;
    const north = region.latitude + latHalf;
    const south = region.latitude - latHalf;
    const east = region.longitude + lngHalf;
    const west = region.longitude - lngHalf;
    params.push('bounded=1', `viewbox=${west},${north},${east},${south}`);
  }

  const url = `${GEOCODER_BASE_URL}/search?${params.join('&')}`;

  try {
    const elapsed = Date.now() - lastRemoteRequestAt;
    if (elapsed < MIN_REMOTE_INTERVAL_MS) {
      await waitWithSignal(MIN_REMOTE_INTERVAL_MS - elapsed, signal);
    }
    lastRemoteRequestAt = Date.now();

    const res = await fetch(url, {
      headers: {
        'User-Agent': GEOCODER_USER_AGENT,
        'Accept-Language': 'ru',
      },
      signal,
    });

    if (res.ok) {
      const data = await res.json();
      const parsed = parseNominatimItems(data, trimmed);
      if (parsed.length > 0) {
        writeCache(cacheKey, parsed);
        return parsed;
      }
    } else if (res.status === 429) {
      console.warn('Geocoder rate limited (429), falling back to native geocoder');
    } else {
      console.warn('Geocoder search status', res.status);
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    console.warn('Geocoder search error, falling back to native geocoder', err);
  }

  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  }

  const fallback = await runNativeGeocodeFallback(trimmed);
  if (fallback.length > 0) {
    writeCache(cacheKey, fallback);
  }
  return fallback;
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number,
): Promise<ReverseGeocodeResult | null> {
  if (Platform.OS === 'web') return null;
  try {
    const placemarks = await ExpoLocation.reverseGeocodeAsync({
      latitude: lat,
      longitude: lng,
    });
    const formatted = formatPlacemarkAddress(placemarks[0]);
    if (!formatted) return null;
    return {
      title: formatted.title,
      subtitle: formatted.subtitle,
      fullLabel: formatted.fullLabel,
    };
  } catch (err) {
    console.warn('Reverse geocode error', err);
    return null;
  }
}

