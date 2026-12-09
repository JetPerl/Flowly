import { apiMultipartRequest, apiRequest } from './client';
import type {
  StatementConfirmRequest,
  StatementConfirmResponse,
  StatementPreviewResponse,
  StatementUploadFile,
} from '../types/statement';

function resolveClientTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch {
    // fallback to numeric offset
  }
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

export async function previewStatement(
  accountId: number,
  file: StatementUploadFile,
): Promise<StatementPreviewResponse> {
  const fileRes = await fetch(file.uri);
  if (!fileRes.ok) {
    throw new Error('Не удалось прочитать выбранный файл выписки. Попробуйте выбрать его снова.');
  }
  const blob = await fileRes.blob();
  const filename = file.name || file.uri.split('/').pop() || 'statement.pdf';
  const timeZone = resolveClientTimeZone();

  return apiMultipartRequest<StatementPreviewResponse>('/statements/preview', () => {
    const formData = new FormData();
    formData.append('accountId', String(accountId));
    formData.append('timeZone', timeZone);
    formData.append('file', blob, filename);
    return formData;
  });
}

export async function confirmStatementImport(
  payload: StatementConfirmRequest,
): Promise<StatementConfirmResponse> {
  return apiRequest<StatementConfirmResponse>('/statements/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}