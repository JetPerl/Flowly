import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_CHART_KIND_BY_METRIC,
  normalizeChartKindByMetric,
  type ReportChartMetric,
} from '../domain/reportSelectors';
import type {
  ReportChartKind,
  ReportDateRange,
  ReportGroupBy,
  ReportPeriodPreset,
} from '../domain/reportTypes';

export const REPORT_CHART_KINDS_STORAGE_KEY = 'flowly:reportChartKinds';

interface ReportFilterState {
  selectedAccountId: number | null;
  periodPreset: ReportPeriodPreset;
  customRange: ReportDateRange | null;
  chartKindByMetric: Record<ReportChartMetric, ReportChartKind>;
  chartKindsHydrated: boolean;
  groupBy: ReportGroupBy;
  setSelectedAccountId: (accountId: number | null) => void;
  setPeriodPreset: (preset: ReportPeriodPreset) => void;
  setCustomRange: (range: ReportDateRange) => void;
  hydrateChartKinds: () => Promise<void>;
  setChartKind: (metric: ReportChartMetric, kind: ReportChartKind) => void;
  setGroupBy: (groupBy: ReportGroupBy) => void;
}

function persistChartKinds(
  chartKindByMetric: Record<ReportChartMetric, ReportChartKind>,
): void {
  AsyncStorage.setItem(
    REPORT_CHART_KINDS_STORAGE_KEY,
    JSON.stringify(chartKindByMetric),
  ).catch(err => {
    console.warn('Не удалось сохранить выбранные графики аналитики', err);
  });
}

export const useReportFilterStore = create<ReportFilterState>((set, get) => ({
  selectedAccountId: null,
  periodPreset: '1m',
  customRange: null,
  chartKindByMetric: { ...DEFAULT_CHART_KIND_BY_METRIC },
  chartKindsHydrated: false,
  groupBy: 'category',

  setSelectedAccountId: selectedAccountId => set({ selectedAccountId }),

  setPeriodPreset: periodPreset => set({ periodPreset }),

  setCustomRange: customRange => set({ customRange, periodPreset: 'custom' }),

  hydrateChartKinds: async () => {
    if (get().chartKindsHydrated) return;
    try {
      const stored = await AsyncStorage.getItem(REPORT_CHART_KINDS_STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        set({
          chartKindByMetric: normalizeChartKindByMetric(parsed),
          chartKindsHydrated: true,
        });
        return;
      }
    } catch (err) {
      console.warn('Не удалось загрузить выбранные графики аналитики', err);
    }
    set({ chartKindsHydrated: true });
  },

  setChartKind: (metric, kind) => {
    const next = {
      ...get().chartKindByMetric,
      [metric]: kind,
    };
    set({ chartKindByMetric: next });
    persistChartKinds(next);
  },

  setGroupBy: groupBy => set({ groupBy }),
}));
