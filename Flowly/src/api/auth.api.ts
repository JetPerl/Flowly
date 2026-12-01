import {
  apiRequest,
  clearSessionTokens,
  getRefreshToken,
  setAuthToken,
  setRefreshToken,
} from './client';
import type {
  AuthResponse,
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
