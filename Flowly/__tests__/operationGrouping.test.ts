import {
  extractOperationDateKey,
  groupOperationsIntoSections,
} from '@/entities/operation/grouping';
import { mergeTransferItems, type HistoryItem } from '@/utils/operationHelpers';

function makeHistoryItem(overrides: Partial<HistoryItem>): HistoryItem {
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
    dateTime: 'Чт, 10 декабря 2026, 00:00',
    timestamp: Date.parse('2026-12-10T00:00:00Z'),
    type: 'expense',
    ...overrides,
  };
}

describe('entities/operation/grouping', () => {
  it('returns empty array for empty input', () => {
    expect(groupOperationsIntoSections([])).toEqual([]);
  });

  it('groups operations by date descending and preserves legacy date fields', () => {
    const sections = groupOperationsIntoSections([
      { id: 1, dateTime: '2026-12-08T10:00:00' },
      { id: 2, date_time: '2026-12-10T12:30:00' },
      { id: 3, date: '2026-12-08T18:15:00' },
    ]);

    expect(sections.map(s => s.id)).toEqual(['2026-12-10', '2026-12-08']);
    expect(sections[0].items.map(i => i.id)).toEqual([2]);
    expect(sections[1].items.map(i => i.id)).toEqual([1, 3]);
  });

  it('falls back to unknown when no date is present', () => {
    expect(extractOperationDateKey({})).toBe('unknown');
  });

  it('does not merge unrelated expense and income sharing the same formatted dateTime', () => {
    const expense = makeHistoryItem({ id: '10', type: 'expense', amountValue: 25 });
    const income = makeHistoryItem({ id: '11', type: 'income', amountValue: 100 });

    const result = mergeTransferItems([expense, income]);
    expect(result).toHaveLength(2);
    expect(result.map(i => i.id).sort()).toEqual(['10', '11']);
  });

  it('preserves multiple transfers between the same accounts on the same day', () => {
    const t1Out = makeHistoryItem({
      id: '20',
      type: 'expense',
      accountId: 1,
      relatedAccountId: 2,
      transferId: 501,
      timestamp: Date.parse('2026-12-10T10:00:00Z'),
    });
    const t1In = makeHistoryItem({
      id: '21',
      type: 'income',
      accountId: 2,
      relatedAccountId: 1,
      transferId: 501,
      timestamp: Date.parse('2026-12-10T10:00:00Z'),
    });
    const t2Out = makeHistoryItem({
      id: '22',
      type: 'expense',
      accountId: 1,
      relatedAccountId: 2,
      transferId: 502,
      timestamp: Date.parse('2026-12-10T15:00:00Z'),
    });
    const t2In = makeHistoryItem({
      id: '23',
      type: 'income',
      accountId: 2,
      relatedAccountId: 1,
      transferId: 502,
      timestamp: Date.parse('2026-12-10T15:00:00Z'),
    });

    const result = mergeTransferItems([t1Out, t1In, t2Out, t2In]);
    expect(result).toHaveLength(2);
    expect(result.every(i => i.type === 'transfer')).toBe(true);
  });
});

