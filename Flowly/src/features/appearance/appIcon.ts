import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ImageSourcePropType } from 'react-native';
import { create } from 'zustand';
import {
  getAppIconName,
  isNativeModuleAvailable,
  setAppIconName,
} from '../../../modules/flowly-app-icon';

export type AppIconId = 'default' | 'dark';

export interface AppIconOption {
  id: AppIconId;
  title: string;
  subtitle: string;
  nativeName: string | null;
  preview: ImageSourcePropType;
}

export const APP_ICON_STORAGE_KEY = '@flowly/app_icon_preference';

export const APP_ICON_LABELS: Record<AppIconId, string> = {
  default: 'Стандартный',
  dark: 'Тёмный',
};

export const APP_ICON_OPTIONS: readonly AppIconOption[] = [
  {
    id: 'default',
    title: APP_ICON_LABELS.default,
    subtitle: 'Тёмный кошелёк на светлом фоне',
    nativeName: null,
    preview: require('../../../assets/app_icon_light.png'),
  },
  {
    id: 'dark',
    title: APP_ICON_LABELS.dark,
    subtitle: 'Светлый кошелёк на тёмном фоне',
    nativeName: 'AppIconDark',
    preview: require('../../../assets/app_icon_dark.png'),
  },
];

export interface SetAppIconResult {
  ok: boolean;
  appliedNatively: boolean;
  error?: string;
}

function mapNativeNameToId(nativeName: string | null): AppIconId {
  return nativeName === 'AppIconDark' ? 'dark' : 'default';
}

function parseStoredId(raw: string | null): AppIconId {
  return raw === 'dark' ? 'dark' : 'default';
}

interface AppIconStoreState {
  iconId: AppIconId;
  hydrated: boolean;
  isChanging: boolean;
  hydrate: () => Promise<void>;
  setAppIcon: (nextId: AppIconId) => Promise<SetAppIconResult>;
}

export const useAppIconStore = create<AppIconStoreState>((set, get) => ({
  iconId: 'default',
  hydrated: false,
  isChanging: false,

  hydrate: async () => {
    try {
      if (isNativeModuleAvailable()) {
        const activeId = mapNativeNameToId(getAppIconName());
        set({ iconId: activeId, hydrated: true });
        await AsyncStorage.setItem(APP_ICON_STORAGE_KEY, activeId).catch(
          () => {},
        );
        return;
      }

      const stored = await AsyncStorage.getItem(APP_ICON_STORAGE_KEY);
      set({ iconId: parseStoredId(stored), hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  setAppIcon: async (nextId: AppIconId) => {
    const state = get();
    if (state.isChanging) {
      return { ok: false, appliedNatively: false };
    }
    if (state.iconId === nextId && isNativeModuleAvailable()) {
      return { ok: true, appliedNatively: true };
    }

    const option = APP_ICON_OPTIONS.find(item => item.id === nextId);
    if (!option) {
      return { ok: false, appliedNatively: false, error: 'Неизвестный значок.' };
    }

    set({ isChanging: true });
    try {
      const { appliedNatively, activeIconName } = await setAppIconName(
        option.nativeName,
      );
      const resolvedId = appliedNatively
        ? mapNativeNameToId(activeIconName)
        : nextId;
      await AsyncStorage.setItem(APP_ICON_STORAGE_KEY, resolvedId).catch(
        () => {},
      );
      set({ iconId: resolvedId, isChanging: false });
      return { ok: true, appliedNatively };
    } catch (error) {
      set({ isChanging: false });
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось применить значок приложения.';
      return { ok: false, appliedNatively: false, error: message };
    }
  },
}));

