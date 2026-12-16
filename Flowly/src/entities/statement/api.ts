import { ApiError, apiMultipartRequest, httpRequest, MULTIPART_TIMEOUT_MS } from '@/services/http';
import type {
  StatementConfirmRequest,
  StatementConfirmResponse,
  StatementPreviewResponse,
  StatementUploadFile,
} from '@/types/statement';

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
    throw new ApiError({
      kind: 'unknown',
      status: fileRes.status,
      message: 'Не удалось прочитать выбранный файл выписки. Попробуйте выбрать его снова.',
      retryable: false,
    });
  }
  const blob = await fileRes.blob();
  const filename = file.name || file.uri.split('/').pop() || 'statement.pdf';
  const timeZone = resolveClientTimeZone();

  return apiMultipartRequest<StatementPreviewResponse>(
    '/statements/preview',
    () => {
      const formData = new FormData();
      formData.append('accountId', String(accountId));
      formData.append('timeZone', timeZone);
      formData.append('file', blob, filename);
      return formData;
    },
    false,
    MULTIPART_TIMEOUT_MS,
    {
      fallbackErrorMessage: 'Не удалось обработать выписку. Попробуйте ещё раз чуть позже.',
      timeoutErrorMessage:
        'Обработка выписки заняла слишком много времени. Попробуйте ещё раз чуть позже.',
      networkErrorMessage:
        'Не удалось загрузить файл. Проверьте подключение к интернету и попробуйте снова.',
    },
  );
}

export async function confirmStatementImport(
  payload: StatementConfirmRequest,
): Promise<StatementConfirmResponse> {
  return httpRequest<StatementConfirmResponse>('/statements/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

