import type { UserProfile } from '@/types/auth';
import {
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_BASE_SECONDS,
  PIN_LOCKOUT_MAX_SECONDS,
} from './constants';

export type LockScreenUser = Pick<UserProfile, 'fullName' | 'email'> | null | undefined;

export function extractLockDisplayName(user: LockScreenUser): string | null {
  const fullName = user?.fullName?.trim();
  if (fullName) {
    const firstWord = fullName.split(/\s+/)[0]?.trim();
    if (firstWord) return firstWord;
  }

  const email = user?.email?.trim();
  if (email) {
    const localPart = email.split('@')[0]?.trim();
    if (localPart && localPart.length <= 20) {
      return localPart;
    }
  }

  return null;
}

export function buildLockGreeting(user: LockScreenUser): string {
  const name = extractLockDisplayName(user);
  return name ? `Здравствуйте, ${name}!` : 'Здравствуйте!';
}

export function buildUserInitials(user: LockScreenUser): string | null {
  const fullName = user?.fullName?.trim();
  if (fullName) {
    const words = fullName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const first = Array.from(words[0])[0] ?? '';
      const second = Array.from(words[1])[0] ?? '';
      const combined = `${first}${second}`.toUpperCase();
      return combined || null;
    }
    if (words.length === 1) {
      return Array.from(words[0])[0]?.toUpperCase() ?? null;
    }
  }

  const email = user?.email?.trim();
  if (email) {
    const localPart = email.split('@')[0]?.replace(/[^A-Za-zА-Яа-яЁё0-9]/g, '');
    if (localPart) {
      return Array.from(localPart)[0]?.toUpperCase() ?? null;
    }
  }

  return null;
}

export function computeLockoutSeconds(failedAttempts: number): number {
  if (!Number.isFinite(failedAttempts) || failedAttempts < MAX_PIN_ATTEMPTS) {
    return 0;
  }
  if (failedAttempts % MAX_PIN_ATTEMPTS !== 0) {
    return 0;
  }
  const tier = Math.floor(failedAttempts / MAX_PIN_ATTEMPTS) - 1;
  const seconds = PIN_LOCKOUT_BASE_SECONDS * Math.pow(2, tier);
  return Math.min(seconds, PIN_LOCKOUT_MAX_SECONDS);
}

