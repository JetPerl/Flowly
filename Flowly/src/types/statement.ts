export type DuplicateStatus = 'NONE' | 'POSSIBLE_DUPLICATE';

export type StatementOperationType = 'INCOME' | 'EXPENSE' | 'TRANSFER';

export type TransferDirection = 'OUTGOING' | 'INCOMING';

export interface ParserStatementSummary {
  openingBalance?: number | null;
  closingBalance?: number | null;
  totalIncome?: number | null;
  totalExpense?: number | null;
  isBalanceVerified?: boolean | null;
  discrepancy?: number | null;
}

export interface StatementPreviewItemResponse {
  index: number;
  dateTime: string;
  hasTime?: boolean;
  amount: number;
  currency: string;
  originalAmount?: number | null;
  originalCurrency?: string | null;
  type: StatementOperationType;
  transferDirection?: TransferDirection | null;
  merchant?: string | null;
  city?: string | null;
  mcc?: string | null;
  suggestedCategoryId?: number | null;
  suggestedCategoryName?: string | null;
  suggestedRelatedAccountId?: number | null;
  suggestedRelatedAccountName?: string | null;
  note?: string | null;
  isPending: boolean;
  confidence: number;
  duplicateStatus: DuplicateStatus;
  existingOperationId?: number | null;
  selectedByDefault: boolean;
}

export interface StatementPreviewResponse {
  accountId: number;
  accountName: string;
  accountCurrency: string;
  bankName?: string | null;
  statementCurrency: string;
  periodFrom?: string | null;
  periodTo?: string | null;
  summary?: ParserStatementSummary | null;
  warnings: string[];
  totalOperations: number;
  duplicateCount: number;
  transferCount: number;
  operations: StatementPreviewItemResponse[];
}

export interface StatementConfirmItemRequest {
  type: StatementOperationType;
  transferDirection?: TransferDirection | null;
  amount: number;
  currency?: string | null;
  categoryId?: number | null;
  relatedAccountId?: number | null;
  targetAmount?: number | null;
  dateTime: string;
  merchant?: string | null;
  place?: string | null;
  recipient?: string | null;
  note?: string | null;
  tagIds?: number[] | null;
}

export interface StatementConfirmRequest {
  accountId: number;
  operations: StatementConfirmItemRequest[];
}

export interface StatementConfirmResponse {
  accountId: number;
  importedCount: number;
  transfersCreatedCount: number;
  singleOperationsCreatedCount: number;
  updatedAccountBalance: number;
  createdOperations: any[];
}

export interface StatementUploadFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}
