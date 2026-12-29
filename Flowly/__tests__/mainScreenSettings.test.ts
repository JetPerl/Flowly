import {
  areMainScreenSettingsDefault,
  createDefaultMainScreenSettings,
  getSliderStatsPeriodBounds,
  normalizeBlockOrder,
  normalizeMainScreenSettings,
} from '@/features/dashboard/domain/mainScreenSettings';
import { computeHistoryTotals } from '@/features/dashboard/domain/dashboardSelectors';
import type { HistoryItem, HistorySection } from '@/utils/operationHelpers';

const ratesMap = { BYN: 1, USD: 3.2 };

function makeHistoryItem(overrides: Partial<HistoryItem>): HistoryItem {
  return {
    id: '1',
    category: 'Еда',
    categoryId: 5,
    merchant: 'Кафе',
    amountLabel: '− 50 Br',
    amountValue: 50,
    currency: 'BYN',
    color: '#2BAF8C',
    account: 'Основная карта',
    accountId: 1,
    dateTime: '2026-12-10T12:00:00',
    timestamp: new Date(2026, 11, 10, 12, 0, 0).getTime(),
    type: 'expense',
    ...overrides,
  };
}

describe('features/dashboard/domain/mainScreenSettings', () => {
  it('returns defaults for invalid or empty raw settings', () => {
    const defaults = createDefaultMainScreenSettings();
    expect(normalizeMainScreenSettings(null)).toEqual(defaults);
    expect(normalizeMainScreenSettings('bad')).toEqual(defaults);
    expect(areMainScreenSettingsDefault(defaults)).toBe(true);
  });

  it('normalizes blockOrder, clamps operationsMaxCount, and preserves valid booleans', () => {
    expect(normalizeBlockOrder(['accountGroups', 'unknown', 'accountGroups'])).toEqual([
      'accountGroups',
      'operations',
      'spendingChart',
    ]);

    const normalized = normalizeMainScreenSettings({
      showSliderStats: false,
      sliderStatsPeriod: 'invalid-period',
      blockOrder: ['spendingChart'],
      visibleBlocks: { spendingChart: false, operations: false },
      operationsMaxCount: 99,
      operationAttributes: { showAccount: true, showDate: false },
    });

    expect(normalized.showSliderStats).toBe(false);
    expect(normalized.sliderStatsPeriod).toBe('all');
    expect(normalized.blockOrder).toEqual([
      'spendingChart',
      'operations',
      'accountGroups',
    ]);
    expect(normalized.visibleBlocks).toEqual({
      operations: true,
      spendingChart: false,
      accountGroups: true,
    });
    expect(normalized.operationsMaxCount).toBe(5);
    expect(normalized.operationAttributes.showAccount).toBe(true);
    expect(normalized.operationAttributes.showDate).toBe(false);
    expect(normalized.operationAttributes.showTime).toBe(true);
    expect(areMainScreenSettingsDefault(normalized)).toBe(false);

    expect(normalizeMainScreenSettings({ operationsMaxCount: 0 }).operationsMaxCount).toBe(1);
    expect(normalizeMainScreenSettings({ operationsMaxCount: 3.2 }).operationsMaxCount).toBe(3);

    const withHidden = normalizeMainScreenSettings({
      hiddenOperationIds: [' 12 ', '12', '', 42, '99'],
    });
    expect(withHidden.hiddenOperationIds).toEqual(['12', '99']);
    expect(areMainScreenSettingsDefault(withHidden)).toBe(false);
  });

  it('computes accurate period bounds including Sunday week start on Monday', () => {
    expect(getSliderStatsPeriodBounds('all')).toBeNull();

    // Sunday, December 13, 2026
    const sunday = new Date(2026, 11, 13, 15, 30, 0);

    const dayBounds = getSliderStatsPeriodBounds('day', sunday)!;
    expect(new Date(dayBounds.startMs).getDate()).toBe(13);
    expect(new Date(dayBounds.startMs).getHours()).toBe(0);
    expect(new Date(dayBounds.endMs).getDate()).toBe(13);
    expect(new Date(dayBounds.endMs).getHours()).toBe(23);

    const weekBounds = getSliderStatsPeriodBounds('week', sunday)!;
    const weekStart = new Date(weekBounds.startMs);
    const weekEnd = new Date(weekBounds.endMs);
    expect(weekStart.getDay()).toBe(1); // Monday
    expect(weekStart.getDate()).toBe(7);
    expect(weekEnd.getDay()).toBe(0); // Sunday
    expect(weekEnd.getDate()).toBe(13);

    const monthBounds = getSliderStatsPeriodBounds('month', sunday)!;
    expect(new Date(monthBounds.startMs).getDate()).toBe(1);
    expect(new Date(monthBounds.endMs).getDate()).toBe(31);

    const yearBounds = getSliderStatsPeriodBounds('year', sunday)!;
    expect(new Date(yearBounds.startMs).getMonth()).toBe(0);
    expect(new Date(yearBounds.startMs).getDate()).toBe(1);
    expect(new Date(yearBounds.endMs).getMonth()).toBe(11);
    expect(new Date(yearBounds.endMs).getDate()).toBe(31);
  });

  it('filters computeHistoryTotals by period and pre-seeds accountIds with zero', () => {
    const refDate = new Date(2026, 11, 13, 15, 0, 0); // Sunday, Dec 13, 2026
    const sections: HistorySection[] = [
      {
        id: 'ops',
        dateLabel: 'ops',
        totalLabel: '',
        items: [
          makeHistoryItem({
            id: 'today',
            type: 'income',
            amountValue: 100,
            accountId: 1,
            timestamp: new Date(2026, 11, 13, 10, 0, 0).getTime(),
          }),
          makeHistoryItem({
            id: 'this-week',
            type: 'expense',
            amountValue: 20,
            accountId: 1,
            timestamp: new Date(2026, 11, 8, 10, 0, 0).getTime(), // Tue Dec 8
          }),
          makeHistoryItem({
            id: 'this-month',
            type: 'expense',
            amountValue: 30,
            accountId: 1,
            timestamp: new Date(2026, 11, 2, 10, 0, 0).getTime(), // Wed Dec 2
          }),
          makeHistoryItem({
            id: 'this-year',
            type: 'expense',
            amountValue: 40,
            accountId: 1,
            timestamp: new Date(2026, 2, 15, 10, 0, 0).getTime(), // Mar 15 2026
          }),
          makeHistoryItem({
            id: 'last-year',
            type: 'expense',
            amountValue: 500,
            accountId: 1,
            timestamp: new Date(2025, 11, 20, 10, 0, 0).getTime(), // Dec 20 2025
          }),
        ],
      },
    ];

    const dayTotals = computeHistoryTotals(sections, ratesMap, 'BYN', 'day', refDate, [1, 2]);
    expect(dayTotals.all).toEqual({ income: 100, expense: 0, currency: 'BYN' });
    expect(dayTotals.perAccount[2]).toEqual({ income: 0, expense: 0, currency: 'BYN' });

    const weekTotals = computeHistoryTotals(sections, ratesMap, 'BYN', 'week', refDate, [1, 2]);
    expect(weekTotals.all).toEqual({ income: 100, expense: 20, currency: 'BYN' });

    const monthTotals = computeHistoryTotals(sections, ratesMap, 'BYN', 'month', refDate, [1, 2]);
    expect(monthTotals.all).toEqual({ income: 100, expense: 50, currency: 'BYN' });

    const yearTotals = computeHistoryTotals(sections, ratesMap, 'BYN', 'year', refDate, [1, 2]);
    expect(yearTotals.all).toEqual({ income: 100, expense: 90, currency: 'BYN' });

    const allTotals = computeHistoryTotals(sections, ratesMap, 'BYN', 'all', refDate, [1, 2]);
    expect(allTotals.all).toEqual({ income: 100, expense: 590, currency: 'BYN' });
  });
});

