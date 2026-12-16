import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedColorScheme = 'light' | 'dark';

export const THEME_PREFERENCE_STORAGE_KEY = 'flowly:themePreference';

export const THEME_PREFERENCE_LABELS: Record<ThemePreference, string> = {
  light: 'Светлая',
  dark: 'Тёмная',
  system: 'Системная',
};

export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined,
): ResolvedColorScheme {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

function applyNativeColorScheme(preference: ThemePreference): void {
  try {
    if (typeof Appearance?.setColorScheme === 'function') {
      Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
    }
  } catch {
    // Ignore on platforms that do not support runtime color scheme override.
  }
}

export interface ThemePreferenceContextValue {
  preference: ThemePreference;
  resolvedScheme: ResolvedColorScheme;
  setPreference: (next: ThemePreference) => Promise<void>;
}

const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

export const ThemePreferenceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(THEME_PREFERENCE_STORAGE_KEY)
      .then(stored => {
        if (cancelled) return;
        const parsed = parseThemePreference(stored);
        setPreferenceState(parsed);
        applyNativeColorScheme(parsed);
      })
      .catch(() => {
        // Fallback to system preference on storage read failure.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback(async (next: ThemePreference) => {
    setPreferenceState(next);
    applyNativeColorScheme(next);
    try {
      await AsyncStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, next);
    } catch {
      // Keep in-memory & native preference even if persistence fails.
    }
  }, []);

  const resolvedScheme = resolveColorScheme(preference, systemScheme);

  const value = useMemo<ThemePreferenceContextValue>(
    () => ({
      preference,
      resolvedScheme,
      setPreference,
    }),
    [preference, resolvedScheme, setPreference],
  );

  return (
    <ThemePreferenceContext.Provider value={value}>
      {children}
    </ThemePreferenceContext.Provider>
  );
};

export function useThemePreference(): ThemePreferenceContextValue {
  const ctx = useContext(ThemePreferenceContext);
  const systemScheme = useColorScheme();
  const fallbackSetPreference = useCallback(async (next: ThemePreference) => {
    applyNativeColorScheme(next);
  }, []);

  if (ctx) {
    return ctx;
  }

  return {
    preference: 'system',
    resolvedScheme: systemScheme === 'dark' ? 'dark' : 'light',
    setPreference: fallbackSetPreference,
  };
}

export function useResolvedColorScheme(): ResolvedColorScheme {
  const ctx = useContext(ThemePreferenceContext);
  const systemScheme = useColorScheme();
  if (ctx) {
    return ctx.resolvedScheme;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}
