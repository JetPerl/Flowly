import Constants from 'expo-constants';

export type ResolveApiBaseUrlOptions = {
  envApiUrl?: string;
  debuggerHost?: string;
  isDev?: boolean;
};

export function resolveApiBaseUrl(options: ResolveApiBaseUrlOptions = {}): string {
  const { envApiUrl, debuggerHost, isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false } = options;
  const trimmedEnvUrl = envApiUrl?.trim();

  if (trimmedEnvUrl) {
    return trimmedEnvUrl.replace(/\/+$/, '');
  }

  if (!isDev) {
    throw new Error('EXPO_PUBLIC_API_URL must be configured for production builds.');
  }

  return debuggerHost ? `http://${debuggerHost}:8080` : 'http://localhost:8080';
}

const debuggerHost = Constants.expoConfig?.hostUri?.split(':')[0];

export const API_BASE_URL = resolveApiBaseUrl({
  envApiUrl: process.env.EXPO_PUBLIC_API_URL,
  debuggerHost,
  isDev: typeof __DEV__ !== 'undefined' ? __DEV__ : false,
});
export const API_PREFIX = '/api/v1';