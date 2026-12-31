import {
  buildBalanceSlides,
  buildMonthlyCumulativeLineSeries,
  computeAccountGroups,
  computeHistoryTotals,
  computeMonthlyExpenseTrend,
  computeWalletSummary,
  selectLatestOperations,
} from '@/features/dashboard/domain/dashboardSelectors';
import { buildOperationModalPayload } from '@/entities/operation/navigationPayload';
import type { AccountResponse } from '@/types/account';
import type { HistoryItem, HistorySection } from '@/utils/operationHelpers';

const accounts: AccountResponse[] = [
  { id: 1, name: 'Основная карта', currency: 'BYN', balance: 1000, type: 'CARD', color: '#10B981', icon: 'card' },
  { id: 2, name: 'Наличные USD', currency: 'USD', balance: 100, type: 'CASH', color: '#3B82F6', icon: 'wallet' },
  { id: 3, name: 'Накопления', currency: 'BYN', balance: 500, type: 'SAVINGS', color: '#8B5CF6', icon: 'target' },
];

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
    dateTime: '2026-12-10T12:00:00Z',
    timestamp: new Date('2026-12-10T12:00:00Z').getTime(),
    type: 'expense',
    ...overrides,
  };
}

describe('features/dashboard/domain/dashboardSelectors', () => {
  it('computes converted wallet total balance and balance slides', () => {
    const { accountsById, walletBalance } = computeWalletSummary(accounts, ratesMap, 'BYN');
    expect(Object.keys(accountsById)).toHaveLength(3);
    // 1000 BYN + 100*3.2 BYN + 500 BYN = 1820 BYN
    expect(walletBalance).toBeCloseTo(1820);

    const slides = buildBalanceSlides(accounts, walletBalance, 'BYN');
    expect(slides).toHaveLength(4);
    expect(slides[0]).toMatchObject({ key: 'all', accountId: null, balance: 1820 });
  });

  it('computes per-account and global totals excluding transfers', () => {
    const sections: HistorySection[] = [
      {
        id: '2026-12-10',
        dateLabel: '2026-12-10',
        totalLabel: '',
        items: [
          makeHistoryItem({ id: '1', type: 'income', amountValue: 200, currency: 'BYN', accountId: 1 }),
          makeHistoryItem({ id: '2', type: 'expense', amountValue: 10, currency: 'USD', accountId: 2 }),
          makeHistoryItem({ id: '3', type: 'transfer', transferId: 99, amountValue: 500, accountId: 1 }),
        ],
      },
    ];

    const totals = computeHistoryTotals(sections, ratesMap, 'BYN');
    expect(totals.all.income).toBeCloseTo(200);
    expect(totals.all.expense).toBeCloseTo(32);
    expect(totals.perAccount[1].income).toBeCloseTo(200);
    expect(totals.perAccount[2].expense).toBeCloseTo(32);
  });

  it('computes monthly daily expense trend for the reference month only', () => {
    const refDate = new Date('2026-12-15T12:00:00Z');
    const sections: HistorySection[] = [
      {
        id: '2026-12-10',
        dateLabel: '2026-12-10',
        totalLabel: '',
        items: [
          makeHistoryItem({ id: '1', amountValue: 40, timestamp: new Date('2026-12-10T10:00:00').getTime() }),
          makeHistoryItem({ id: '2', amountValue: 60, timestamp: new Date('2026-12-10T18:00:00').getTime() }),
          makeHistoryItem({ id: '3', amountValue: 999, timestamp: new Date('2026-11-10T10:00:00').getTime() }),
        ],
      },
    ];

    const trend = computeMonthlyExpenseTrend(sections, ratesMap, 'BYN', refDate);
    expect(trend.daysInMonth).toBe(31);
    expect(trend.total).toBeCloseTo(100);
    expect(trend.peak).toBeCloseTo(100);
    expect(trend.data[9].value).toBe(100);
    expect(trend.labelDays).toHaveLength(7);
  });

  it('groups accounts by semantic category sorted by descriptor order', () => {
    const groups = computeAccountGroups(accounts, ratesMap, 'BYN');
    expect(groups.map(g => g.key)).toEqual(['bank', 'cash', 'goal']);
    expect(groups[0].total).toBeCloseTo(1000);
    expect(groups[1].total).toBeCloseTo(320);
    expect(groups[2].total).toBeCloseTo(500);
  });

  it('selects latest operations descending and builds modal payload', () => {
    const { accountsById } = computeWalletSummary(accounts, ratesMap, 'BYN');
    const sections: HistorySection[] = [
      {
        id: 's1',
        dateLabel: 's1',
        totalLabel: '',
        items: [
          makeHistoryItem({ id: 'old', timestamp: 1000 }),
          makeHistoryItem({ id: 'new', timestamp: 5000 }),
        ],
      },
    ];

    const latest = selectLatestOperations(sections, 1);
    expect(latest.map(i => i.id)).toEqual(['new']);

    const payload = buildOperationModalPayload(latest[0], accountsById);
    expect(payload).toMatchObject({
      id: 'new',
      type: 'expense',
      amount: 50,
      account: { id: 1, name: 'Основная карта', currency: 'BYN' },
    });
  });

  it('places pinned operations strictly before newer unpinned operations', () => {
    const sections: HistorySection[] = [
      {
        id: 's1',
        dateLabel: 's1',
        totalLabel: '',
        items: [
          makeHistoryItem({ id: 'newest', timestamp: 9000, isPinned: false }),
          makeHistoryItem({ id: 'pinned-old', timestamp: 1000, isPinned: true }),
          makeHistoryItem({ id: 'pinned-new', timestamp: 3000, isPinned: true }),
          makeHistoryItem({ id: 'older', timestamp: 5000, isPinned: false }),
        ],
      },
    ];

    expect(selectLatestOperations(sections, 4).map(i => i.id)).toEqual([
      'pinned-new',
      'pinned-old',
      'newest',
      'older',
    ]);
  });

  it('builds cumulative monthly line series from daily expense points', () => {
    const monthStartMs = new Date(2026, 11, 1).getTime();
    const series = buildMonthlyCumulativeLineSeries(
      [
        { day: 1, value: 0 },
        { day: 2, value: 25.5 },
        { day: 3, value: 14.5 },
        { day: 31, value: 10 },
      ],
      monthStartMs,
    );

    expect(series.total).toBeCloseTo(50);
    expect(series.peakValue).toBeCloseTo(50);
    expect(series.xStartLabel).toBe('1 дек');
    expect(series.xEndLabel).toBe('31 дек');
    expect(series.points.map(p => p.value)).toEqual([0, 25.5, 40, 50]);
    expect(series.points[0].label).toContain('1 дек');
    expect(series.points[3].label).toContain('31 дек');

    const emptySeries = buildMonthlyCumulativeLineSeries([], monthStartMs);
    expect(emptySeries.total).toBe(0);
    expect(emptySeries.peakValue).toBe(0);
    expect(emptySeries.points).toHaveLength(2);
    expect(emptySeries.points.map(p => p.value)).toEqual([0, 0]);
    expect(emptySeries.xStartLabel).toBe('1 дек');
    expect(emptySeries.xEndLabel).toBe('31 дек');
  });
});

