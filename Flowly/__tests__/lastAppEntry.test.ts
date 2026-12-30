const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStorage.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockStorage.delete(key);
  }),
}));

import {
  clearLastAppEntryAt,
  formatLastAppEntry,
  LAST_APP_ENTRY_STORAGE_KEY,
  loadLastAppEntryAt,
  saveLastAppEntryAt,
} from '@/features/profile/domain/lastAppEntry';

describe('lastAppEntry', () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
  });

  describe('formatLastAppEntry', () => {
    it('formats December timestamp with zero-padded time', () => {
      const ts = new Date(2026, 11, 30, 2, 2).getTime();
      expect(formatLastAppEntry(ts)).toBe(
        'Последний вход: 30 дек. 2026 г., 02:02',
      );
    });

    it('formats May timestamp without a dot after month name', () => {
      const ts = new Date(2026, 4, 5, 9, 7).getTime();
      expect(formatLastAppEntry(ts)).toBe(
        'Последний вход: 5 мая 2026 г., 09:07',
      );
    });

    it('returns empty string for invalid timestamps', () => {
      expect(formatLastAppEntry(Number.NaN)).toBe('');
      expect(formatLastAppEntry(Number.POSITIVE_INFINITY)).toBe('');
    });
  });

  describe('storage helpers', () => {
    it('saves, loads, and clears the last app entry timestamp', async () => {
      expect(await loadLastAppEntryAt()).toBeNull();

      const ts = new Date(2026, 11, 30, 2, 2).getTime();
      const saved = await saveLastAppEntryAt(ts);
      expect(saved).toBe(ts);
      expect(mockStorage.get(LAST_APP_ENTRY_STORAGE_KEY)).toBe(String(ts));
      expect(await loadLastAppEntryAt()).toBe(ts);

      await clearLastAppEntryAt();
      expect(await loadLastAppEntryAt()).toBeNull();
    });
  });
});

