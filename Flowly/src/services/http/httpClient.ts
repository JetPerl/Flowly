import { API_BASE_URL, API_PREFIX } from '@/api/config';
import type { AuthResponse } from '@/types/auth';
import { ApiError, classifyHttpStatus, parseErrorPayload } from './ApiError';
import {
  clearSessionTokens,
  getAuthToken,
  getRefreshToken,
  setAuthToken,
  setRefreshToken,
} from './tokenStore';

export { API_BASE_URL, API_PREFIX };

const DEFAULT_TIMEOUT_MS = 10_000;
export const MULTIPART_TIMEOUT_MS = 130_000;

type TokenRefreshResult =
  | { status: 'refreshed'; token: string }
  | { status: 'rejected' }
  | { status: 'transient_error'; cause?: unknown };

let refreshInFlightPromise: Promise<TokenRefreshResult> | null = null;

function isAuthEndpoint(path: string): boolean {
  return (
    path.endsWith('/auth/login') ||
    path.endsWith('/auth/register') ||
    path.endsWith('/auth/refresh') ||
    path.endsWith('/auth/logout') ||
    path.endsWith('/auth/forgot-password')
  );
}

function hasBearerAuthChallenge(response: Response): boolean {
  const header = response.headers?.get?.('www-authenticate');
  return typeof header === 'string' && /^bearer\b/i.test(header.trim());
}

function buildApiPath(endpoint: string): string {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return cleanEndpoint.startsWith(API_PREFIX)
    ? cleanEndpoint
    : `${API_PREFIX}${cleanEndpoint}`;
}

async function performTokenRefresh(): Promise<TokenRefreshResult> {
  const currentRefresh = await getRefreshToken();
  if (!currentRefresh) {
    await clearSessionTokens(true);
    return { status: 'rejected' };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    if (controller) {
      timeoutId = setTimeout(() => {
        controller.abort();
      }, DEFAULT_TIMEOUT_MS);
    }

    const response = await fetch(`${API_BASE_URL}${API_PREFIX}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken: currentRefresh }),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        await clearSessionTokens(true);
        return { status: 'rejected' };
      }
      return { status: 'transient_error' };
    }

    const data = (await response.json()) as Partial<AuthResponse>;
    if (!data?.token) {
      await clearSessionTokens(true);
      return { status: 'rejected' };
    }

    await setAuthToken(data.token);
    if (data.refreshToken) {
      await setRefreshToken(data.refreshToken);
    }
    return { status: 'refreshed', token: data.token };
  } catch (err: unknown) {
    return { status: 'transient_error', cause: err };
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

async function refreshAccessTokenResultSingleFlight(): Promise<TokenRefreshResult> {
  if (!refreshInFlightPromise) {
    refreshInFlightPromise = performTokenRefresh().finally(() => {
      refreshInFlightPromise = null;
    });
  }
  return refreshInFlightPromise;
}

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  const result = await refreshAccessTokenResultSingleFlight();
  return result.status === 'refreshed' ? result.token : null;
}

export interface HttpRequestOptions extends Omit<RequestInit, 'body'> {
  body?: RequestInit['body'];
  /** Factory for multipart payloads so a 401 retry can construct a fresh FormData. */
  buildFormData?: () => FormData;
  timeoutMs?: number;
  skipAuthRefresh?: boolean;
  /**
   * When true, a 401 triggers refresh+retry only if the server sent `WWW-Authenticate: Bearer`
   * (expired/invalid JWT), preventing false refreshes on business 401 errors such as wrong password.
   */
  refreshOnlyOnBearerChallenge?: boolean;
  fallbackErrorMessage?: string;
  timeoutErrorMessage?: string;
  networkErrorMessage?: string;
}

async function executeHttpRequest<T>(
  endpoint: string,
  options: HttpRequestOptions,
  isRetry: boolean,
  overrideToken?: string,
): Promise<T> {
  const token = overrideToken ?? (await getAuthToken());
  const path = buildApiPath(endpoint);
  const {
    buildFormData,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuthRefresh = false,
    refreshOnlyOnBearerChallenge = false,
    fallbackErrorMessage = 'Не удалось выполнить запрос. Попробуйте ещё раз.',
    timeoutErrorMessage = 'Превышено время ожидания ответа сервера. Попробуйте ещё раз.',
    networkErrorMessage = 'Ошибка сети. Проверьте подключение к интернету и попробуйте снова.',
    headers: customHeaders,
    signal: callerSignal,
    body: rawBody,
    ...restInit
  } = options;

  const requestBody = buildFormData ? buildFormData() : rawBody;
  const isFormData =
    Boolean(buildFormData) ||
    (typeof FormData !== 'undefined' && requestBody instanceof FormData);

  const headers: Record<string, string> = {
    ...(isFormData ? { Accept: 'application/json' } : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(customHeaders ? (customHeaders as Record<string, string>) : {}),
  };

  if (overrideToken) {
    headers.Authorization = `Bearer ${overrideToken}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let didTimeout = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const onCallerAbort = () => controller?.abort();

  if (controller) {
    if (callerSignal?.aborted) {
      controller.abort();
    } else if (callerSignal) {
      callerSignal.addEventListener('abort', onCallerAbort);
    }

    if (timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, timeoutMs);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...restInit,
      headers,
      body: requestBody,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err: unknown) {
    const errName =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name)
        : '';
    if (didTimeout || (errName === 'AbortError' && !callerSignal?.aborted)) {
      throw new ApiError({
        kind: 'timeout',
        message: timeoutErrorMessage,
        retryable: true,
        cause: err,
      });
    }
    throw new ApiError({
      kind: 'network',
      message: networkErrorMessage,
      retryable: true,
      cause: err,
    });
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }

  const shouldRefresh =
    response.status === 401 &&
    !isRetry &&
    !skipAuthRefresh &&
    !isAuthEndpoint(path) &&
    (!refreshOnlyOnBearerChallenge || hasBearerAuthChallenge(response));

  if (shouldRefresh) {
    const refreshResult = await refreshAccessTokenResultSingleFlight();
    if (refreshResult.status === 'refreshed') {
      return executeHttpRequest<T>(endpoint, options, true, refreshResult.token);
    }
    if (refreshResult.status === 'transient_error') {
      throw new ApiError({
        kind: 'network',
        message: networkErrorMessage,
        retryable: true,
        cause: refreshResult.cause,
      });
    }
  }

  if (!response.ok) {
    const rawText = await response.text().catch(() => '');
    const parsed = parseErrorPayload(response.status, rawText, fallbackErrorMessage);
    throw new ApiError({
      kind: classifyHttpStatus(response.status),
      status: response.status,
      message: parsed.message,
      code: parsed.code,
      fieldErrors: parsed.fieldErrors,
    });
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json() as Promise<T>;
}

export async function httpRequest<T>(
  endpoint: string,
  options: HttpRequestOptions = {},
): Promise<T> {
  return executeHttpRequest<T>(endpoint, options, false);
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  isRetry = false,
): Promise<T> {
  return executeHttpRequest<T>(endpoint, options, isRetry);
}

export interface MultipartRequestMessages {
  fallbackErrorMessage?: string;
  timeoutErrorMessage?: string;
  networkErrorMessage?: string;
}

export async function apiMultipartRequest<T>(
  endpoint: string,
  buildFormData: () => FormData,
  isRetry = false,
  timeoutMs = MULTIPART_TIMEOUT_MS,
  messages: MultipartRequestMessages = {},
): Promise<T> {
  return executeHttpRequest<T>(
    endpoint,
    {
      method: 'POST',
      buildFormData,
      timeoutMs,
      fallbackErrorMessage:
        messages.fallbackErrorMessage ?? 'Не удалось загрузить файл. Попробуйте ещё раз чуть позже.',
      timeoutErrorMessage:
        messages.timeoutErrorMessage ??
        'Загрузка заняла слишком много времени. Попробуйте ещё раз чуть позже.',
      networkErrorMessage:
        messages.networkErrorMessage ??
        'Не удалось загрузить файл. Проверьте подключение к интернету и попробуйте снова.',
    },
    isRetry,
  );
}

export async function uploadImageFile(
  fileUri: string,
  isRetry = false,
): Promise<{ url: string }> {
  const filename = fileUri.split('/').pop() || 'photo.jpg';
  const fileRes = await fetch(fileUri);
  if (!fileRes.ok) {
    throw new ApiError({
      kind: 'unknown',
      status: fileRes.status,
      message: 'Не удалось прочитать выбранное изображение. Попробуйте выбрать его снова.',
      retryable: false,
    });
  }
  const blob = await fileRes.blob();

  return executeHttpRequest<{ url: string }>(
    '/files/upload',
    {
      method: 'POST',
      buildFormData: () => {
        const formData = new FormData();
        formData.append('file', blob, filename);
        return formData;
      },
      timeoutMs: MULTIPART_TIMEOUT_MS,
      fallbackErrorMessage: 'Не удалось загрузить фото. Попробуйте ещё раз.',
      timeoutErrorMessage: 'Загрузка фото заняла слишком много времени. Попробуйте ещё раз.',
      networkErrorMessage:
        'Не удалось загрузить фото. Проверьте подключение к интернету и попробуйте снова.',
    },
    isRetry,
  );
}

