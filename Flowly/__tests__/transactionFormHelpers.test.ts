import {
  buildRegularOperationPayload,
  buildTransactionFormSnapshot,
  buildTransferCreatePayload,
  computeAmountMaxLength,
  computeTransferRate,
  convertAmountByRates,
  formatTransferRateLabel,
  hasTransactionFormChanges,
  normalizeAmountText,
  parseHydratedOperationParam,
  resolvePhotoUrl,
  validateTransactionDraft,
} from '@/features/transactions/domain/transactionFormHelpers';
import type { TransactionDraft } from '@/context/_TransactionDraftContext';

function makeDraft(overrides: Partial<TransactionDraft> = {}): TransactionDraft {
  return {
    type: 'expense',
    amount: '42.50',
    currency: 'BYN',
    date: new Date('2026-12-10T10:00:00Z'),
    account: { id: 1, name: 'Карта', currency: 'BYN' },
    category: { id: 3, name: 'Еда' },
    tags: [{ id: 10, name: 'Обед' }],
    recipient: 'Кафе',
    place: 'Минск',
    note: 'Бизнес-ланч',
    ...overrides,
  };
}

describe('features/transactions/domain/transactionFormHelpers', () => {
  it('computes native maxLength to allow at most 2 decimals without blocking integer edits', () => {
    expect(computeAmountMaxLength('123')).toBe(12);
    expect(computeAmountMaxLength('123,')).toBe(6);
    expect(computeAmountMaxLength('123,45', 6)).toBe(6);
    // Cursor before separator lets user insert into integer part
    expect(computeAmountMaxLength('123,45', 2)).toBe(12);
    expect(normalizeAmountText('12,345')).toBe('12,34');
    expect(normalizeAmountText('12,3,4')).toBe('12,34');
    expect(normalizeAmountText('.')).toBe('0.');
    expect(normalizeAmountText(',')).toBe('0,');
    expect(normalizeAmountText(',5')).toBe('0,5');
  });

  it('resolves relative and absolute photo URIs', () => {
    expect(resolvePhotoUrl(null, 'https://api.test')).toBeNull();
    expect(resolvePhotoUrl('file:///tmp/a.jpg', 'https://api.test')).toBe('file:///tmp/a.jpg');
    expect(resolvePhotoUrl('https://cdn.test/a.jpg', 'https://api.test')).toBe(
      'https://cdn.test/a.jpg',
    );
    expect(resolvePhotoUrl('/uploads/a.jpg', 'https://api.test')).toBe(
      'https://api.test/uploads/a.jpg',
    );
  });

  it('converts amounts across currencies via rates map', () => {
    const rates = { BYN: 1, USD: 3.2, EUR: 3.5 };
    expect(convertAmountByRates(10, 'USD', 'BYN', rates, 'BYN')).toBeCloseTo(32);
    expect(convertAmountByRates(32, 'BYN', 'USD', rates, 'BYN')).toBeCloseTo(10);
    expect(convertAmountByRates(50, 'USD', 'USD', rates, 'BYN')).toBe(50);
  });

  it('computes and formats transfer exchange rate for the header', () => {
    const rates = { BYN: 1, USD: 3.2, PLN: 0.77577638 };
    const rate = computeTransferRate('USD', 'PLN', rates, 'BYN');
    expect(rate).not.toBeNull();
    expect(rate as number).toBeCloseTo(4.1249, 4);
    expect(formatTransferRateLabel('USD', 'PLN', rate)).toBe('1 $ = 4.1249 zł');
    expect(formatTransferRateLabel('USD', 'USD', 1)).toBeNull();
    expect(formatTransferRateLabel('USD', 'PLN', null)).toBeNull();
  });

  it('validates required account, category, targetAccount, and positive amount', () => {
    expect(validateTransactionDraft(makeDraft({ account: undefined }), 10)?.title).toBe(
      'Выберите счёт',
    );
    expect(validateTransactionDraft(makeDraft({ category: undefined }), 10)?.title).toBe(
      'Выберите категорию',
    );
    expect(
      validateTransactionDraft(
        makeDraft({ type: 'transfer', category: undefined, targetAccount: undefined }),
        10,
      )?.title,
    ).toBe('Выберите счёт получателя');
    expect(validateTransactionDraft(makeDraft(), 0)?.title).toBe('Введите сумму');
    expect(validateTransactionDraft(makeDraft(), 42.5)).toBeNull();
  });

  it('builds regular and transfer create payloads cleanly', () => {
    const regular = buildRegularOperationPayload(makeDraft(), 42.5, 'BYN', '/img.jpg', true);
    expect(regular).toMatchObject({
      type: 'EXPENSE',
      amount: 42.5,
      currency: 'BYN',
      accountId: 1,
      categoryId: 3,
      photoUrl: '/img.jpg',
      isPinned: true,
      tagIds: [10],
    });

    const transfer = buildTransferCreatePayload(
      makeDraft({
        type: 'transfer',
        targetAccount: { id: 2, name: 'USD', currency: 'USD' },
      }),
      320,
      'BYN',
      100,
      null,
      false,
    );
    expect(transfer).toMatchObject({
      type: 'TRANSFER',
      amount: 320,
      targetAmount: 100,
      accountId: 1,
      relatedAccountId: 2,
    });
  });

  it('parses URL-encoded operation params safely', () => {
    const raw = encodeURIComponent(
      JSON.stringify({
        id: 77,
        type: 'income',
        amount: 500,
        currency: 'USD',
        account: { id: 2, name: 'USD' },
        category: { id: 8, name: 'Зарплата' },
        is_pinned: true,
        tags: [{ id: 1, name: 'Работа', color: '#00f' }],
      }),
    );
    const parsed = parseHydratedOperationParam(raw);
    expect(parsed).toMatchObject({
      existingOperationId: 77,
      type: 'income',
      amount: '500',
      isPinned: true,
    });
    expect(parsed?.tags).toEqual([{ id: 1, name: 'Работа', color: '#00f' }]);
    expect(parseHydratedOperationParam('%not-valid-json')).toBeNull();
  });

  it('detects unsaved changes for new and existing transaction snapshots', () => {
    const baseDate = new Date('2026-12-16T21:27:10Z');
    const sameMinuteDifferentSeconds = new Date('2026-12-16T21:27:55Z');
    const nextMinute = new Date('2026-12-16T21:28:10Z');

    const baseline = buildTransactionFormSnapshot({
      type: 'expense',
      amount: '',
      accountId: 1,
      targetAccountId: null,
      categoryId: 3,
      date: baseDate,
      tags: [],
      recipient: '',
      place: '',
      note: '',
      isPinned: false,
      photoUri: null,
    });

    // Unchanged defaults (even with '0' amount or different seconds in same minute)
    const untouched = buildTransactionFormSnapshot({
      type: 'expense',
      amount: '0',
      accountId: 1,
      targetAccountId: null,
      categoryId: 3,
      date: sameMinuteDifferentSeconds,
      tags: [],
      recipient: '   ',
      place: '',
      note: '',
      isPinned: false,
      photoUri: null,
    });
    expect(hasTransactionFormChanges(untouched, baseline)).toBe(false);

    // Entering an amount, changing category/account/type/date/note/pin/photo/tags triggers dirty
    expect(
      hasTransactionFormChanges({ ...untouched, amountValue: 15 }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, type: 'income' }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, accountId: 2 }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, categoryId: 9 }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges(
        buildTransactionFormSnapshot({
          type: 'expense',
          amount: '',
          accountId: 1,
          targetAccountId: null,
          categoryId: 3,
          date: nextMinute,
        }),
        baseline,
      ),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, note: 'Кофе' }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, isPinned: true }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, photoUri: '/uploads/1.jpg' }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges({ ...untouched, tagIdsKey: '5' }, baseline),
    ).toBe(true);
    expect(
      hasTransactionFormChanges(untouched, baseline, { hasPendingExpression: true }),
    ).toBe(true);
    expect(
      hasTransactionFormChanges(untouched, baseline, { isDuplicated: true }),
    ).toBe(true);

    // Existing operation: '10' vs '10.00' and reordered tags stay clean
    const existingBaseline = buildTransactionFormSnapshot({
      type: 'expense',
      amount: '10',
      accountId: 1,
      targetAccountId: null,
      categoryId: 3,
      date: baseDate,
      tags: [
        { id: 2, name: 'B' },
        { id: 1, name: 'A' },
      ],
      note: 'Чек',
    });
    const existingEquivalent = buildTransactionFormSnapshot({
      type: 'expense',
      amount: '10.00',
      accountId: 1,
      targetAccountId: null,
      categoryId: 3,
      date: sameMinuteDifferentSeconds,
      tags: [
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
      ],
      note: 'Чек',
    });
    expect(hasTransactionFormChanges(existingEquivalent, existingBaseline)).toBe(false);
  });
});

