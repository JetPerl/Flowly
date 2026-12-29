import {
  ApiError,
  classifyHttpStatus,
  httpRequest,
  isApiError,
  parseErrorPayload,
} from '@/services/http';

const mockEmit = jest.fn();
const mockSecureStore = new Map<string, string>();

jest.mock('react-native', () => ({
  DeviceEventEmitter: {
    emit: (...args: unknown[]) => mockEmit(...args),
  },
}));

jest.mock('@/api/config', () => ({
  API_BASE_URL: 'https://api.flowly.test',
  API_PREFIX: '/api/v1',
}));

jest.mock('@/security/secureStorage', () => ({
  getSecureItem: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setSecureItem: jest.fn(async (key: string, val: string) => {
    mockSecureStore.set(key, val);
  }),
  removeSecureItem: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

function makeResponse(status: number, body?: unknown): Response {
  const textBody =
    typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : '';
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => textBody,
  } as Response;
}

describe('ApiError & parseErrorPayload', () => {
  it('classifies HTTP status codes into semantic kinds', () => {
    expect(classifyHttpStatus(401)).toBe('unauthorized');
    expect(classifyHttpStatus(403)).toBe('forbidden');
    expect(classifyHttpStatus(404)).toBe('not_found');
    expect(classifyHttpStatus(400)).toBe('validation');
    expect(classifyHttpStatus(422)).toBe('validation');
    expect(classifyHttpStatus(429)).toBe('rate_limit');
    expect(classifyHttpStatus(503)).toBe('server');
  });

  it('extracts fieldErrors and hides leaked internal exception details', () => {
    const validation = parseErrorPayload(
      400,
      JSON.stringify({
        message: 'Некорректные данные',
        code: 'VALIDATION_FAILED',
        fieldErrors: { name: 'Обязательное поле' },
      }),
      'Fallback',
    );
    expect(validation).toEqual({
      message: 'Некорректные данные',
      code: 'VALIDATION_FAILED',
      fieldErrors: { name: 'Обязательное поле' },
    });

    const leaked = parseErrorPayload(
      500,
      JSON.stringify({ message: 'NullPointerException traceback 500' }),
      'Fallback',
    );
    expect(leaked.message).toBe('Сервис временно перегружен. Попробуйте ещё раз чуть позже.');
  });
});

describe('httpRequest', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockEmit.mockReset();
    mockSecureStore.clear();
    globalThis.fetch = jest.fn();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns null on 204 No Content', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(makeResponse(204));
    const res = await httpRequest<void>('/operations/1', { method: 'DELETE' });
    expect(res).toBeNull();
  });

  it('performs single-flight token refresh and retries concurrent 401 requests', async () => {
    mockSecureStore.set('flowly_access_token', 'expired-token');
    mockSecureStore.set('flowly_refresh_token', 'valid-refresh');

    const fetchMock = globalThis.fetch as jest.Mock;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (url.endsWith('/auth/refresh')) {
        return makeResponse(200, {
          token: 'fresh-token',
          refreshToken: 'fresh-refresh',
        });
      }
      if (authHeader === 'Bearer expired-token') {
        return makeResponse(401, { message: 'Token expired' });
      }
      return makeResponse(200, { ok: true, url });
    });

    const [a, b] = await Promise.all([
      httpRequest<{ ok: boolean }>('/accounts'),
      httpRequest<{ ok: boolean }>('/rates'),
    ]);

    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
    expect(mockSecureStore.get('flowly_access_token')).toBe('fresh-token');
  });

  it('clears tokens and emits session expired when refresh fails with 401', async () => {
    mockSecureStore.set('flowly_access_token', 'expired-token');
    mockSecureStore.set('flowly_refresh_token', 'revoked-refresh');

    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(makeResponse(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(makeResponse(401, { message: 'Invalid refresh token' }));

    await expect(httpRequest('/accounts')).rejects.toMatchObject({
      name: 'ApiError',
      kind: 'unauthorized',
      status: 401,
    });
    expect(mockSecureStore.has('flowly_access_token')).toBe(false);
    expect(mockSecureStore.has('flowly_refresh_token')).toBe(false);
    expect(mockEmit).toHaveBeenCalledWith('auth:session-expired');
  });

  it('keeps tokens and throws retryable network error when refresh fails due to network outage', async () => {
    mockSecureStore.set('flowly_access_token', 'expired-token');
    mockSecureStore.set('flowly_refresh_token', 'valid-refresh');

    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(makeResponse(401, { message: 'Unauthorized' }))
      .mockRejectedValueOnce(new TypeError('Network request failed'));

    await expect(httpRequest('/accounts')).rejects.toMatchObject({
      name: 'ApiError',
      kind: 'network',
      retryable: true,
    });
    expect(mockSecureStore.get('flowly_access_token')).toBe('expired-token');
    expect(mockSecureStore.get('flowly_refresh_token')).toBe('valid-refresh');
    expect(mockEmit).not.toHaveBeenCalledWith('auth:session-expired');
  });

  it('wraps network failures in retryable ApiError(network)', async () => {
    (globalThis.fetch as jest.Mock).mockRejectedValueOnce(new TypeError('Network request failed'));

    try {
      await httpRequest('/accounts');
      fail('Expected ApiError to be thrown');
    } catch (err) {
      expect(isApiError(err)).toBe(true);
      expect((err as ApiError).kind).toBe('network');
      expect((err as ApiError).retryable).toBe(true);
    }
  });
});
