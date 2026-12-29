import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { queryClient } from '@/core/query/queryClient';
import { queryKeys } from '@/core/query/queryKeys';
import {
  buildDefaultConverterCurrencies,
  reorderConverterCurrencies,
} from './converterHelpers';

export const CONVERTER_STORAGE_KEY = 'flowly:converterCurrencies';

export interface ConverterStoreState {
  currencies: string[];
  hydrated: boolean;
  lastAddedCurrency: string | null;
  hydrate: (mainCurrency: string) => Promise<void>;
  setFromServer: (currencies: string[]) => void;
  addCurrency: (code: string) => void;
  removeCurrency: (code: string) => void;
  reorderCurrencies: (nextOrder: string[]) => void;
  clearLastAdded: () => void;
  reset: () => Promise<void>;
}

function persistCurrencies(currencies: string[]): void {
  queryClient.setQueryData<string[]>(queryKeys.converter.currencies(), currencies);
  AsyncStorage.setItem(CONVERTER_STORAGE_KEY, JSON.stringify(currencies)).catch(err => {
    console.warn('Не удалось сохранить список валют конвертера', err);
  });
}

function normalizeList(items: readonly string[]): string[] {
  const unique: string[] = [];
  for (const item of items) {
    if (typeof item === 'string' && item.trim()) {
      const upper = item.trim().toUpperCase();
      if (!unique.includes(upper)) {
        unique.push(upper);
      }
    }
  }
  return unique;
}

export const useConverterStore = create<ConverterStoreState>((set, get) => ({
  currencies: [],
  hydrated: false,
  lastAddedCurrency: null,

  hydrate: async (mainCurrency: string) => {
    if (get().hydrated) return;

    const cachedQuery = queryClient.getQueryData<string[]>(queryKeys.converter.currencies());
    if (Array.isArray(cachedQuery) && cachedQuery.length > 0) {
      const unique = normalizeList(cachedQuery);
      if (unique.length > 0) {
        set({ currencies: unique, hydrated: true });
        return;
      }
    }

    try {
      const stored = await AsyncStorage.getItem(CONVERTER_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const unique = normalizeList(parsed);
          if (unique.length > 0) {
            set({ currencies: unique, hydrated: true });
            return;
          }
        }
      }
    } catch (err) {
      console.warn('Не удалось загрузить список валют конвертера', err);
    }

    const defaults = buildDefaultConverterCurrencies(mainCurrency);
    set({ currencies: defaults, hydrated: true });
  },

  setFromServer: (currencies: string[]) => {
    const unique = normalizeList(currencies);
    if (unique.length === 0) return;
    set({ currencies: unique, hydrated: true });
    persistCurrencies(unique);
  },

  addCurrency: (code: string) => {
    const upper = code.trim().toUpperCase();
    if (!upper) return;
    const current = get().currencies;
    if (current.includes(upper)) {
      set({ lastAddedCurrency: upper });
      return;
    }
    const next = [...current, upper];
    set({ currencies: next, lastAddedCurrency: upper });
    persistCurrencies(next);
  },

  removeCurrency: (code: string) => {
    const upper = code.trim().toUpperCase();
    const current = get().currencies;
    if (current.length <= 1 || !current.includes(upper)) return;
    const next = current.filter(item => item !== upper);
    set({ currencies: next });
    persistCurrencies(next);
  },

  reorderCurrencies: (nextOrder: string[]) => {
    const current = get().currencies;
    const next = reorderConverterCurrencies(current, nextOrder);
    if (next.length === 0) return;
    set({ currencies: next });
    persistCurrencies(next);
  },

  clearLastAdded: () => {
    if (get().lastAddedCurrency !== null) {
      set({ lastAddedCurrency: null });
    }
  },

  reset: async () => {
    set({ currencies: [], hydrated: false, lastAddedCurrency: null });
    try {
      await AsyncStorage.removeItem(CONVERTER_STORAGE_KEY);
    } catch (err) {
      console.warn('Не удалось очистить список валют конвертера', err);
    }
  },
}));
