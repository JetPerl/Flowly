import {
  changeUserPassword,
  deleteCurrentUserAccount,
  loginUser,
  logoutAllUserSessions,
  registerUser,
  requestPasswordReset,
} from '@/api/auth.api';

const mockSecureStore = new Map<string, string>();
const mockEmit = jest.fn();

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

function makeResponse(
  status: number,
  body?: unknown,
  headersMap: Record<string, string> = {},
): Response {
  const textBody =
    typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : '';
  const normalizedHeaders = new Map(
    Object.entries(headersMap).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => normalizedHeaders.get(name.toLowerCase()) ?? null,
    },
    json: async () => body,
    text: async () => textBody,
  } as unknown as Response;
}

describe('auth.api', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockSecureStore.clear();
    mockEmit.mockReset();
    globalThis.fetch = jest.fn();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('registerUser and loginUser persist access and refresh tokens with keycloakId contract', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      makeResponse(201, {
        token: 'reg-access',
        refreshToken: 'reg-refresh',
        tokenType: 'Bearer',
        expiresIn: 900,
        keycloakId: '550e8400-e29b-41d4-a716-446655440000',
        email: 'user@flowly.test',
      }),
    );

    const reg = await registerUser({ email: 'user@flowly.test', password: 'Password123' });
    expect(reg.keycloakId).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(mockSecureStore.get('flowly_access_token')).toBe('reg-access');
    expect(mockSecureStore.get('flowly_refresh_token')).toBe('reg-refresh');

    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      makeResponse(200, {
        token: 'login-access',
        refreshToken: 'login-refresh',
        tokenType: 'Bearer',
        expiresIn: 900,
        keycloakId: '550e8400-e29b-41d4-a716-446655440000',
        email: 'user@flowly.test',
      }),
    );

    await loginUser({ email: 'user@flowly.test', password: 'Password123' });
    expect(mockSecureStore.get('flowly_access_token')).toBe('login-access');
    expect(mockSecureStore.get('flowly_refresh_token')).toBe('login-refresh');
  });

  it('changeUserPassword replaces tokens without triggering refresh on wrong password', async () => {
    mockSecureStore.set('flowly_access_token', 'old-access');
    mockSecureStore.set('flowly_refresh_token', 'old-refresh');

    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      makeResponse(401, { status: 401, type: 'Unauthorized', message: 'Неверный текущий пароль' }),
    );

    await expect(
      changeUserPassword({ currentPassword: 'Wrong123', newPassword: 'NewPass456' }),
    ).rejects.toMatchObject({ status: 401, kind: 'unauthorized' });

    // skipAuthRefresh: only 1 fetch call (no retry/refresh) and existing tokens remain intact
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(mockSecureStore.get('flowly_access_token')).toBe('old-access');

    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      makeResponse(200, {
        token: 'rotated-access',
        refreshToken: 'rotated-refresh',
        tokenType: 'Bearer',
        expiresIn: 900,
        keycloakId: 'kc-1',
        email: 'user@flowly.test',
      }),
    );

    await changeUserPassword({ currentPassword: 'OldPass123', newPassword: 'NewPass456' });
    expect(mockSecureStore.get('flowly_access_token')).toBe('rotated-access');
    expect(mockSecureStore.get('flowly_refresh_token')).toBe('rotated-refresh');
  });

  it('logoutAllUserSessions always clears local tokens', async () => {
    mockSecureStore.set('flowly_access_token', 'acc');
    mockSecureStore.set('flowly_refresh_token', 'ref');
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(makeResponse(204));

    await logoutAllUserSessions();

    expect(mockSecureStore.has('flowly_access_token')).toBe(false);
    expect(mockSecureStore.has('flowly_refresh_token')).toBe(false);
  });

  it('deleteCurrentUserAccount keeps tokens on 401 wrong password and clears them on 204', async () => {
    mockSecureStore.set('flowly_access_token', 'acc');
    mockSecureStore.set('flowly_refresh_token', 'ref');

    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      makeResponse(401, { status: 401, type: 'Unauthorized', message: 'Неверный пароль' }),
    );

    await expect(deleteCurrentUserAccount({ password: 'Wrong123' })).rejects.toMatchObject({
      status: 401,
    });
    expect(mockSecureStore.get('flowly_access_token')).toBe('acc');

    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(makeResponse(204));
    await deleteCurrentUserAccount({ password: 'Correct123' });

    expect(mockSecureStore.has('flowly_access_token')).toBe(false);
    expect(mockSecureStore.has('flowly_refresh_token')).toBe(false);
  });

  it('changeUserPassword refreshes expired JWT when server returns 401 with WWW-Authenticate: Bearer', async () => {
    mockSecureStore.set('flowly_access_token', 'expired-access');
    mockSecureStore.set('flowly_refresh_token', 'valid-refresh');

    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(
        makeResponse(
          401,
          { status: 401, type: 'Unauthorized', message: 'Требуется аутентификация' },
          { 'WWW-Authenticate': 'Bearer' },
        ),
      )
      .mockResolvedValueOnce(
        makeResponse(200, {
          token: 'refreshed-access',
          refreshToken: 'refreshed-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          keycloakId: 'kc-1',
          email: 'user@flowly.test',
        }),
      )
      .mockResolvedValueOnce(
        makeResponse(200, {
          token: 'post-change-access',
          refreshToken: 'post-change-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          keycloakId: 'kc-1',
          email: 'user@flowly.test',
        }),
      );

    await changeUserPassword({ currentPassword: 'OldPass123', newPassword: 'NewPass456' });

    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(mockSecureStore.get('flowly_access_token')).toBe('post-change-access');
    expect(mockSecureStore.get('flowly_refresh_token')).toBe('post-change-refresh');
  });

  it('requestPasswordReset posts email to /auth/forgot-password', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(makeResponse(204));

    await requestPasswordReset({ email: 'user@flowly.test' });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.flowly.test/api/v1/auth/forgot-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'user@flowly.test' });
  });
});

