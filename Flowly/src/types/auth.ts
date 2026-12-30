export interface AuthResponse {
  token: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  keycloakId: string;
  email: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface LogoutRequest {
  refreshToken: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface DeleteAccountRequest {
  password: string;
}

export type UserGender = 'MALE' | 'FEMALE';

export interface UserProfile {
  id: number;
  email: string;
  baseCurrency: string;
  fullName?: string | null;
  birthDate?: string | null;
  gender?: UserGender | null;
  country?: string | null;
  avatarUrl?: string | null;
  onboardingCompleted?: boolean;
  createdAt?: string;
}

export interface UpdateUserProfileRequest {
  baseCurrency?: string | null;
  fullName?: string | null;
  birthDate?: string | null;
  gender?: UserGender | null;
  country?: string | null;
  clearBirthDate?: boolean;
  clearGender?: boolean;
  onboardingCompleted?: boolean;
}

export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)\S{8,72}$/;

export function validatePasswordRules(password: string): string | null {
  if (password.length < 8 || password.length > 72) {
    return 'Пароль должен содержать от 8 до 72 символов';
  }
  if (/\s/.test(password)) {
    return 'Пароль не должен содержать пробелы';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Пароль должен содержать хотя бы одну латинскую букву и одну цифру';
  }
  return null;
}
