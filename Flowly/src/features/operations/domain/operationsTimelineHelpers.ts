import type { HistoryItem, HistorySection } from '@/utils/operationHelpers';

export const PINNED_SECTION_ID = '__pinned__';
export const PINNED_MONTH_KEY = 'pinned';

export interface DayFeedSection extends HistorySection {
  monthKey: string;
}

export interface MonthTabItem {
  monthKey: string;
  label: string;
  firstSectionIndex: number;
}

const MONTHS_NOMINATIVE_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

export function parseDateKeyParts(
  dateKey: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function extractMonthKey(dateKey: string): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return 'unknown';
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
}

export function formatDayHeaderRu(
  dateKey: string,
  currentYear: number = new Date().getFullYear(),
): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return dateKey;
  const monthName = MONTHS_GENITIVE_RU[parts.month - 1] ?? '';
  if (parts.year === currentYear) {
    return `${parts.day} ${monthName}`;
  }
  return `${parts.day} ${monthName} ${parts.year} г.`;
}

export function formatMonthTabLabelRu(
  monthKey: string,
  currentYear: number = new Date().getFullYear(),
): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const monthName = MONTHS_NOMINATIVE_RU[month - 1];
  if (!monthName) return monthKey;
  if (year === currentYear) {
    return monthName;
  }
  return `${monthName} ${year} г.`;
}

export function formatOperationTimeHHMM(item: Pick<HistoryItem, 'timestamp' | 'dateTime'>): string {
  let date: Date | null = null;
  if (typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)) {
    date = new Date(item.timestamp);
  } else if (item.dateTime) {
    const parsed = new Date(item.dateTime);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }
  if (!date || Number.isNaN(date.getTime())) {
    return '';
  }
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatOperationOrgAndNote(item: HistoryItem): string {
  const isTransfer = item.type === 'transfer' || Boolean(item.transferId);
  if (isTransfer) {
    return (item.note || '').trim();
  }
  const orgPart = (item.recipient || item.merchant || '').trim();
  const notePart = (item.note || '').trim();
  if (!orgPart && !notePart) return '';
  if (orgPart && notePart) return `${orgPart} – ${notePart}`;
  return orgPart || notePart;
}

/**
 * Builds chronological left-to-right month tabs (oldest -> newest, matching reference)
 * where each tab points to the first (newest) day section belonging to that month.
 */
export function buildMonthTabsFromSections(
  sections: readonly DayFeedSection[],
  currentYear: number = new Date().getFullYear(),
): MonthTabItem[] {
  const firstIndexByMonth = new Map<string, number>();

  sections.forEach((section, index) => {
    if (
      !section.monthKey ||
      section.monthKey === 'unknown' ||
      section.monthKey === PINNED_MONTH_KEY
    ) {
      return;
    }
    if (!firstIndexByMonth.has(section.monthKey)) {
      firstIndexByMonth.set(section.monthKey, index);
    }
  });

  return Array.from(firstIndexByMonth.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([monthKey, firstSectionIndex]) => ({
      monthKey,
      label: formatMonthTabLabelRu(monthKey, currentYear),
      firstSectionIndex,
    }));
}

/**
 * Computes the exact Y offset of a target day section in FlatList content space
 * if all preceding sections have reported their rendered heights.
 * Returns null if any preceding section has not been measured yet.
 */
export function computeSectionTopOffset(
  sections: readonly DayFeedSection[],
  sectionHeightsById: Readonly<Record<string, number | undefined>>,
  contentTopOffset: number,
  targetIndex: number,
): number | null {
  if (targetIndex < 0 || targetIndex >= sections.length) return null;
  let cursorY = contentTopOffset;
  for (let i = 0; i < targetIndex; i += 1) {
    const h = sectionHeightsById[sections[i].id];
    if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) {
      return null;
    }
    cursorY += h;
  }
  return cursorY;
}

/**
 * Determines the topmost visible day section directly underneath the sticky header (`probeY`).
 *
 * Returns null when preceding sections are not measured yet so the caller can
 * fall back cleanly to FlatList viewability tokens.
 */
export function resolveTopSectionAtScrollOffset(
  sections: readonly DayFeedSection[],
  sectionHeightsById: Readonly<Record<string, number | undefined>>,
  contentTopOffset: number,
  probeY: number,
): DayFeedSection | null {
  if (sections.length === 0) return null;
  if (probeY <= contentTopOffset) {
    return sections[0];
  }

  let cursorY = contentTopOffset;

  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i];
    const h = sectionHeightsById[section.id];
    if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) {
      return null;
    }

    const sectionBottom = cursorY + h;
    if (sectionBottom > probeY) {
      return section;
    }
    cursorY = sectionBottom;
  }

  return sections[sections.length - 1];
}

/**
 * Determines the active month key corresponding to the topmost visible day section
 * directly underneath the sticky header + month strip (`probeY`).
 *
 * Returns null when preceding sections are not measured yet so the caller can
 * fall back cleanly to FlatList viewability tokens.
 */
export function resolveActiveMonthAtScrollOffset(
  sections: readonly DayFeedSection[],
  sectionHeightsById: Readonly<Record<string, number | undefined>>,
  contentTopOffset: number,
  probeY: number,
): string | null {
  const section = resolveTopSectionAtScrollOffset(
    sections,
    sectionHeightsById,
    contentTopOffset,
    probeY,
  );
  if (!section) return null;
  if (section.monthKey === PINNED_MONTH_KEY) {
    const firstRegular = sections.find(
      s => s.monthKey && s.monthKey !== 'unknown' && s.monthKey !== PINNED_MONTH_KEY,
    );
    return firstRegular?.monthKey ?? null;
  }
  if (section.monthKey && section.monthKey !== 'unknown') {
    return section.monthKey;
  }
  return null;
}

/**
 * Builds prefix-sum bottom offsets for the consecutive measured prefix of sections.
 * Stops at the first unmeasured section so callers can detect unmeasured regions in O(1).
 */
export function buildMeasuredSectionBottoms(
  sections: readonly DayFeedSection[],
  sectionHeightsById: Readonly<Record<string, number | undefined>>,
): number[] {
  const bottoms: number[] = [];
  let cursor = 0;
  for (let i = 0; i < sections.length; i += 1) {
    const h = sectionHeightsById[sections[i].id];
    if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) {
      break;
    }
    cursor += h;
    bottoms.push(cursor);
  }
  return bottoms;
}

/**
 * Worklet-safe O(log N) binary search over prefix-sum section bottoms.
 * Returns -1 when the probe lies in an unmeasured section tail or when there are no sections.
 */
export function resolveTopSectionIndexFromBottoms(
  bottoms: readonly number[],
  totalSections: number,
  contentTopOffset: number,
  probeY: number,
): number {
  'worklet';
  if (totalSections <= 0) return -1;
  if (probeY <= contentTopOffset) return 0;

  const count = bottoms.length;
  if (count === 0) return -1;

  const relativeY = probeY - contentTopOffset;
  if (relativeY >= bottoms[count - 1]) {
    return count === totalSections ? totalSections - 1 : -1;
  }

  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bottoms[mid] > relativeY) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return lo;
}

