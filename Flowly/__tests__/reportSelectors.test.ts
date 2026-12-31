import {
  DEFAULT_CHART_KIND_BY_METRIC,
  buildBalanceAccountBreakdown,
  buildBalanceLineSeries,
  buildCumulativeLineSeries,
  buildCurrencySummary,
  buildDonutSegments,
  buildReportBreakdown,
  buildReportBuckets,
  computeBarBucketAverage,
  computeCurrentBalance,
  formatCompactAxisValue,
  formatOperationsCountRu,
  formatReportAmount,
  groupReportOperationsByDay,
  isTransferOperation,
  normalizeChartKindByMetric,
  populateBucketClosingBalances,
  prepareReportOperations,
  resolveCashflowGlowTone,
  resolveDonutSegmentColor,
  resolveReportPeriodRange,
  toggleCurrencyFilterSelection,
} from '@/features/reports/domain/reportSelectors';
import type { AccountResponse } from '@/types/account';
import type { OperationResponse } from '@/types/operation';

const accountsById: Record<number, AccountResponse> = {
  1: {
    id: 1,
    name: 'Основная карта',
    balance: 1000,
    currency: 'BYN',
    type: 'CARD',
    color: '#2BAF8C',
    icon: 'card',
  },
  2: {
    id: 2,
    name: 'USD карта',
    balance: 500,
    currency: 'USD',
    type: 'CARD',
    color: '#3B82F6',
    icon: 'card',
  },
};

const ratesMap: Record<string, number> = {
  BYN: 1,
  USD: 3.2,
};

function makeOp(overrides: Partial<OperationResponse>): OperationResponse {
  return {
    id: 1,
    type: 'EXPENSE',
    amount: 100,
    currency: 'BYN',
    category: 'Продукты',
    categoryIcon: 'groceries',
    categoryColor: '#22C55E',
    categoryId: 10,
    account: 'Основная карта',
    accountId: 1,
    accountIcon: 'card',
    accountColor: '#2BAF8C',
    relatedAccountId: null,
    transferId: null,
    note: null,
    recipient: 'Евроопт',
    place: null,
    tags: [],
    merchant: null,
    photoUrl: null,
    isPinned: false,
    dateTime: '2026-12-10T12:00:00Z',
    ...overrides,
  };
}

describe('reportSelectors', () => {
  it('pluralizes Russian operation counts accurately', () => {
    expect(formatOperationsCountRu(1)).toBe('1 операция');
    expect(formatOperationsCountRu(2)).toBe('2 операции');
    expect(formatOperationsCountRu(4)).toBe('4 операции');
    expect(formatOperationsCountRu(5)).toBe('5 операций');
    expect(formatOperationsCountRu(11)).toBe('11 операций');
    expect(formatOperationsCountRu(21)).toBe('21 операция');
  });

  it('formats compact axis numbers and signed amounts', () => {
    expect(formatCompactAxisValue(0)).toBe('0');
    expect(formatCompactAxisValue(120)).toBe('120');
    expect(formatCompactAxisValue(1656)).toBe('1.7k');
    expect(formatCompactAxisValue(-97.57)).toBe('-98');
    expect(formatReportAmount(22, 'BYN', { signed: true })).toMatch(/^\+22/);
    expect(formatReportAmount(98, 'BYN', { forceMinus: true })).toMatch(/^−98/);
  });

  it('converts multi-currency ops and excludes all inter-account transfers for All and single accounts', () => {
    const ops = [
      makeOp({ id: 1, type: 'EXPENSE', amount: 10, currency: 'USD', accountId: 2, dateTime: '2026-12-10T12:00:00Z' }),
      makeOp({
        id: 2,
        type: 'TRANSFER',
        amount: 50,
        currency: 'BYN',
        accountId: 1,
        relatedAccountId: 2,
        dateTime: '2024-01-01T12:00:00Z',
      }),
      makeOp({
        id: 3,
        type: 'EXPENSE',
        amount: 75,
        currency: 'BYN',
        accountId: 1,
        transferId: 99,
        dateTime: '2023-05-01T12:00:00Z',
      }),
      makeOp({
        id: 4,
        type: 'INCOME',
        amount: 75,
        currency: 'BYN',
        accountId: 2,
        transferId: 99,
        dateTime: '2023-05-01T12:00:00Z',
      }),
      makeOp({
        id: 5,
        type: 'EXPENSE',
        amount: 30,
        currency: 'BYN',
        accountId: 1,
        relatedAccountId: 2,
        dateTime: '2026-12-11T12:00:00Z',
      }),
      makeOp({ id: 6, type: 'INCOME', amount: 200, currency: 'BYN', accountId: 1, dateTime: '2026-12-12T12:00:00Z' }),
    ];
    const range = {
      startMs: Date.parse('2023-01-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };

    expect(isTransferOperation(ops[0])).toBe(false);
    expect(isTransferOperation(ops[1])).toBe(true);
    expect(isTransferOperation(ops[2])).toBe(true);
    expect(isTransferOperation(ops[3])).toBe(true);
    expect(isTransferOperation(ops[4])).toBe(true);
    expect(isTransferOperation(ops[5])).toBe(false);

    const allOps = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', null, range);
    expect(allOps.map(o => o.rawId)).toEqual([6, 1]);
    const usdOp = allOps.find(o => o.rawId === 1);
    expect(usdOp?.amount).toBeCloseTo(32, 4);

    const acc1Ops = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', 1, range);
    expect(acc1Ops.map(o => o.rawId)).toEqual([6]);

    const acc2Ops = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', 2, range);
    expect(acc2Ops.map(o => o.rawId)).toEqual([1]);

    const maxRange = resolveReportPeriodRange(
      'max',
      null,
      ops,
      Date.parse('2026-12-30T12:00:00Z'),
    );
    const startYear = new Date(maxRange.startMs).getFullYear();
    const startMonth = new Date(maxRange.startMs).getMonth();
    const startDate = new Date(maxRange.startMs).getDate();
    expect([startYear, startMonth, startDate]).toEqual([2026, 11, 10]);
  });

  it('builds breakdown across all 5 groupBy modes including multi-tag and untagged', () => {
    const ops = [
      makeOp({
        id: 1,
        amount: 100,
        categoryId: 1,
        category: 'Услуги',
        recipient: 'OpenAI',
        tags: [
          { id: 1, name: 'Работа', color: '#6366F1', icon: 'briefcase' },
          { id: 2, name: 'AI', color: '#EC4899', icon: 'sparkles' },
        ],
      }),
      makeOp({
        id: 2,
        amount: 50,
        categoryId: 2,
        category: 'Продукты',
        recipient: 'Евроопт',
        tags: [],
      }),
    ];
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };
    const prepared = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', null, range);

    expect(buildReportBreakdown(prepared, 'category', accountsById)).toHaveLength(2);
    expect(buildReportBreakdown(prepared, 'recipient', accountsById)[0].label).toBe('OpenAI');
    expect(buildReportBreakdown(prepared, 'operation', accountsById)).toHaveLength(2);
    expect(buildReportBreakdown(prepared, 'account', accountsById)[0].label).toBe('Основная карта');

    const byTag = buildReportBreakdown(prepared, 'tag', accountsById);
    expect(byTag.map(t => t.label)).toEqual(['Работа', 'AI']);
    expect(byTag.map(t => t.percent)).toEqual([50, 50]);
  });

  it('collapses long donut tails into Прочее and keeps cumulative series monotonic', () => {
    const manyOps = Array.from({ length: 10 }, (_, idx) =>
      makeOp({
        id: idx + 1,
        amount: (10 - idx) * 20,
        categoryId: idx + 1,
        category: `Категория ${idx + 1}`,
        dateTime: `2026-12-${String(idx + 1).padStart(2, '0')}T10:00:00Z`,
      }),
    );
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };
    const prepared = prepareReportOperations(manyOps, accountsById, ratesMap, 'BYN', null, range);
    const breakdown = buildReportBreakdown(prepared, 'category', accountsById);
    const segments = buildDonutSegments(breakdown);
    expect(segments.some(s => s.isOther && s.label === 'Прочее')).toBe(true);

    const series = buildCumulativeLineSeries(prepared, 'expense', range);
    for (let i = 1; i < series.points.length; i += 1) {
      expect(series.points[i].value).toBeGreaterThanOrEqual(series.points[i - 1].value);
    }

    const buckets = buildReportBuckets(prepared, '1m', range);
    expect(buckets.length).toBeGreaterThan(0);

    const dayGroups = groupReportOperationsByDay(prepared, 'BYN', 'expense');
    expect(dayGroups).toHaveLength(10);
  });

  it('merges system and null uncategorized ops into a single entry with uncategorized icon', () => {
    const ops = [
      makeOp({
        id: 1,
        amount: 40,
        categoryId: 1,
        category: 'Без категории',
        categoryIcon: 'uncategorized',
        categoryColor: '',
      }),
      makeOp({
        id: 2,
        amount: 60,
        categoryId: null,
        category: null as unknown as string,
        categoryIcon: null,
        categoryColor: null,
      }),
      makeOp({
        id: 3,
        amount: 25,
        categoryId: null,
        category: 'Без категории',
        categoryIcon: null,
        categoryColor: null,
      }),
    ];
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };
    const prepared = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', null, range);

    const byCategory = buildReportBreakdown(prepared, 'category', accountsById);
    expect(byCategory).toHaveLength(1);
    expect(byCategory[0].label).toBe('Без категории');
    expect(byCategory[0].amount).toBeCloseTo(125, 4);
    expect(byCategory[0].count).toBe(3);
    expect(byCategory[0].icon).toBe('uncategorized');

    const byOperation = buildReportBreakdown(prepared, 'operation', accountsById);
    expect(byOperation).toHaveLength(3);
    expect(byOperation.every(item => item.icon === 'uncategorized')).toBe(true);
    expect(prepared.every(op => op.historyItem.categoryIcon === 'uncategorized')).toBe(true);
  });

  it('preserves explicit custom colors and uses monochrome white shades on donut for default/unset colors', () => {
    const customAccounts: Record<number, AccountResponse> = {
      1: {
        id: 1,
        name: 'Default acc',
        balance: 100,
        currency: 'BYN',
        type: 'CARD',
        color: '#22252A',
        icon: 'card',
      },
      2: {
        id: 2,
        name: 'Colored acc',
        balance: 100,
        currency: 'BYN',
        type: 'CARD',
        color: '#1392DF',
        icon: 'card',
      },
    };
    const ops = [
      makeOp({
        id: 1,
        amount: 300,
        categoryId: 10,
        category: 'Еда',
        categoryColor: '#22b52a',
        accountId: 1,
        recipient: 'Store A',
        tags: [{ id: 1, name: 'Личное', color: '#eb5528', icon: 'home' }],
      }),
      makeOp({
        id: 2,
        amount: 200,
        categoryId: 11,
        category: 'Транспорт',
        categoryColor: '',
        accountId: 2,
        recipient: 'Store B',
        tags: [{ id: 2, name: 'Работа', color: '', icon: 'briefcase' }],
      }),
      makeOp({
        id: 3,
        amount: 100,
        categoryId: 12,
        category: 'Кафе',
        categoryColor: null,
        accountId: 1,
        recipient: 'Store C',
        tags: [],
      }),
    ];
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };
    const prepared = prepareReportOperations(ops, customAccounts, ratesMap, 'BYN', null, range);

    const byCategory = buildReportBreakdown(prepared, 'category', customAccounts);
    expect(byCategory.map(c => c.color)).toEqual(['#22B52A', null, null]);

    const byAccount = buildReportBreakdown(prepared, 'account', customAccounts);
    expect(byAccount.find(a => a.key === 'acc-1')?.color).toBeNull();
    expect(byAccount.find(a => a.key === 'acc-2')?.color).toBe('#1392DF');

    const byRecipient = buildReportBreakdown(prepared, 'recipient', customAccounts);
    expect(byRecipient.every(r => r.color === null)).toBe(true);

    const byTag = buildReportBreakdown(prepared, 'tag', customAccounts);
    expect(byTag.find(t => t.key === 'tag-1')?.color).toBe('#EB5528');
    expect(byTag.find(t => t.key === 'tag-2')?.color).toBeNull();
    expect(byTag.find(t => t.key === 'tag-none')).toBeUndefined();

    const segments = buildDonutSegments(byCategory);
    expect(segments[0].monoIndex).toBe(-1);
    expect(resolveDonutSegmentColor(segments[0], true)).toBe('#22B52A');
    expect(resolveDonutSegmentColor(segments[0], false)).toBe('#22B52A');

    expect(segments[1].monoIndex).toBe(0);
    expect(segments[2].monoIndex).toBe(1);
    expect(resolveDonutSegmentColor(segments[1], true)).toBe('#FFFFFF');
    expect(resolveDonutSegmentColor(segments[2], true)).toBe('#E6E6E6');
    expect(resolveDonutSegmentColor(segments[1], false)).toBe('#111111');
    expect(resolveDonutSegmentColor(segments[2], false)).toBe('#2E2E2E');
  });

  it('deduplicates operations across duplicate tags, donut Other bucket, and day groups', () => {
    const ops = Array.from({ length: 8 }, (_, idx) => {
      const id = idx + 1;
      const tags =
        id === 1
          ? [
              { id: 10, name: 'Дубль', color: '', icon: 'tag' },
              { id: 10, name: 'Дубль', color: '', icon: 'tag' },
            ]
          : id === 8
            ? [
                { id: 80, name: 'Тэг 8a', color: '', icon: 'tag' },
                { id: 81, name: 'Тэг 8b', color: '', icon: 'tag' },
              ]
            : [{ id: id * 10, name: `Тэг ${id}`, color: '', icon: 'tag' }];
      return makeOp({
        id,
        amount: id === 8 ? 5 : 100 - idx * 10,
        dateTime: '2026-12-10T12:00:00Z',
        tags,
      });
    });
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-31T23:59:59Z'),
    };
    const prepared = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', null, range);

    const byTag = buildReportBreakdown(prepared, 'tag', accountsById);
    const dupTag = byTag.find(t => t.key === 'tag-10');
    expect(dupTag?.operations.map(o => o.id)).toEqual(['1']);

    const segments = buildDonutSegments(byTag);
    const otherSeg = segments.find(s => s.isOther);
    expect(otherSeg).toBeDefined();
    const otherIds = otherSeg!.item.operations.map(o => o.id);
    expect(new Set(otherIds).size).toBe(otherIds.length);

    const repeatedOps = [prepared[0], prepared[0], prepared[1]];
    const dayGroups = groupReportOperationsByDay(repeatedOps, 'BYN', 'expense');
    expect(dayGroups).toHaveLength(1);
    expect(dayGroups[0].operations).toHaveLength(2);
    expect(dayGroups[0].totalAmount).toBeCloseTo(prepared[0].amount + prepared[1].amount, 4);
  });

  it('computes bar bucket averages with matching Russian unit labels', () => {
    expect(computeBarBucketAverage([], 'expense')).toBeNull();

    const makeBucket = (key: string, expense: number, income: number) => ({
      key,
      label: key,
      rangeLabel: key,
      startMs: 0,
      endMs: 1,
      expense,
      income,
      net: income - expense,
      operations: [],
    });

    const yearly = computeBarBucketAverage(
      [
        makeBucket('y-2023', 1558, 0),
        makeBucket('y-2024', 98, 0),
        makeBucket('y-2025', 0, 0),
        makeBucket('y-2026', 0, 0),
      ],
      'expense',
    );
    expect(yearly).toEqual({ average: 414, unitLabel: 'в год' });

    const monthly = computeBarBucketAverage(
      [makeBucket('m-2026-0', 0, 100), makeBucket('m-2026-1', 0, 300)],
      'income',
    );
    expect(monthly).toEqual({ average: 200, unitLabel: 'в месяц' });

    const daily = computeBarBucketAverage(
      [makeBucket('d-2026-12-1', 30, 0), makeBucket('d-2026-12-2', 60, 0)],
      'expense',
    );
    expect(daily).toEqual({ average: 45, unitLabel: 'в день' });
  });

  it('maps net cashflow amounts to positive, negative, and zero glow tones', () => {
    expect(resolveCashflowGlowTone(22)).toBe('positive');
    expect(resolveCashflowGlowTone(0.005)).toBe('positive');
    expect(resolveCashflowGlowTone(-98)).toBe('negative');
    expect(resolveCashflowGlowTone(-0.005)).toBe('negative');
    expect(resolveCashflowGlowTone(0)).toBe('zero');
    expect(resolveCashflowGlowTone(-0)).toBe('zero');
    expect(resolveCashflowGlowTone(0.004)).toBe('zero');
    expect(resolveCashflowGlowTone(-0.004)).toBe('zero');
    expect(resolveCashflowGlowTone(Number.NaN)).toBe('zero');
    expect(resolveCashflowGlowTone(Number.POSITIVE_INFINITY)).toBe('zero');
  });

  it('builds one daily bucket per calendar day for 1m period and averages per day', () => {
    const range = {
      startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 31, 23, 59, 59, 999).getTime(),
    };
    const ops = [
      makeOp({
        id: 101,
        amount: 31,
        type: 'EXPENSE',
        dateTime: new Date(2026, 11, 1, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 102,
        amount: 62,
        type: 'EXPENSE',
        dateTime: new Date(2026, 11, 15, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 103,
        amount: 100,
        type: 'INCOME',
        dateTime: new Date(2026, 11, 31, 12, 0, 0, 0).toISOString(),
      }),
    ];
    const prepared = prepareReportOperations(ops, accountsById, ratesMap, 'BYN', null, range);
    const buckets = buildReportBuckets(prepared, '1m', range);

    expect(buckets).toHaveLength(31);
    expect(buckets.map(b => b.key)).toEqual(
      Array.from({ length: 31 }, (_, i) => `d-2026-11-${i + 1}`),
    );
    expect(buckets.map(b => b.label)).toEqual(
      Array.from({ length: 31 }, (_, i) => String(i + 1)),
    );
    expect(buckets[0].expense).toBe(31);
    expect(buckets[14].expense).toBe(62);
    expect(buckets[30].income).toBe(100);
    expect(buckets[30].net).toBe(100);
    expect(buckets[1].expense).toBe(0);

    const avg = computeBarBucketAverage(buckets, 'expense');
    expect(avg).toEqual({ average: 3, unitLabel: 'в день' });
  });

  it('computes current balance across multi-currency accounts and for single account', () => {
    // 1000 BYN + 500 USD * 3.2 = 2600 BYN
    expect(
      computeCurrentBalance(Object.values(accountsById), ratesMap, 'BYN', null),
    ).toBeCloseTo(2600, 4);
    expect(
      computeCurrentBalance(Object.values(accountsById), ratesMap, 'BYN', 2),
    ).toBeCloseTo(500, 4);
  });

  it('reconstructs historical balance series and excludes transfers for all accounts', () => {
    const now = Date.parse('2026-12-31T23:59:59Z');
    const range = {
      startMs: Date.parse('2026-12-01T00:00:00Z'),
      endMs: Date.parse('2026-12-20T23:59:59Z'),
    };
    const ops: OperationResponse[] = [
      // Inside range: +500 income, -100 expense => net +400
      makeOp({
        id: 201,
        type: 'INCOME',
        amount: 500,
        accountId: 1,
        dateTime: '2026-12-05T10:00:00Z',
      }),
      makeOp({
        id: 202,
        type: 'EXPENSE',
        amount: 100,
        accountId: 1,
        dateTime: '2026-12-10T10:00:00Z',
      }),
      // Transfer inside range (must be excluded for all accounts, included for single account)
      makeOp({
        id: 203,
        type: 'TRANSFER',
        amount: 200,
        accountId: 1,
        relatedAccountId: 2,
        transferId: 99,
        dateTime: '2026-12-12T10:00:00Z',
      }),
      // After range.endMs: +200 income (must be rolled back from currentBalance=2600 to get endBalance=2400)
      makeOp({
        id: 204,
        type: 'INCOME',
        amount: 200,
        accountId: 1,
        dateTime: '2026-12-25T10:00:00Z',
      }),
    ];

    const allSummary = buildBalanceLineSeries(
      ops,
      Object.values(accountsById),
      accountsById,
      ratesMap,
      'BYN',
      null,
      range,
    );
    expect(allSummary.currentBalance).toBeCloseTo(2600, 4);
    expect(allSummary.endBalance).toBeCloseTo(2400, 4);
    expect(allSummary.startBalance).toBeCloseTo(2000, 4);
    expect(allSummary.periodDelta).toBeCloseTo(400, 4);
    expect(allSummary.periodDeltaPercent).toBe(20);
    expect(allSummary.minBalance).toBeCloseTo(2000, 4);
    expect(allSummary.maxBalance).toBeCloseTo(2500, 4);
    expect(allSummary.line.minValue).toBeCloseTo(2000, 4);
    expect(allSummary.line.peakValue).toBeCloseTo(2500, 4);
    expect(allSummary.line.points[allSummary.line.points.length - 1].value).toBeCloseTo(2400, 4);

    // Single account includes transfer leg (-200)
    const acc1Summary = buildBalanceLineSeries(
      ops,
      Object.values(accountsById),
      accountsById,
      ratesMap,
      'BYN',
      1,
      { startMs: range.startMs, endMs: now },
    );
    expect(acc1Summary.currentBalance).toBe(1000);
    expect(acc1Summary.endBalance).toBe(1000);
    // In-range deltas on acc 1: +500 - 100 - 200 + 200 = +400 => start = 600
    expect(acc1Summary.startBalance).toBe(600);
    expect(acc1Summary.periodDelta).toBe(400);
  });

  it('populates closing balances per bucket and builds account breakdown with negative balance handling', () => {
    const accounts: AccountResponse[] = [
      { ...accountsById[1], balance: 800 },
      { ...accountsById[2], balance: 100 }, // 320 BYN
      {
        id: 3,
        name: 'Кредитка',
        balance: -120,
        currency: 'BYN',
        type: 'CARD',
        color: '#FF4D5E',
        icon: 'card',
      },
    ];
    const map: Record<number, AccountResponse> = {
      1: accounts[0],
      2: accounts[1],
      3: accounts[2],
    };
    const range = {
      startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 3, 23, 59, 59, 999).getTime(),
    };
    const ops: OperationResponse[] = [
      makeOp({
        id: 301,
        type: 'INCOME',
        amount: 200,
        accountId: 1,
        dateTime: new Date(2026, 11, 2, 12, 0, 0, 0).toISOString(),
      }),
    ];
    const prepared = prepareReportOperations(ops, map, ratesMap, 'BYN', null, range);
    const rawBuckets = buildReportBuckets(prepared, '1w', range);
    const populated = populateBucketClosingBalances(
      rawBuckets,
      ops,
      accounts,
      map,
      ratesMap,
      'BYN',
      null,
    );
    // Current total = 800 + 320 - 120 = 1000
    expect(populated.map(b => b.closingBalance)).toEqual([800, 1000, 1000]);

    const breakdown = buildBalanceAccountBreakdown(accounts, prepared, ratesMap, 'BYN', null);
    expect(breakdown.map(b => b.label)).toEqual(['Основная карта', 'USD карта', 'Кредитка']);
    expect(breakdown[0].percent).toBe(Math.round((800 / 1120) * 100));
    expect(breakdown[1].percent).toBe(Math.round((320 / 1120) * 100));
    expect(breakdown[1].subtitle).toContain('$');
    expect(breakdown[2].percent).toBe(0);
    expect(breakdown[2].amount).toBe(-120);
  });

  it('normalizes persisted chart kinds with current overview defaults', () => {
    expect(DEFAULT_CHART_KIND_BY_METRIC).toEqual({
      expense: 'bar',
      income: 'bar',
      balance: 'line',
      currencies: 'donut',
    });
    expect(normalizeChartKindByMetric(null)).toEqual({
      expense: 'bar',
      income: 'bar',
      balance: 'line',
      currencies: 'donut',
    });
    expect(
      normalizeChartKindByMetric({
        expense: 'donut',
        income: 'invalid',
        balance: 'bar',
        currencies: 'bar',
      }),
    ).toEqual({
      expense: 'donut',
      income: 'bar',
      balance: 'bar',
      currencies: 'bar',
    });
  });

  it('builds currency balance and expense summaries with converted shares and buckets', () => {
    const accounts: AccountResponse[] = [
      { ...accountsById[1], id: 1, balance: 1000, currency: 'BYN' },
      { ...accountsById[2], id: 2, balance: 500, currency: 'USD' }, // 1600 BYN
      {
        id: 3,
        name: 'Наличные USD',
        balance: 100,
        currency: 'USD',
        type: 'CASH',
        color: '#22C55E',
        icon: 'cash',
      }, // 320 BYN
    ];
    const map: Record<number, AccountResponse> = {
      1: accounts[0],
      2: accounts[1],
      3: accounts[2],
    };
    const range = {
      startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 31, 23, 59, 59, 999).getTime(),
    };
    const ops: OperationResponse[] = [
      makeOp({
        id: 401,
        type: 'EXPENSE',
        amount: 200,
        currency: 'BYN',
        accountId: 1,
        dateTime: new Date(2026, 11, 5, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 402,
        type: 'EXPENSE',
        amount: 50,
        currency: 'USD',
        accountId: 2,
        dateTime: new Date(2026, 11, 6, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 403,
        type: 'TRANSFER',
        amount: 100,
        currency: 'BYN',
        accountId: 1,
        relatedAccountId: 2,
        transferId: 55,
        dateTime: new Date(2026, 11, 7, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 404,
        type: 'INCOME',
        amount: 300,
        currency: 'BYN',
        accountId: 1,
        dateTime: new Date(2026, 11, 8, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 405,
        type: 'INCOME',
        amount: 200,
        currency: 'USD',
        accountId: 2,
        dateTime: new Date(2026, 11, 9, 12, 0, 0, 0).toISOString(),
      }),
    ];
    const prepared = prepareReportOperations(ops, map, ratesMap, 'BYN', null, range);
    const timeBuckets = buildReportBuckets(prepared, '1m', range);
    const summary = buildCurrencySummary(
      accounts,
      prepared,
      ops,
      ratesMap,
      'BYN',
      null,
      range,
      timeBuckets,
    );

    // USD total = 600 * 3.2 = 1920 BYN; BYN = 1000 BYN => total = 2920 BYN
    expect(summary.currencyCount).toBe(2);
    expect(summary.accountCount).toBe(3);
    expect(summary.totalBalance).toBeCloseTo(2920, 4);
    expect(summary.dominantCurrency).toBe('USD');
    expect(summary.dominantPercent).toBe(Math.round((1920 / 2920) * 100));
    expect(summary.breakdown.map(b => b.currencyCode)).toEqual(['USD', 'BYN']);
    expect(summary.breakdown[0].count).toBe(2);
    expect(summary.currencyBuckets).toHaveLength(timeBuckets.length);
    const lastBalBucket =
      summary.currencyBuckets[summary.currencyBuckets.length - 1];
    expect(lastBalBucket.closingBalance).toBeCloseTo(2920, 4);
    expect(lastBalBucket.stackSegments?.map(s => s.label)).toEqual([
      'USD',
      'BYN',
    ]);
    expect(lastBalBucket.stackSegments?.map(s => s.color)).toEqual([
      '#3B82F6',
      '#22C55E',
    ]);
    expect(summary.balanceLines).toHaveLength(2);
    expect(summary.balanceLines.map(l => l.label)).toEqual(['USD', 'BYN']);
    expect(summary.balanceLines[0].series.total).toBeCloseTo(1920, 4);
    expect(summary.balanceLines[1].series.total).toBeCloseTo(1000, 4);

    // Expense breakdown excludes transfer: BYN = 200 (Dec 5), USD = 50 * 3.2 = 160 (Dec 6)
    expect(summary.expenseBreakdown.map(b => b.currencyCode)).toEqual(['BYN', 'USD']);
    expect(summary.expenseBreakdown[0].amount).toBeCloseTo(200, 4);
    expect(summary.expenseBreakdown[1].amount).toBeCloseTo(160, 4);
    expect(summary.expenseCurrencyBuckets).toHaveLength(timeBuckets.length);
    const dec5Bucket = summary.expenseCurrencyBuckets[4];
    expect(dec5Bucket.expense).toBeCloseTo(200, 4);
    expect(dec5Bucket.stackSegments?.map(s => s.label)).toEqual(['BYN']);
    expect(dec5Bucket.stackSegments?.[0].color).toBe('#22C55E');
    const dec6Bucket = summary.expenseCurrencyBuckets[5];
    expect(dec6Bucket.expense).toBeCloseTo(160, 4);
    expect(dec6Bucket.stackSegments?.map(s => s.label)).toEqual(['USD']);
    expect(dec6Bucket.stackSegments?.[0].color).toBe('#3B82F6');
    expect(summary.expenseLines).toHaveLength(2);
    expect(summary.expenseLines.map(l => l.label)).toEqual(['BYN', 'USD']);

    // Income breakdown excludes transfer: USD = 200 * 3.2 = 640 (Dec 9), BYN = 300 (Dec 8)
    expect(summary.incomeBreakdown.map(b => b.currencyCode)).toEqual(['USD', 'BYN']);
    expect(summary.incomeBreakdown[0].amount).toBeCloseTo(640, 4);
    expect(summary.incomeBreakdown[1].amount).toBeCloseTo(300, 4);
    expect(summary.incomeCurrencyBuckets).toHaveLength(timeBuckets.length);
    const dec8Bucket = summary.incomeCurrencyBuckets[7];
    expect(dec8Bucket.income).toBeCloseTo(300, 4);
    expect(dec8Bucket.stackSegments?.map(s => s.label)).toEqual(['BYN']);
    const dec9Bucket = summary.incomeCurrencyBuckets[8];
    expect(dec9Bucket.income).toBeCloseTo(640, 4);
    expect(dec9Bucket.stackSegments?.map(s => s.label)).toEqual(['USD']);
    expect(summary.incomeLines).toHaveLength(2);
    expect(summary.incomeLines.map(l => l.label)).toEqual(['USD', 'BYN']);
  });

  it('emits one point per calendar day on 1-year line series across all reports', () => {
    const accounts: AccountResponse[] = [
      { ...accountsById[1], id: 1, balance: 1000, currency: 'BYN' },
      { ...accountsById[2], id: 2, balance: 500, currency: 'USD' },
    ];
    const map: Record<number, AccountResponse> = {
      1: accounts[0],
      2: accounts[1],
    };
    const range = {
      startMs: new Date(2026, 0, 1, 0, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 31, 23, 59, 59, 999).getTime(),
    };
    const ops: OperationResponse[] = [
      makeOp({
        id: 501,
        type: 'EXPENSE',
        amount: 50,
        currency: 'BYN',
        accountId: 1,
        dateTime: new Date(2026, 2, 10, 12, 0, 0, 0).toISOString(),
      }),
      makeOp({
        id: 502,
        type: 'INCOME',
        amount: 200,
        currency: 'USD',
        accountId: 2,
        dateTime: new Date(2026, 5, 15, 12, 0, 0, 0).toISOString(),
      }),
    ];
    const prepared = prepareReportOperations(ops, map, ratesMap, 'BYN', null, range);

    const expenseLine = buildCumulativeLineSeries(prepared, 'expense', range);
    expect(expenseLine.points).toHaveLength(365);
    expect(expenseLine.points[0].label).toBe('1 янв. 2026 г.');
    expect(expenseLine.points[1].label).toBe('2 янв. 2026 г.');
    expect(expenseLine.points[364].label).toBe('31 дек. 2026 г.');

    const incomeLine = buildCumulativeLineSeries(prepared, 'income', range);
    expect(incomeLine.points).toHaveLength(365);

    const balanceSummary = buildBalanceLineSeries(
      ops,
      accounts,
      map,
      ratesMap,
      'BYN',
      null,
      range,
    );
    expect(balanceSummary.line.points).toHaveLength(365);

    const yearBuckets = buildReportBuckets(prepared, '1y', range);
    const currencySummary = buildCurrencySummary(
      accounts,
      prepared,
      ops,
      ratesMap,
      'BYN',
      null,
      range,
      yearBuckets,
    );
    expect(currencySummary.balanceLines[0].series.points).toHaveLength(365);
    expect(currencySummary.expenseLines[0].series.points).toHaveLength(365);
    expect(currencySummary.incomeLines[0].series.points).toHaveLength(365);
  });

  it('toggles interactive currency filter chip selections cleanly', () => {
    const all = ['USD', 'BYN', 'EUR'];

    // Isolate a single currency from "all active" (null)
    expect(toggleCurrencyFilterSelection(null, 'usd', all)).toEqual(['USD']);

    // Add a second currency to compare
    expect(toggleCurrencyFilterSelection(['USD'], 'BYN', all)).toEqual([
      'USD',
      'BYN',
    ]);

    // Selecting every currency normalizes back to null (all active)
    expect(toggleCurrencyFilterSelection(['USD', 'BYN'], 'eur', all)).toBeNull();

    // Deselecting one of multiple keeps remaining
    expect(toggleCurrencyFilterSelection(['USD', 'BYN'], 'USD', all)).toEqual([
      'BYN',
    ]);

    // Deselecting the last active currency resets back to null
    expect(toggleCurrencyFilterSelection(['USD'], 'USD', all)).toBeNull();

    // Single-currency list always remains null
    expect(toggleCurrencyFilterSelection(null, 'BYN', ['BYN'])).toBeNull();
    expect(toggleCurrencyFilterSelection(['BYN'], 'BYN', ['BYN'])).toBeNull();
  });
});

