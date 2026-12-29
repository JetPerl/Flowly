import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_OPERATION_ROW_ATTRIBUTES,
  createDefaultMainScreenSettings,
  normalizeBlockOrder,
  normalizeMainScreenSettings,
  type MainScreenBlockId,
  type MainScreenSettings,
  type OperationRowAttributes,
  type OperationsMaxCount,
  type SliderStatsPeriod,
} from '../domain/mainScreenSettings';

export const MAIN_SCREEN_SETTINGS_STORAGE_KEY = 'flowly:mainScreenSettings';

export interface MainScreenSettingsStoreState {
  settings: MainScreenSettings;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setShowSliderStats: (show: boolean) => void;
  setSliderStatsPeriod: (period: SliderStatsPeriod) => void;
  setBlockOrder: (nextOrder: MainScreenBlockId[]) => void;
  setBlockVisible: (blockId: MainScreenBlockId, visible: boolean) => void;
  setOperationsMaxCount: (count: OperationsMaxCount) => void;
  setOperationAttribute: <K extends keyof OperationRowAttributes>(
    key: K,
    value: boolean,
  ) => void;
  resetOperationAttributes: () => void;
  hideOperation: (id: string) => void;
  unhideAllOperations: () => void;
  resetSettings: () => void;
}

function persistSettings(settings: MainScreenSettings): void {
  AsyncStorage.setItem(
    MAIN_SCREEN_SETTINGS_STORAGE_KEY,
    JSON.stringify(settings),
  ).catch(err => {
    console.warn('Не удалось сохранить параметры главного экрана', err);
  });
}

export const useMainScreenSettingsStore = create<MainScreenSettingsStoreState>(
  (set, get) => ({
    settings: createDefaultMainScreenSettings(),
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;
      try {
        const stored = await AsyncStorage.getItem(
          MAIN_SCREEN_SETTINGS_STORAGE_KEY,
        );
        if (stored) {
          const parsed = JSON.parse(stored);
          set({
            settings: normalizeMainScreenSettings(parsed),
            hydrated: true,
          });
          return;
        }
      } catch (err) {
        console.warn('Не удалось загрузить параметры главного экрана', err);
      }
      set({ hydrated: true });
    },

    setShowSliderStats: (show: boolean) => {
      const current = get().settings;
      if (current.showSliderStats === show) return;
      const next: MainScreenSettings = { ...current, showSliderStats: show };
      set({ settings: next });
      persistSettings(next);
    },

    setSliderStatsPeriod: (period: SliderStatsPeriod) => {
      const current = get().settings;
      if (current.sliderStatsPeriod === period) return;
      const next: MainScreenSettings = { ...current, sliderStatsPeriod: period };
      set({ settings: next });
      persistSettings(next);
    },

    setBlockOrder: (nextOrder: MainScreenBlockId[]) => {
      const current = get().settings;
      const normalized = normalizeBlockOrder(nextOrder);
      const next: MainScreenSettings = { ...current, blockOrder: normalized };
      set({ settings: next });
      persistSettings(next);
    },

    setBlockVisible: (blockId: MainScreenBlockId, visible: boolean) => {
      if (blockId === 'operations' && !visible) return;
      const current = get().settings;
      if (current.visibleBlocks[blockId] === visible) return;
      const next: MainScreenSettings = {
        ...current,
        visibleBlocks: {
          ...current.visibleBlocks,
          [blockId]: visible,
        },
      };
      set({ settings: next });
      persistSettings(next);
    },

    setOperationsMaxCount: (count: OperationsMaxCount) => {
      const current = get().settings;
      if (current.operationsMaxCount === count) return;
      const next: MainScreenSettings = {
        ...current,
        operationsMaxCount: count,
      };
      set({ settings: next });
      persistSettings(next);
    },

    setOperationAttribute: (key, value) => {
      const current = get().settings;
      if (current.operationAttributes[key] === value) return;
      const next: MainScreenSettings = {
        ...current,
        operationAttributes: {
          ...current.operationAttributes,
          [key]: value,
        },
      };
      set({ settings: next });
      persistSettings(next);
    },

    resetOperationAttributes: () => {
      const current = get().settings;
      const next: MainScreenSettings = {
        ...current,
        operationAttributes: { ...DEFAULT_OPERATION_ROW_ATTRIBUTES },
      };
      set({ settings: next });
      persistSettings(next);
    },

    hideOperation: (id: string) => {
      const trimmed = id.trim();
      if (!trimmed) return;
      const current = get().settings;
      if (current.hiddenOperationIds.includes(trimmed)) return;
      const next: MainScreenSettings = {
        ...current,
        hiddenOperationIds: [...current.hiddenOperationIds, trimmed],
      };
      set({ settings: next });
      persistSettings(next);
    },

    unhideAllOperations: () => {
      const current = get().settings;
      if (current.hiddenOperationIds.length === 0) return;
      const next: MainScreenSettings = {
        ...current,
        hiddenOperationIds: [],
      };
      set({ settings: next });
      persistSettings(next);
    },

    resetSettings: () => {
      const next = createDefaultMainScreenSettings();
      set({ settings: next });
      AsyncStorage.removeItem(MAIN_SCREEN_SETTINGS_STORAGE_KEY).catch(err => {
        console.warn('Не удалось сбросить параметры главного экрана', err);
      });
    },
  }),
);

