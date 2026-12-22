import {
  applyPickedCategoryToItems,
  applyPickedRelatedAccountToItems,
  buildConfirmOperationsPayload,
  findMissingCategoryItem,
  formatFileSize,
  formatPeriodRange,
  getFileFormatLabel,
  mapPreviewToEditableItems,
  sanitizeUserWarnings,
} from '@/features/statement-import/domain/statementImportHelpers';
import type { AccountResponse } from '@/types/account';
import type { StatementPreviewResponse } from '@/types/statement';

const basePreview: StatementPreviewResponse = {
  accountId: 1,
  accountName: 'Основная карта',
  accountCurrency: 'BYN',
  statementCurrency: 'BYN',
  warnings: [],
  totalOperations: 2,
  duplicateCount: 0,
  transferCount: 1,
  operations: [
    {
      index: 1,
      dateTime: '2026-12-01T10:00:00Z',
      amount: 100,
      currency: 'BYN',
      originalAmount: 30,
      originalCurrency: 'USD',
      type: 'TRANSFER',
      transferDirection: 'OUTGOING',
      merchant: 'Перевод на USD',
      suggestedRelatedAccountId: 2,
      suggestedRelatedAccountName: 'USD карта',
      isPending: false,
      confidence: 0.9,
      duplicateStatus: 'NONE',
      selectedByDefault: true,
    },
    {
      index: 2,
      dateTime: '2026-12-05T15:30:00Z',
      amount: 25.5,
      currency: 'BYN',
      type: 'EXPENSE',
      merchant: 'Кофейня',
      suggestedCategoryId: null,
      suggestedCategoryName: null,
      isPending: false,
      confidence: 0.95,
      duplicateStatus: 'NONE',
      selectedByDefault: true,
    },
  ],
};

describe('features/statement-import/domain/statementImportHelpers', () => {
  it('sanitizes internal parser/LLM warnings and deduplicates user notices', () => {
    const clean = sanitizeUserWarnings([
      'Валюта выписки отличается от валюты счёта',
      'Валюта выписки отличается от валюты счёта',
      'LLM RateLimitError 429 fallback used',
      'tesseract vision-пакет чанк 2 failed',
      '  ',
    ]);
    expect(clean).toEqual(['Валюта выписки отличается от валюты счёта']);
  });

  it('formats period ranges, file sizes, and format labels', () => {
    expect(formatPeriodRange('2026-11-01', '2026-11-30')).toBe('1 ноя — 30 ноя 2026');
    expect(formatPeriodRange('2025-12-20', '2026-01-10')).toBe('20 дек 2025 — 10 янв 2026');
    expect(formatFileSize(512)).toBe('512 Б');
    expect(formatFileSize(2048)).toBe('2.0 КБ');
    expect(formatFileSize(1024 * 1024 * 2.5)).toBe('2.5 МБ');
    expect(getFileFormatLabel({ uri: 'file:///a', name: 'bank.csv' })).toBe('CSV');
    expect(getFileFormatLabel({ uri: 'file:///a', name: 'bank.xlsx' })).toBe('XLSX');
    expect(
      getFileFormatLabel({
        uri: 'file:///a',
        name: 'export',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ).toBe('XLSX');
    expect(
      getFileFormatLabel({ uri: 'file:///a', name: 'doc', mimeType: 'application/pdf' }),
    ).toBe('PDF');
  });

  it('maps and sorts preview operations descending by dateTime', () => {
    const items = mapPreviewToEditableItems(basePreview);
    expect(items.map(i => i.index)).toEqual([2, 1]);
    expect(findMissingCategoryItem(items)?.index).toBe(2);
  });

  it('converts transfer to income/expense when a category is picked and links related account', () => {
    const items = mapPreviewToEditableItems(basePreview);

    const converted = applyPickedCategoryToItems(items, 1, { id: 9, name: 'Переводы' });
    const convertedItem = converted.find(i => i.index === 1)!;
    expect(convertedItem.type).toBe('EXPENSE');
    expect(convertedItem.relatedAccountId).toBeNull();
    expect(convertedItem.categoryId).toBe(9);

    const relinked = applyPickedRelatedAccountToItems(items, 1, {
      id: 3,
      name: 'Евро счёт',
      currency: 'EUR',
    });
    expect(relinked.find(i => i.index === 1)?.relatedAccountId).toBe(3);
  });

  it('resolves targetAmount for cross-currency paired transfers when originalCurrency matches related account', () => {
    const items = mapPreviewToEditableItems(basePreview);
    const accountsById: Record<number, AccountResponse> = {
      1: {
        id: 1,
        name: 'Основная карта',
        currency: 'BYN',
        balance: 500,
        type: 'CARD',
        color: null,
        icon: null,
      },
      2: {
        id: 2,
        name: 'USD карта',
        currency: 'USD',
        balance: 100,
        type: 'CARD',
        color: null,
        icon: null,
      },
    };

    const payload = buildConfirmOperationsPayload([items[1]], basePreview, accountsById);
    expect(payload[0]).toMatchObject({
      type: 'TRANSFER',
      transferDirection: 'OUTGOING',
      amount: 100,
      currency: 'BYN',
      categoryId: null,
      relatedAccountId: 2,
      targetAmount: 30,
    });
  });
});

