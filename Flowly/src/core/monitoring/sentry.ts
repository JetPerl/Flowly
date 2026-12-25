import type React from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import {
  buildSentryUserPayload,
  parseSentryDsn,
  resolveSentryEnvironment,
  shouldEnableNativeSentry,
} from './sentryConfig';

let initialized = false;

export function initSentry(): boolean {
  if (initialized) return true;
  const dsn = parseSentryDsn(process.env.EXPO_PUBLIC_SENTRY_DSN);
  if (!dsn) {
    return false;
  }

  try {
    const version = Constants.expoConfig?.version || '1.0.0';
    const build = Constants.nativeBuildVersion;
    const release = build ? `flowly@${version}+${build}` : `flowly@${version}`;

    Sentry.init({
      dsn,
      environment: resolveSentryEnvironment(
        __DEV__,
        process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT,
      ),
      release,
      enableNative: shouldEnableNativeSentry(
        Constants.executionEnvironment,
        Platform.OS,
      ),
      tracesSampleRate: __DEV__ ? 0 : 0.2,
      sendDefaultPii: false,
      attachStacktrace: true,
    });
    initialized = true;
    return true;
  } catch (err) {
    console.warn('Sentry init failed', err);
    return false;
  }
}

export function captureAppException(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  if (!initialized) return;
  try {
    if (context) {
      Sentry.withScope(scope => {
        scope.setContext('app', context);
        Sentry.captureException(error);
      });
      return;
    }
    Sentry.captureException(error);
  } catch (err) {
    console.warn('Sentry captureException failed', err);
  }
}

export function setSentryUser(
  user: { id?: number | string | null } | null,
): void {
  if (!initialized) return;
  try {
    Sentry.setUser(buildSentryUserPayload(user));
  } catch (err) {
    console.warn('Sentry setUser failed', err);
  }
}

export function wrapRootWithSentry<T extends React.ComponentType<any>>(
  Component: T,
): T {
  if (!initialized) {
    return Component;
  }
  try {
    return Sentry.wrap(Component) as T;
  } catch {
    return Component;
  }
}

