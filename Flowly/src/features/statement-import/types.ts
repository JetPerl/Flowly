import type { StatementPreviewItemResponse } from '@/types/statement';

export type EditableImportItem = StatementPreviewItemResponse & {
  selected: boolean;
  categoryId: number | null;
  categoryName: string | null;
  relatedAccountId: number | null;
  relatedAccountName: string | null;
};

export const DEFAULT_ACCENT_COLOR = '#2BAF8C';
export const DEFAULT_MAIN_CURRENCY = 'BYN';

export const SUPPORTED_MIME_TYPES = [
  'application/pdf',
  'text/csv',
  'text/comma-separated-values',
  'application/vnd.ms-excel',
  'image/png',
  'image/jpeg',
];

export const SUPPORTED_FORMAT_LABELS = ['PDF', 'CSV', 'PNG', 'JPG'] as const;

