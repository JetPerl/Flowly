import {
  buildSentryUserPayload,
  parseSentryDsn,
  resolveSentryEnvironment,
  shouldEnableNativeSentry,
} from '../src/core/monitoring/sentryConfig';

describe('sentryConfig', () => {
  it('validates and trims Sentry DSN values', () => {
    expect(parseSentryDsn(undefined)).toBeNull();
    expect(parseSentryDsn('')).toBeNull();
    expect(parseSentryDsn('   ')).toBeNull();
    expect(parseSentryDsn('not-a-dsn')).toBeNull();
    expect(
      parseSentryDsn('  https://publicKey@o123456.ingest.sentry.io/789  '),
    ).toBe('https://publicKey@o123456.ingest.sentry.io/789');
  });

  it('resolves environment from explicit value or __DEV__ flag', () => {
    expect(resolveSentryEnvironment(true, 'staging')).toBe('staging');
    expect(resolveSentryEnvironment(true, '  ')).toBe('development');
    expect(resolveSentryEnvironment(false, undefined)).toBe('production');
  });

  it('disables native Sentry in Expo Go and web environments', () => {
    expect(shouldEnableNativeSentry('storeClient', 'ios')).toBe(false);
    expect(shouldEnableNativeSentry('standalone', 'web')).toBe(false);
    expect(shouldEnableNativeSentry('standalone', 'ios')).toBe(true);
    expect(shouldEnableNativeSentry('bare', 'android')).toBe(true);
  });

  it('builds PII-free user payload containing only opaque id', () => {
    expect(buildSentryUserPayload(null)).toBeNull();
    expect(buildSentryUserPayload({ id: null })).toBeNull();
    expect(buildSentryUserPayload({ id: '   ' })).toBeNull();
    expect(buildSentryUserPayload({ id: 42 })).toEqual({ id: '42' });
  });
});

