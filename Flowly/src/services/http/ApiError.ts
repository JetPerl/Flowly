export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation'
  | 'rate_limit'
  | 'server'
  | 'unknown';

export interface ApiErrorOptions {
  kind: ApiErrorKind;
  message: string;
  status?: number;
  code?: string;
  fieldErrors?: Record<string, string>;
  retryable?: boolean;
  cause?: unknown;
}

export function classifyHttpStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 400 || status === 422) return 'validation';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'server';
  return 'unknown';
}

export function isRetryableKind(kind: ApiErrorKind): boolean {
  return (
    kind === 'network' ||
    kind === 'timeout' ||
    kind === 'rate_limit' ||
    kind === 'server'
  );
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly fieldErrors?: Record<string, string>;
  readonly retryable: boolean;
  readonly cause?: unknown;

  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = 'ApiError';
    this.kind = options.kind;
    this.status = options.status;
    this.code = options.code;
    this.fieldErrors = options.fieldErrors;
    this.retryable = options.retryable ?? isRetryableKind(options.kind);
    this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

function leaksInternalDetails(candidate: string): boolean {
  const low = candidate.toLowerCase();
  return (
    low.includes('internalservererror') ||
    low.includes('ratelimiterror') ||
    low.includes('traceback') ||
    low.includes('exception') ||
    low.includes('<!doctype') ||
    low.includes('<html') ||
    /\b(502|503|504|500|429)\b/.test(low)
  );
}

function extractFieldErrors(parsed: Record<string, unknown>): Record<string, string> | undefined {
  const raw = parsed.fieldErrors ?? parsed.errors;
  if (!raw) return undefined;

  if (Array.isArray(raw)) {
    const mapped: Record<string, string> = {};
    for (const entry of raw) {
      if (entry && typeof entry === 'object') {
        const record = entry as Record<string, unknown>;
        const field = typeof record.field === 'string' ? record.field : null;
        const msg =
          typeof record.message === 'string'
            ? record.message
            : typeof record.defaultMessage === 'string'
              ? record.defaultMessage
              : null;
        if (field && msg) {
          mapped[field] = msg;
        }
      }
    }
    return Object.keys(mapped).length > 0 ? mapped : undefined;
  }

  if (typeof raw === 'object') {
    const mapped: Record<string, string> = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof val === 'string' && val.trim()) {
        mapped[key] = val.trim();
      }
    }
    return Object.keys(mapped).length > 0 ? mapped : undefined;
  }

  return undefined;
}

export interface ParsedErrorPayload {
  message: string;
  code?: string;
  fieldErrors?: Record<string, string>;
}

export function parseErrorPayload(
  status: number,
  rawText: string,
  fallback: string,
): ParsedErrorPayload {
  let candidate = '';
  let code: string | undefined;
  let fieldErrors: Record<string, string> | undefined;

  try {
    const parsed = JSON.parse(rawText);
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      candidate = String(record.message ?? record.detail ?? '').trim();
      if (typeof record.code === 'string' && record.code.trim()) {
        code = record.code.trim();
      } else if (typeof record.error === 'string' && record.error.trim()) {
        code = record.error.trim();
      }
      fieldErrors = extractFieldErrors(record);
    }
  } catch {
    candidate = '';
  }

  if (candidate && candidate.length <= 240 && !leaksInternalDetails(candidate)) {
    return { message: candidate, code, fieldErrors };
  }

  if (status >= 500 || status === 429) {
    return {
      message: 'Сервис временно перегружен. Попробуйте ещё раз чуть позже.',
      code,
      fieldErrors,
    };
  }

  return { message: fallback, code, fieldErrors };
}

export function getUserFacingErrorMessage(
  error: unknown,
  fallback = 'Не удалось выполнить запрос. Попробуйте ещё раз.',
): string {
  if (isApiError(error)) {
    return error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

