import AsyncStorage from '@react-native-async-storage/async-storage';

const TEMP_ID_STORAGE_KEY = 'flowly_offline_temp_id_seq';

let currentSeq = 0;
let initialized = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function flushSeq(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  AsyncStorage.setItem(TEMP_ID_STORAGE_KEY, String(currentSeq)).catch(() => {});
}

export async function initTempIdGenerator(): Promise<void> {
  if (initialized) return;
  initialized = true;
  try {
    const raw = await AsyncStorage.getItem(TEMP_ID_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isInteger(parsed) && parsed < currentSeq) {
        currentSeq = parsed;
      }
    }
  } catch {
    // Fallback to in-memory sequence starting below 0
  }
}

export function nextTempId(): number {
  currentSeq -= 1;
  if (!persistTimer) {
    persistTimer = setTimeout(flushSeq, 100);
  }
  return currentSeq;
}

export function isTempId(id: number | string | null | undefined): boolean {
  if (id === null || id === undefined || id === '') return false;
  const num = typeof id === 'number' ? id : Number(id);
  return Number.isFinite(num) && num < 0;
}

export function generateUuidV4(): string {
  const globalCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    return globalCrypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Test-only helper to reset the generator state cleanly between suites. */
export function __resetTempIdGeneratorForTests(seed = 0): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  currentSeq = seed;
  initialized = false;
}

