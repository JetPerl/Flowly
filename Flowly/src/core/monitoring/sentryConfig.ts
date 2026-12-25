const SENTRY_DSN_REGEX = /^https?:\/\/.+@.+/i;

export function parseSentryDsn(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !SENTRY_DSN_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function resolveSentryEnvironment(
  isDev: boolean,
  explicitEnv?: string | null,
): string {
  if (typeof explicitEnv === 'string' && explicitEnv.trim().length > 0) {
    return explicitEnv.trim();
  }
  return isDev ? 'development' : 'production';
}

export function shouldEnableNativeSentry(
  executionEnvironment?: string | null,
  platformOs?: string,
): boolean {
  if (executionEnvironment === 'storeClient') return false;
  if (platformOs === 'web') return false;
  return true;
}

export function buildSentryUserPayload(
  user?: { id?: number | string | null } | null,
): { id: string } | null {
  if (!user || user.id === null || user.id === undefined) return null;
  const normalized = String(user.id).trim();
  if (!normalized) return null;
  return { id: normalized };
}

