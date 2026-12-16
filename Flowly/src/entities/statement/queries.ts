import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/queryKeys';
import type { StatementConfirmRequest, StatementUploadFile } from '@/types/statement';
import { confirmStatementImport, previewStatement } from './api';

export function usePreviewStatementMutation() {
  return useMutation({
    mutationFn: ({ accountId, file }: { accountId: number; file: StatementUploadFile }) =>
      previewStatement(accountId, file),
  });
}

export function useConfirmStatementImportMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: StatementConfirmRequest) => confirmStatementImport(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.operations.all });
      qc.invalidateQueries({ queryKey: queryKeys.accounts.all });
    },
  });
}

