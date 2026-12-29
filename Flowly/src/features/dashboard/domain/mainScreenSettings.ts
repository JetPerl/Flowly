export type SliderStatsPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

export const SLIDER_STATS_PERIOD_OPTIONS: readonly {
  value: SliderStatsPeriod;
  label: string;
}[] = [
  { value: 'day', label: 'За день' },
  { value: 'week', label: 'За неделю' },
  { value: 'month', label: 'За месяц' },
  { value: 'year', label: 'За год' },
  { value: 'all', label: 'За всё время' },
];

const VALID_SLIDER_STATS_PERIODS = new Set<SliderStatsPeriod>(
  SLIDER_STATS_PERIOD_OPTIONS.map(option => option.value),
);

export type MainScreenBlockId = 'operations' | 'spendingChart' | 'accountGroups';

export const MAIN_SCREEN_BLOCK_IDS: readonly MainScreenBlockId[] = [
  'operations',
  'spendingChart',
  'accountGroups',
];

const VALID_BLOCK_IDS = new Set<MainScreenBlockId>(MAIN_SCREEN_BLOCK_IDS);

export type OperationsMaxCount = 1 | 2 | 3 | 4 | 5;

export const OPERATIONS_MAX_COUNT_OPTIONS: readonly OperationsMaxCount[] = [
  1, 2, 3, 4, 5,
];

export interface OperationRowAttributes {
  showDate: boolean;
  showTime: boolean;
  showAccount: boolean;
  showRecipient: boolean;
  showNote: boolean;
  showTags: boolean;
  showPlace: boolean;
  showBadges: boolean;
}

export const DEFAULT_OPERATION_ROW_ATTRIBUTES: OperationRowAttributes = {
  showDate: true,
  showTime: true,
  showAccount: false,
  showRecipient: true,
  showNote: true,
  showTags: false,
  showPlace: false,
  showBadges: true,
};

export interface MainScreenSettings {
  showSliderStats: boolean;
  sliderStatsPeriod: SliderStatsPeriod;
  blockOrder: MainScreenBlockId[];
  visibleBlocks: Record<MainScreenBlockId, boolean>;
  operationsMaxCount: OperationsMaxCount;
  operationAttributes: OperationRowAttributes;
  hiddenOperationIds: string[];
}

export const DEFAULT_MAIN_SCREEN_SETTINGS: MainScreenSettings = {
  showSliderStats: true,
  sliderStatsPeriod: 'all',
  blockOrder: [...MAIN_SCREEN_BLOCK_IDS],
  visibleBlocks: {
    operations: true,
    spendingChart: true,
    accountGroups: true,
  },
  operationsMaxCount: 5,
  operationAttributes: { ...DEFAULT_OPERATION_ROW_ATTRIBUTES },
  hiddenOperationIds: [],
};

export function createDefaultMainScreenSettings(): MainScreenSettings {
  return {
    showSliderStats: DEFAULT_MAIN_SCREEN_SETTINGS.showSliderStats,
    sliderStatsPeriod: DEFAULT_MAIN_SCREEN_SETTINGS.sliderStatsPeriod,
    blockOrder: [...DEFAULT_MAIN_SCREEN_SETTINGS.blockOrder],
    visibleBlocks: { ...DEFAULT_MAIN_SCREEN_SETTINGS.visibleBlocks },
    operationsMaxCount: DEFAULT_MAIN_SCREEN_SETTINGS.operationsMaxCount,
    operationAttributes: { ...DEFAULT_MAIN_SCREEN_SETTINGS.operationAttributes },
    hiddenOperationIds: [],
  };
}

export function normalizeBlockOrder(order: unknown): MainScreenBlockId[] {
  const result: MainScreenBlockId[] = [];
  if (Array.isArray(order)) {
    for (const item of order) {
      if (
        typeof item === 'string' &&
        VALID_BLOCK_IDS.has(item as MainScreenBlockId) &&
        !result.includes(item as MainScreenBlockId)
      ) {
        result.push(item as MainScreenBlockId);
      }
    }
  }
  for (const blockId of MAIN_SCREEN_BLOCK_IDS) {
    if (!result.includes(blockId)) {
      result.push(blockId);
    }
  }
  return result;
}

function normalizeOperationsMaxCount(raw: unknown): OperationsMaxCount {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_MAIN_SCREEN_SETTINGS.operationsMaxCount;
  }
  const rounded = Math.round(raw);
  if (rounded <= 1) return 1;
  if (rounded === 2) return 2;
  if (rounded === 3) return 3;
  if (rounded === 4) return 4;
  return 5;
}

export function normalizeMainScreenSettings(raw: unknown): MainScreenSettings {
  const defaults = createDefaultMainScreenSettings();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;

  const showSliderStats =
    typeof obj.showSliderStats === 'boolean'
      ? obj.showSliderStats
      : defaults.showSliderStats;

  const sliderStatsPeriod =
    typeof obj.sliderStatsPeriod === 'string' &&
    VALID_SLIDER_STATS_PERIODS.has(obj.sliderStatsPeriod as SliderStatsPeriod)
      ? (obj.sliderStatsPeriod as SliderStatsPeriod)
      : defaults.sliderStatsPeriod;

  const blockOrder = normalizeBlockOrder(obj.blockOrder);

  const visibleBlocksRaw =
    obj.visibleBlocks && typeof obj.visibleBlocks === 'object'
      ? (obj.visibleBlocks as Record<string, unknown>)
      : {};
  const visibleBlocks: Record<MainScreenBlockId, boolean> = {
    operations: true,
    spendingChart:
      typeof visibleBlocksRaw.spendingChart === 'boolean'
        ? visibleBlocksRaw.spendingChart
        : defaults.visibleBlocks.spendingChart,
    accountGroups:
      typeof visibleBlocksRaw.accountGroups === 'boolean'
        ? visibleBlocksRaw.accountGroups
        : defaults.visibleBlocks.accountGroups,
  };

  const operationsMaxCount = normalizeOperationsMaxCount(obj.operationsMaxCount);

  const attrsRaw =
    obj.operationAttributes && typeof obj.operationAttributes === 'object'
      ? (obj.operationAttributes as Record<string, unknown>)
      : {};
  const operationAttributes: OperationRowAttributes = {
    showDate:
      typeof attrsRaw.showDate === 'boolean'
        ? attrsRaw.showDate
        : defaults.operationAttributes.showDate,
    showTime:
      typeof attrsRaw.showTime === 'boolean'
        ? attrsRaw.showTime
        : defaults.operationAttributes.showTime,
    showAccount:
      typeof attrsRaw.showAccount === 'boolean'
        ? attrsRaw.showAccount
        : defaults.operationAttributes.showAccount,
    showRecipient:
      typeof attrsRaw.showRecipient === 'boolean'
        ? attrsRaw.showRecipient
        : defaults.operationAttributes.showRecipient,
    showNote:
      typeof attrsRaw.showNote === 'boolean'
        ? attrsRaw.showNote
        : defaults.operationAttributes.showNote,
    showTags:
      typeof attrsRaw.showTags === 'boolean'
        ? attrsRaw.showTags
        : defaults.operationAttributes.showTags,
    showPlace:
      typeof attrsRaw.showPlace === 'boolean'
        ? attrsRaw.showPlace
        : defaults.operationAttributes.showPlace,
    showBadges:
      typeof attrsRaw.showBadges === 'boolean'
        ? attrsRaw.showBadges
        : defaults.operationAttributes.showBadges,
  };

  const hiddenOperationIds: string[] = [];
  if (Array.isArray(obj.hiddenOperationIds)) {
    for (const rawId of obj.hiddenOperationIds) {
      if (typeof rawId === 'string') {
        const trimmed = rawId.trim();
        if (trimmed && !hiddenOperationIds.includes(trimmed)) {
          hiddenOperationIds.push(trimmed);
        }
      }
    }
  }

  return {
    showSliderStats,
    sliderStatsPeriod,
    blockOrder,
    visibleBlocks,
    operationsMaxCount,
    operationAttributes,
    hiddenOperationIds,
  };
}

export function areMainScreenSettingsDefault(
  settings: MainScreenSettings,
): boolean {
  const defaults = DEFAULT_MAIN_SCREEN_SETTINGS;
  if (settings.showSliderStats !== defaults.showSliderStats) return false;
  if (settings.sliderStatsPeriod !== defaults.sliderStatsPeriod) return false;
  if (settings.operationsMaxCount !== defaults.operationsMaxCount) return false;
  if (settings.hiddenOperationIds.length > 0) return false;

  if (settings.blockOrder.length !== defaults.blockOrder.length) return false;
  for (let i = 0; i < defaults.blockOrder.length; i += 1) {
    if (settings.blockOrder[i] !== defaults.blockOrder[i]) return false;
  }

  for (const blockId of MAIN_SCREEN_BLOCK_IDS) {
    if (settings.visibleBlocks[blockId] !== defaults.visibleBlocks[blockId]) {
      return false;
    }
  }

  const attrKeys = Object.keys(
    DEFAULT_OPERATION_ROW_ATTRIBUTES,
  ) as (keyof OperationRowAttributes)[];
  for (const key of attrKeys) {
    if (settings.operationAttributes[key] !== defaults.operationAttributes[key]) {
      return false;
    }
  }

  return true;
}

export function getSliderStatsPeriodBounds(
  period: SliderStatsPeriod,
  referenceDate: Date = new Date(),
): { startMs: number; endMs: number } | null {
  if (period === 'all') return null;

  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const date = referenceDate.getDate();

  if (period === 'day') {
    const start = new Date(year, month, date, 0, 0, 0, 0);
    const end = new Date(year, month, date, 23, 59, 59, 999);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }

  if (period === 'week') {
    const day = referenceDate.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const mondayDate = date + diffToMonday;
    const start = new Date(year, month, mondayDate, 0, 0, 0, 0);
    const end = new Date(year, month, mondayDate + 6, 23, 59, 59, 999);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }

  if (period === 'month') {
    const start = new Date(year, month, 1, 0, 0, 0, 0);
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }

  // 'year'
  const start = new Date(year, 0, 1, 0, 0, 0, 0);
  const end = new Date(year, 11, 31, 23, 59, 59, 999);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

