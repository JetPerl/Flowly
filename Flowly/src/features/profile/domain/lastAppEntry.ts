import AsyncStorage from '@react-native-async-storage/async-storage';

export const LAST_APP_ENTRY_STORAGE_KEY = 'flowly:last_app_entry_at';

const RU_SHORT_MONTHS = [
  'янв.',
  'февр.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сент.',
  'окт.',
  'нояб.',
  'дек.',
] as const;

export function formatLastAppEntry(timestampMs: number): string {
  if (!Number.isFinite(timestampMs)) {
    return '';
  }
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const day = date.getDate();
  const month = RU_SHORT_MONTHS[date.getMonth()] ?? '';
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `Последний вход: ${day} ${month} ${year} г., ${hours}:${minutes}`;
}

export async function loadLastAppEntryAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_APP_ENTRY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveLastAppEntryAt(
  timestampMs: number = Date.now(),
): Promise<number> {
  try {
    await AsyncStorage.setItem(LAST_APP_ENTRY_STORAGE_KEY, String(timestampMs));
  } catch {
    // Ignore storage failures so app entry tracking never blocks UX.
  }
  return timestampMs;
}

export async function clearLastAppEntryAt(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LAST_APP_ENTRY_STORAGE_KEY);
  } catch {
    // Ignore storage failures on sign-out cleanup.
  }
}

