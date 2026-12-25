import {
  apiRequest,
  clearSessionTokens,
  getRefreshToken,
  httpRequest,
  setAuthToken,
  setRefreshToken,
} from './client';
import type {
  AuthResponse,
  ChangePasswordRequest,
  DeleteAccountRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RefreshTokenRequest,
  RegisterRequest,
} from '../types/auth';

export async function registerUser(data: RegisterRequest): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (res?.token) {
    await setAuthToken(res.token);
  }
  if (res?.refreshToken) {
    await setRefreshToken(res.refreshToken);
  }
  return res;
}

export async function loginUser(data: LoginRequest): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (res?.token) {
    await setAuthToken(res.token);
  }
  if (res?.refreshToken) {
    await setRefreshToken(res.refreshToken);
  }
  return res;
}

export async function refreshSessionToken(data: RefreshTokenRequest): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (res?.token) {
    await setAuthToken(res.token);
  }
  if (res?.refreshToken) {
    await setRefreshToken(res.refreshToken);
  }
  return res;
}

export async function logoutUser(): Promise<void> {
  const currentRefresh = await getRefreshToken();
  try {
    if (currentRefresh) {
      await apiRequest<void>('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: currentRefresh }),
      });
    }
  } catch {
    // Игнорируем ошибку сети/токена при выходе — локальную сессию всё равно очищаем
  } finally {
    await clearSessionTokens(false);
  }
}

export async function logoutAllUserSessions(): Promise<void> {
  try {
    await httpRequest<void>('/auth/logout-all', {
      method: 'POST',
    });
  } finally {
    await clearSessionTokens(false);
  }
}

export async function changeUserPassword(data: ChangePasswordRequest): Promise<AuthResponse> {
  const res = await httpRequest<AuthResponse>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
    refreshOnlyOnBearerChallenge: true,
  });
  if (res?.token) {
    await setAuthToken(res.token);
  }
  if (res?.refreshToken) {
    await setRefreshToken(res.refreshToken);
  }
  return res;
}

export async function deleteCurrentUserAccount(data: DeleteAccountRequest): Promise<void> {
  await httpRequest<void>('/auth/me', {
    method: 'DELETE',
    body: JSON.stringify(data),
    refreshOnlyOnBearerChallenge: true,
  });
  await clearSessionTokens(false);
}

export async function requestPasswordReset(data: ForgotPasswordRequest): Promise<void> {
  await apiRequest<void>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
