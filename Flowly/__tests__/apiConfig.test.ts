jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: {} },
}));

import { resolveApiBaseUrl } from '@/api/config';

describe('resolveApiBaseUrl', () => {
  it('trims and strips trailing slashes from explicit envApiUrl in dev and prod', () => {
    expect(
      resolveApiBaseUrl({
        envApiUrl: '  https://api.flowly.app///  ',
        debuggerHost: '192.168.1.10',
        isDev: true,
      }),
    ).toBe('https://api.flowly.app');

    expect(
      resolveApiBaseUrl({
        envApiUrl: 'https://api.flowly.app/',
        isDev: false,
      }),
    ).toBe('https://api.flowly.app');
  });

  it('uses debuggerHost in dev when envApiUrl is empty', () => {
    expect(
      resolveApiBaseUrl({
        envApiUrl: '   ',
        debuggerHost: '192.168.0.42',
        isDev: true,
      }),
    ).toBe('http://192.168.0.42:8080');
  });

  it('falls back to localhost in dev when envApiUrl and debuggerHost are empty', () => {
    expect(
      resolveApiBaseUrl({
        envApiUrl: undefined,
        debuggerHost: undefined,
        isDev: true,
      }),
    ).toBe('http://localhost:8080');
  });

  it('throws in production when envApiUrl is missing or whitespace-only', () => {
    expect(() =>
      resolveApiBaseUrl({
        envApiUrl: undefined,
        debuggerHost: '192.168.0.42',
        isDev: false,
      }),
    ).toThrow('EXPO_PUBLIC_API_URL must be configured for production builds.');

    expect(() =>
      resolveApiBaseUrl({
        envApiUrl: '   ',
        isDev: false,
      }),
    ).toThrow('EXPO_PUBLIC_API_URL must be configured for production builds.');
  });
});

