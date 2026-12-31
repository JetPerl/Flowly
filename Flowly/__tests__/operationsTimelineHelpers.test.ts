import {
  PINNED_MONTH_KEY,
  PINNED_SECTION_ID,
  buildMeasuredSectionBottoms,
  buildMonthTabsFromSections,
  computeSectionTopOffset,
  formatDayHeaderRu,
  formatMonthTabLabelRu,
  formatOperationOrgAndNote,
  formatOperationTimeHHMM,
  resolveActiveMonthAtScrollOffset,
  resolveTopSectionAtScrollOffset,
  resolveTopSectionIndexFromBottoms,
  type DayFeedSection,
} from '@/features/operations/domain/operationsTimelineHelpers';
import type { HistoryItem } from '@/utils/operationHelpers';

function makeOp(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id: '1',
    category: 'Продукты',
    merchant: '',
    amountLabel: '− 10,00 Br',
    amountValue: 10,
    currency: 'BYN',
    color: '#2BAF8C',
    account: 'Карта',
    accountId: 1,
    dateTime: '2026-06-22T13:52:00',
    timestamp: new Date(2026, 5, 22, 13, 52).getTime(),
    type: 'expense',
    ...overrides,
  };
}

describe('features/operations/domain/operationsTimelineHelpers', () => {
  it('formats day headers omitting current year and including past years', () => {
    expect(formatDayHeaderRu('2026-06-22', 2026)).toBe('22 июня');
    expect(formatDayHeaderRu('2024-01-22', 2026)).toBe('22 января 2024 г.');
    expect(formatDayHeaderRu('2023-12-31', 2026)).toBe('31 декабря 2023 г.');
  });

  it('formats month tab labels omitting current year and including past years', () => {
    expect(formatMonthTabLabelRu('2026-04', 2026)).toBe('Апрель');
    expect(formatMonthTabLabelRu('2024-01', 2026)).toBe('Январь 2024 г.');
  });

  it('formats HH:MM operation time and org – note subtitle', () => {
    expect(formatOperationTimeHHMM(makeOp())).toBe('13:52');
    expect(
      formatOperationOrgAndNote(
        makeOp({ recipient: 'OpenAI', note: 'Подписка' }),
      ),
    ).toBe('OpenAI – Подписка');
    expect(formatOperationOrgAndNote(makeOp({ recipient: 'Canva', note: '' }))).toBe(
      'Canva',
    );
    expect(formatOperationOrgAndNote(makeOp({ recipient: '', note: 'Обед' }))).toBe(
      'Обед',
    );
    expect(
      formatOperationOrgAndNote(
        makeOp({ type: 'transfer', recipient: 'Наличные', note: 'На отпуск' }),
      ),
    ).toBe('На отпуск');
  });

  it('builds chronological month tabs pointing to the first (newest) section of each month', () => {
    const sections: DayFeedSection[] = [
      { id: '2026-06-22', monthKey: '2026-06', dateLabel: '22 июня', totalLabel: '', items: [] },
      { id: '2026-06-15', monthKey: '2026-06', dateLabel: '15 июня', totalLabel: '', items: [] },
      { id: '2026-04-04', monthKey: '2026-04', dateLabel: '4 апреля', totalLabel: '', items: [] },
      { id: '2024-01-10', monthKey: '2024-01', dateLabel: '10 января 2024 г.', totalLabel: '', items: [] },
    ];

    const tabs = buildMonthTabsFromSections(sections, 2026);
    expect(tabs).toEqual([
      { monthKey: '2024-01', label: 'Январь 2024 г.', firstSectionIndex: 3 },
      { monthKey: '2026-04', label: 'Апрель', firstSectionIndex: 2 },
      { monthKey: '2026-06', label: 'Июнь', firstSectionIndex: 0 },
    ]);
  });

  it('resolves the active month directly below the sticky header using measured section heights', () => {
    const sections: DayFeedSection[] = [
      { id: '2026-06-22', monthKey: '2026-06', dateLabel: '22 июня', totalLabel: '', items: [] },
      { id: '2026-06-15', monthKey: '2026-06', dateLabel: '15 июня', totalLabel: '', items: [] },
      { id: '2026-04-04', monthKey: '2026-04', dateLabel: '4 апреля', totalLabel: '', items: [] },
      { id: '2024-01-10', monthKey: '2024-01', dateLabel: '10 января 2024 г.', totalLabel: '', items: [] },
    ];
    const heights: Record<string, number> = {
      '2026-06-22': 120,
      '2026-06-15': 140,
      '2026-04-04': 160,
      '2024-01-10': 180,
    };
    const topOffset = 220;

    // Distinct dates within the same month (2026-06-22 vs 2026-06-15) resolve accurately
    expect(resolveTopSectionAtScrollOffset(sections, heights, topOffset, 250)?.id).toBe('2026-06-22');
    expect(resolveTopSectionAtScrollOffset(sections, heights, topOffset, 340)?.id).toBe('2026-06-15');
    expect(resolveTopSectionAtScrollOffset(sections, heights, topOffset, 480)?.id).toBe('2026-04-04');
    expect(resolveTopSectionAtScrollOffset(sections, heights, topOffset, 1200)?.id).toBe('2024-01-10');

    // Above or inside first month (220..480)
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 150)).toBe('2026-06');
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 479)).toBe('2026-06');
    // Crossed into April (480..640)
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 480)).toBe('2026-04');
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 639)).toBe('2026-04');
    // Crossed into January 2024 (640..820) and past bottom
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 640)).toBe('2024-01');
    expect(resolveActiveMonthAtScrollOffset(sections, heights, topOffset, 1200)).toBe('2024-01');

    // Exact section top offset calculation
    expect(computeSectionTopOffset(sections, heights, topOffset, 0)).toBe(220);
    expect(computeSectionTopOffset(sections, heights, topOffset, 2)).toBe(480);
    expect(computeSectionTopOffset(sections, heights, topOffset, 3)).toBe(640);
  });

  it('returns null when preceding sections are not measured yet so viewability fallback can run', () => {
    const sections: DayFeedSection[] = [
      { id: '2026-06-22', monthKey: '2026-06', dateLabel: '22 июня', totalLabel: '', items: [] },
      { id: '2026-04-04', monthKey: '2026-04', dateLabel: '4 апреля', totalLabel: '', items: [] },
    ];
    expect(resolveActiveMonthAtScrollOffset(sections, {}, 200, 350)).toBeNull();
    expect(computeSectionTopOffset(sections, {}, 200, 1)).toBeNull();
  });

  it('skips pinned section in month tabs and resolves first real month while viewing pinned', () => {
    const sections: DayFeedSection[] = [
      { id: PINNED_SECTION_ID, monthKey: PINNED_MONTH_KEY, dateLabel: 'Закреплённые', totalLabel: '', items: [] },
      { id: '2026-06-22', monthKey: '2026-06', dateLabel: '22 июня', totalLabel: '', items: [] },
      { id: '2026-04-04', monthKey: '2026-04', dateLabel: '4 апреля', totalLabel: '', items: [] },
    ];
    const heights: Record<string, number> = {
      [PINNED_SECTION_ID]: 100,
      '2026-06-22': 120,
      '2026-04-04': 140,
    };

    expect(buildMonthTabsFromSections(sections, 2026)).toEqual([
      { monthKey: '2026-04', label: 'Апрель', firstSectionIndex: 2 },
      { monthKey: '2026-06', label: 'Июнь', firstSectionIndex: 1 },
    ]);
    expect(resolveActiveMonthAtScrollOffset(sections, heights, 200, 220)).toBe('2026-06');
  });

  it('builds prefix-sum bottoms and matches resolveTopSectionAtScrollOffset via binary search', () => {
    const sections: DayFeedSection[] = [
      { id: 'd1', monthKey: '2026-06', dateLabel: '22 июня', totalLabel: '', items: [] },
      { id: 'd2', monthKey: '2026-06', dateLabel: '15 июня', totalLabel: '', items: [] },
      { id: 'd3', monthKey: '2026-04', dateLabel: '4 апреля', totalLabel: '', items: [] },
      { id: 'd4', monthKey: '2024-01', dateLabel: '10 января 2024 г.', totalLabel: '', items: [] },
    ];
    const heights: Record<string, number> = {
      d1: 120,
      d2: 140,
      d3: 160,
      d4: 180,
    };
    const topOffset = 220;
    const bottoms = buildMeasuredSectionBottoms(sections, heights);
    expect(bottoms).toEqual([120, 260, 420, 600]);

    for (const probeY of [100, 220, 221, 339, 340, 479, 480, 639, 640, 819, 820, 1400]) {
      const expected = resolveTopSectionAtScrollOffset(sections, heights, topOffset, probeY);
      const idx = resolveTopSectionIndexFromBottoms(bottoms, sections.length, topOffset, probeY);
      expect(sections[idx]?.id ?? null).toBe(expected?.id ?? null);
    }

    // Stops prefix sum at first unmeasured section and returns -1 past measured prefix
    const partialBottoms = buildMeasuredSectionBottoms(sections, { d1: 120, d2: 140 });
    expect(partialBottoms).toEqual([120, 260]);
    expect(resolveTopSectionIndexFromBottoms(partialBottoms, sections.length, topOffset, 300)).toBe(0);
    expect(resolveTopSectionIndexFromBottoms(partialBottoms, sections.length, topOffset, 479)).toBe(1);
    expect(resolveTopSectionIndexFromBottoms(partialBottoms, sections.length, topOffset, 480)).toBe(-1);
    expect(resolveTopSectionIndexFromBottoms([], 0, topOffset, 300)).toBe(-1);
  });
});

