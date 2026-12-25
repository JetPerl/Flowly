import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Alert,
  AppState,
  type AppStateStatus,
  DeviceEventEmitter,
  StyleSheet,
  View,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '@/auth/AuthContext';
import { useAvatar } from '@/avatar/AvatarContext';
import { queryClient } from '@/core/query';
import {
  getSecureItem,
  removeSecureItem,
  setSecureItem,
} from '@/security/secureStorage';
import { AppLaunchSplash } from '@/shared/ui';
import { LockScreenOverlay } from './components/LockScreenOverlay';
import {
  SECURITY_BIOMETRY_STORAGE_KEY,
  SECURITY_CODE_LENGTH,
  SECURITY_CODE_SECURE_KEY,
  SECURITY_CODE_STORAGE_KEY,
  SECURITY_FORCE_REAUTH_EVENT,
  SECURITY_IDLE_TIMEOUT_MS,
  SECURITY_LOCKOUT_STORAGE_KEY,
  sanitizeSecurityCode,
} from './constants';
import { computeLockoutSeconds } from './lockScreenHelpers';

export type SecurityCodeContextValue = {
  enabled: boolean;
  locked: boolean;
  loading: boolean;
  enable: (code: string) => Promise<void>;
  disable: () => Promise<void>;
  unlock: (code: string) => Promise<boolean>;
  markActivity: () => void;
  biometricsEnabled: boolean;
  biometricsAvailable: boolean;
  biometricsReason?: string;
  setBiometricsEnabled: (enabled: boolean) => Promise<boolean>;
  tryBiometricUnlock: (manual?: boolean) => Promise<boolean>;
};

interface PersistedLockoutState {
  failedAttempts: number;
  lockoutUntilMs: number | null;
}

const SecurityCodeContext = createContext<SecurityCodeContextValue | undefined>(
  undefined,
);

export const useSecurityCode = (): SecurityCodeContextValue => {
  const ctx = useContext(SecurityCodeContext);
  if (!ctx) {
    throw new Error('useSecurityCode must be used within SecurityCodeProvider');
  }
  return ctx;
};

export const SecurityCodeProvider = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, user, logout } = useAuth();
  const { avatarUri } = useAvatar();

  const [storedCode, setStoredCode] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [appState, setAppState] = useState<AppStateStatus>(
    (AppState.currentState as AppStateStatus) || 'active',
  );
  const [isBackgrounded, setIsBackgrounded] = useState(
    AppState.currentState === 'background',
  );
  const [unlockSplashMounted, setUnlockSplashMounted] = useState(false);
  const [unlockSplashVisible, setUnlockSplashVisible] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricsReason, setBiometricsReason] = useState<string | undefined>(
    undefined,
  );
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntilMs, setLockoutUntilMs] = useState<number | null>(null);

  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastInteractionRef = useRef<number>(Date.now());
  const biometricAttemptedRef = useRef(false);
  const biometricBusyRef = useRef(false);
  const backgroundedAtRef = useRef<number | null>(null);
  const autoBiometricAllowedRef = useRef(true);
  const wasAuthenticatedRef = useRef(isAuthenticated);
  const failedAttemptsRef = useRef(0);
  failedAttemptsRef.current = failedAttempts;
  const lockoutUntilMsRef = useRef<number | null>(null);
  lockoutUntilMsRef.current = lockoutUntilMs;

  const clearUnlockTimers = useCallback(() => {
    if (unlockRevealTimerRef.current) {
      clearTimeout(unlockRevealTimerRef.current);
      unlockRevealTimerRef.current = null;
    }
    if (unlockPollTimerRef.current) {
      clearInterval(unlockPollTimerRef.current);
      unlockPollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearUnlockTimers();
    };
  }, [clearUnlockTimers]);

  const persistLockout = useCallback(
    async (nextFailed: number, nextLockoutUntil: number | null) => {
      try {
        if (nextFailed === 0 && !nextLockoutUntil) {
          await AsyncStorage.removeItem(SECURITY_LOCKOUT_STORAGE_KEY);
          return;
        }
        const payload: PersistedLockoutState = {
          failedAttempts: nextFailed,
          lockoutUntilMs: nextLockoutUntil,
        };
        await AsyncStorage.setItem(
          SECURITY_LOCKOUT_STORAGE_KEY,
          JSON.stringify(payload),
        );
      } catch (e) {
        console.warn('Security lockout persist error', e);
      }
    },
    [],
  );

  const clearLockoutState = useCallback(async () => {
    failedAttemptsRef.current = 0;
    lockoutUntilMsRef.current = null;
    setFailedAttempts(0);
    setLockoutUntilMs(null);
    await persistLockout(0, null);
  }, [persistLockout]);

  const evaluateBiometricsAvailability = useCallback(async () => {
    try {
      const [hw, enrolled, types] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
        LocalAuthentication.supportedAuthenticationTypesAsync(),
      ]);
      const faceConst =
        (LocalAuthentication as any).AuthenticationType?.FACIAL_RECOGNITION ??
        (LocalAuthentication as any).AuthenticationType?.FACIAL;
      const hasType =
        types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT) ||
        (faceConst ? types.includes(faceConst) : false);
      const available = hw && enrolled && (hasType || types.length === 0);
      if (!available) {
        let reason = 'Биометрия недоступна';
        if (!hw) reason = 'На устройстве нет Face ID / Touch ID';
        else if (!hasType) reason = 'Тип биометрии не поддерживается';
        else if (!enrolled) reason = 'Биометрия не настроена в системе';
        setBiometricsReason(reason);
      } else {
        setBiometricsReason(undefined);
      }
      setBiometricsAvailable(available);
      return available;
    } catch (e) {
      console.warn('Biometric availability error', e);
      setBiometricsReason(
        'Не найден нативный модуль биометрии. Пересоберите dev‑client.',
      );
      setBiometricsAvailable(false);
      return false;
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        let saved = await getSecureItem(SECURITY_CODE_SECURE_KEY);
        if (saved) {
          await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(
            () => undefined,
          );
        } else {
          const legacySaved = await AsyncStorage.getItem(
            SECURITY_CODE_STORAGE_KEY,
          );
          if (legacySaved) {
            const normalizedLegacy = sanitizeSecurityCode(legacySaved);
            if (normalizedLegacy.length === SECURITY_CODE_LENGTH) {
              await setSecureItem(SECURITY_CODE_SECURE_KEY, normalizedLegacy);
              saved = normalizedLegacy;
            }
            await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(
              () => undefined,
            );
          }
        }
        const [savedBiometry, savedLockoutRaw, available] = await Promise.all([
          AsyncStorage.getItem(SECURITY_BIOMETRY_STORAGE_KEY),
          AsyncStorage.getItem(SECURITY_LOCKOUT_STORAGE_KEY),
          evaluateBiometricsAvailability(),
        ]);

        if (savedLockoutRaw) {
          try {
            const parsed = JSON.parse(
              savedLockoutRaw,
            ) as Partial<PersistedLockoutState>;
            const attempts =
              typeof parsed.failedAttempts === 'number' &&
              parsed.failedAttempts > 0
                ? parsed.failedAttempts
                : 0;
            const until =
              typeof parsed.lockoutUntilMs === 'number' &&
              parsed.lockoutUntilMs > Date.now()
                ? parsed.lockoutUntilMs
                : null;
            failedAttemptsRef.current = attempts;
            lockoutUntilMsRef.current = until;
            setFailedAttempts(attempts);
            setLockoutUntilMs(until);
          } catch {
            await AsyncStorage.removeItem(SECURITY_LOCKOUT_STORAGE_KEY).catch(
              () => undefined,
            );
          }
        }

        if (saved) {
          setStoredCode(saved);
          biometricAttemptedRef.current = false;
          autoBiometricAllowedRef.current = true;
          setLocked(true);
          lastInteractionRef.current = Date.now();
        }
        if (savedBiometry === '1' && available) {
          setBiometricsEnabled(true);
        }
      } catch (e) {
        console.warn('Security code load error', e);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [evaluateBiometricsAvailability]);

  const clearTimer = useCallback(() => {
    if (inactivityTimer.current) {
      clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    }
  }, []);

  const scheduleInactivityLock = useCallback(() => {
    clearTimer();
    if (!storedCode || locked || !isAuthenticated) return;
    inactivityTimer.current = setTimeout(() => {
      biometricAttemptedRef.current = false;
      autoBiometricAllowedRef.current = true;
      setLocked(true);
    }, SECURITY_IDLE_TIMEOUT_MS);
  }, [clearTimer, isAuthenticated, locked, storedCode]);

  const completeUnlockSmoothly = useCallback(() => {
    clearUnlockTimers();
    const startedAt = Date.now();
    setUnlockSplashMounted(true);
    setUnlockSplashVisible(true);

    // Let the launch splash fade in before unmounting the lock screen underneath
    unlockRevealTimerRef.current = setTimeout(() => {
      unlockRevealTimerRef.current = null;
      setLocked(false);
      lastInteractionRef.current = Date.now();
    }, 200);

    // Wait until active queries settle (min 420ms, hard cap 700ms), then fade out smoothly
    unlockPollTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const queriesIdle = queryClient.isFetching() === 0;
      if ((elapsed >= 420 && queriesIdle) || elapsed >= 700) {
        if (unlockPollTimerRef.current) {
          clearInterval(unlockPollTimerRef.current);
          unlockPollTimerRef.current = null;
        }
        setUnlockSplashVisible(false);
      }
    }, 80);
  }, [clearUnlockTimers]);

  const handleUnlockSplashFadeComplete = useCallback(() => {
    setUnlockSplashMounted(false);
  }, []);

  const enable = useCallback(
    async (code: string) => {
      const normalized = sanitizeSecurityCode(code);
      if (normalized.length !== SECURITY_CODE_LENGTH) return;
      try {
        await setSecureItem(SECURITY_CODE_SECURE_KEY, normalized);
        await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(
          () => undefined,
        );
        await clearLockoutState();
        setStoredCode(normalized);
        setLocked(false);
        lastInteractionRef.current = Date.now();
        scheduleInactivityLock();
      } catch (e) {
        console.warn('Security code save error', e);
      }
    },
    [clearLockoutState, scheduleInactivityLock],
  );

  const disable = useCallback(async () => {
    clearUnlockTimers();
    setUnlockSplashMounted(false);
    setUnlockSplashVisible(false);
    setLocked(false);
    setStoredCode(null);
    clearTimer();
    setBiometricsEnabled(false);
    await clearLockoutState();
    try {
      await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY);
    } catch (e) {
      console.warn('Security biometry clear error', e);
    }
    try {
      await removeSecureItem(SECURITY_CODE_SECURE_KEY);
      await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY);
    } catch (e) {
      console.warn('Security code clear error', e);
    }
  }, [clearLockoutState, clearTimer, clearUnlockTimers]);

  // Clear local PIN whenever the user logs out or loses their session
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      void disable();
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [disable, isAuthenticated]);

  const markActivity = useCallback(() => {
    if (!storedCode || locked || !isAuthenticated) return;
    lastInteractionRef.current = Date.now();
    scheduleInactivityLock();
  }, [isAuthenticated, locked, scheduleInactivityLock, storedCode]);

  const unlock = useCallback(
    async (value: string) => {
      if (!storedCode) return true;
      const now = Date.now();
      if (lockoutUntilMsRef.current && lockoutUntilMsRef.current > now) {
        return false;
      }

      const normalized = sanitizeSecurityCode(value);
      const ok = normalized === storedCode;
      if (ok) {
        await clearLockoutState();
        completeUnlockSmoothly();
        return true;
      }

      const nextFailed = failedAttemptsRef.current + 1;
      const lockoutSec = computeLockoutSeconds(nextFailed);
      const nextLockoutUntil =
        lockoutSec > 0 ? Date.now() + lockoutSec * 1000 : null;
      failedAttemptsRef.current = nextFailed;
      lockoutUntilMsRef.current = nextLockoutUntil;
      setFailedAttempts(nextFailed);
      setLockoutUntilMs(nextLockoutUntil);
      await persistLockout(nextFailed, nextLockoutUntil);
      return false;
    },
    [clearLockoutState, completeUnlockSmoothly, persistLockout, storedCode],
  );

  const handleForgotCode = useCallback(() => {
    void (async () => {
      await disable();
      await logout();
    })();
  }, [disable, logout]);

  const setBiometry = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      if (!enabled) {
        setBiometricsEnabled(false);
        try {
          await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY);
        } catch (e) {
          console.warn('Security biometry persist error', e);
        }
        return false;
      }

      const available = await evaluateBiometricsAvailability();
      if (!available) {
        setBiometricsEnabled(false);
        await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY).catch(
          () => undefined,
        );
        Alert.alert(
          'Face ID недоступен',
          'Проверьте, что биометрия настроена в настройках устройства.',
          undefined,
          { userInterfaceStyle: 'dark' },
        );
        return false;
      }

      biometricBusyRef.current = true;
      setBiometricBusy(true);
      try {
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Подтвердите включение Face ID',
          cancelLabel: 'Отмена',
          disableDeviceFallback: true,
          requireConfirmation: false,
        });
        if (!result.success) {
          setBiometricsEnabled(false);
          await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY).catch(
            () => undefined,
          );
          const errorCode: string | undefined = result.error;
          const isCancel =
            errorCode === 'user_cancel' ||
            errorCode === 'system_cancel' ||
            errorCode === 'app_cancel' ||
            errorCode === 'user_fallback';
          if (!isCancel) {
            let message = 'Не удалось подтвердить Face ID.';
            if (errorCode === 'lockout') {
              message =
                'Биометрия временно заблокирована. Разблокируйте устройство кодом и попробуйте снова.';
            } else if (
              errorCode === 'not_available' ||
              errorCode === 'not_enrolled'
            ) {
              message =
                'Face ID недоступен или не настроен в настройках устройства.';
            } else if (errorCode === 'missing_usage_description') {
              message =
                'Отсутствует разрешение NSFaceIDUsageDescription. Пересоберите приложение.';
            }
            Alert.alert('Face ID не включён', message, undefined, {
              userInterfaceStyle: 'dark',
            });
          }
          return false;
        }
      } catch (e) {
        console.warn('Biometric enable error', e);
        setBiometricsEnabled(false);
        await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY).catch(
          () => undefined,
        );
        Alert.alert(
          'Face ID не включён',
          'Произошла ошибка при проверке биометрии.',
          undefined,
          { userInterfaceStyle: 'dark' },
        );
        return false;
      } finally {
        biometricBusyRef.current = false;
        setBiometricBusy(false);
      }

      setBiometricsEnabled(true);
      try {
        await AsyncStorage.setItem(SECURITY_BIOMETRY_STORAGE_KEY, '1');
      } catch (e) {
        console.warn('Security biometry persist error', e);
      }
      return true;
    },
    [evaluateBiometricsAvailability],
  );

  const tryBiometricUnlock = useCallback(
    async (manual = false) => {
      if (
        !isAuthenticated ||
        !biometricsEnabled ||
        !biometricsAvailable ||
        !locked ||
        biometricBusyRef.current
      ) {
        return false;
      }
      biometricBusyRef.current = true;
      setBiometricBusy(true);
      try {
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Вход по биометрии',
          fallbackLabel: 'Использовать код',
          cancelLabel: 'Отмена',
          disableDeviceFallback: true,
          requireConfirmation: false,
        });
        if (result.success) {
          await clearLockoutState();
          completeUnlockSmoothly();
          return true;
        }
        const errorCode: string | undefined = result.error;
        const isCancel =
          errorCode === 'user_cancel' ||
          errorCode === 'system_cancel' ||
          errorCode === 'app_cancel' ||
          errorCode === 'user_fallback';
        if (manual && !isCancel) {
          let message = 'Не удалось выполнить вход по биометрии. Введите код доступа.';
          if (errorCode === 'lockout') {
            message =
              'Слишком много неудачных попыток. Введите код доступа.';
          } else if (
            errorCode === 'not_available' ||
            errorCode === 'not_enrolled'
          ) {
            message =
              'Face ID недоступен или не настроен в настройках устройства.';
          } else if (errorCode === 'missing_usage_description') {
            message =
              'Отсутствует разрешение NSFaceIDUsageDescription. Пересоберите приложение.';
          }
          Alert.alert(
            'Биометрия временно недоступна',
            message,
            undefined,
            { userInterfaceStyle: 'dark' },
          );
        }
        if (!manual) {
          autoBiometricAllowedRef.current = false;
        }
        return false;
      } catch (e) {
        console.warn('Biometric unlock error', e);
        if (manual) {
          Alert.alert(
            'Ошибка биометрии',
            'Не удалось запустить Face ID. Введите код доступа.',
            undefined,
            { userInterfaceStyle: 'dark' },
          );
        } else {
          autoBiometricAllowedRef.current = false;
        }
        return false;
      } finally {
        biometricBusyRef.current = false;
        setBiometricBusy(false);
      }
    },
    [
      biometricsAvailable,
      biometricsEnabled,
      clearLockoutState,
      completeUnlockSmoothly,
      isAuthenticated,
      locked,
    ],
  );

  useEffect(() => {
    biometricAttemptedRef.current = false;
  }, [locked]);

  // Single auto-biometric trigger driven by `appState` and lock conditions
  useEffect(() => {
    if (
      !isAuthenticated ||
      loading ||
      !locked ||
      !storedCode ||
      !biometricsEnabled ||
      !biometricsAvailable ||
      biometricAttemptedRef.current ||
      !autoBiometricAllowedRef.current ||
      appState !== 'active'
    ) {
      return;
    }

    const timer = setTimeout(() => {
      if (
        !biometricAttemptedRef.current &&
        autoBiometricAllowedRef.current &&
        AppState.currentState === 'active'
      ) {
        biometricAttemptedRef.current = true;
        void tryBiometricUnlock(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [
    appState,
    biometricsAvailable,
    biometricsEnabled,
    isAuthenticated,
    loading,
    locked,
    storedCode,
    tryBiometricUnlock,
  ]);

  useEffect(() => {
    scheduleInactivityLock();
    return clearTimer;
  }, [clearTimer, scheduleInactivityLock]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      SECURITY_FORCE_REAUTH_EVENT,
      () => {
        if (!storedCode || !isAuthenticated) return;
        clearTimer();
        biometricAttemptedRef.current = false;
        autoBiometricAllowedRef.current = true;
        setLocked(true);
      },
    );
    return () => sub.remove();
  }, [clearTimer, isAuthenticated, storedCode]);

  useEffect(() => {
    const onAppStateChange = (next: AppStateStatus) => {
      setAppState(next);
      // Never cover the screen during Face ID's system sheet (`inactive` while biometricBusyRef is true)
      setIsBackgrounded(
        next === 'background' ||
          (next === 'inactive' && !biometricBusyRef.current && !locked),
      );
      if (!storedCode || !isAuthenticated) return;
      const handleActive = async () => {
        await evaluateBiometricsAvailability();
        if (next !== 'active') {
          if (next === 'background') {
            lastInteractionRef.current = Date.now();
            backgroundedAtRef.current = Date.now();
            biometricAttemptedRef.current = false;
            clearTimer();
          }
          return;
        }
        const backgroundDuration = backgroundedAtRef.current
          ? Date.now() - backgroundedAtRef.current
          : 0;
        backgroundedAtRef.current = null;
        const idleDuration = Date.now() - lastInteractionRef.current;
        const shouldLock =
          idleDuration >= SECURITY_IDLE_TIMEOUT_MS ||
          backgroundDuration >= SECURITY_IDLE_TIMEOUT_MS;
        if (shouldLock) {
          biometricAttemptedRef.current = false;
          autoBiometricAllowedRef.current = true;
          setLocked(true);
          clearTimer();
        } else if (!locked) {
          lastInteractionRef.current = Date.now();
          scheduleInactivityLock();
        }
      };
      void handleActive();
    };
    const sub = AppState.addEventListener('change', onAppStateChange);
    return () => sub.remove();
  }, [
    clearTimer,
    evaluateBiometricsAvailability,
    isAuthenticated,
    locked,
    scheduleInactivityLock,
    storedCode,
  ]);

  const handleTouch = useCallback(() => {
    markActivity();
    return false;
  }, [markActivity]);

  const ctxValue = useMemo<SecurityCodeContextValue>(
    () => ({
      enabled: Boolean(storedCode),
      locked: Boolean(storedCode) && locked,
      loading,
      enable,
      disable,
      unlock,
      markActivity,
      biometricsEnabled,
      biometricsAvailable,
      biometricsReason,
      setBiometricsEnabled: setBiometry,
      tryBiometricUnlock,
    }),
    [
      biometricsAvailable,
      biometricsEnabled,
      biometricsReason,
      disable,
      enable,
      loading,
      locked,
      markActivity,
      setBiometry,
      storedCode,
      tryBiometricUnlock,
      unlock,
    ],
  );

  const showPrivacyCover =
    isAuthenticated && Boolean(storedCode) && isBackgrounded && !locked;
  const showLoadingGuard = isAuthenticated && loading;
  const showLockScreen =
    isAuthenticated && !loading && locked && Boolean(storedCode);

  return (
    <SecurityCodeContext.Provider value={ctxValue}>
      <View
        style={styles.fill}
        onStartShouldSetResponderCapture={handleTouch}
        onTouchStart={handleTouch}
      >
        {children}
        {showLoadingGuard || showPrivacyCover ? (
          <AppLaunchSplash overlay />
        ) : null}
        {showLockScreen ? (
          <LockScreenOverlay
            user={user}
            avatarUri={avatarUri}
            onUnlock={unlock}
            onForgotCode={handleForgotCode}
            biometricsEnabled={biometricsEnabled && biometricsAvailable}
            onBiometricUnlock={tryBiometricUnlock}
            biometricBusy={biometricBusy}
            lockoutUntilMs={lockoutUntilMs}
          />
        ) : null}
        {unlockSplashMounted ? (
          <AppLaunchSplash
            overlay
            fadeIn
            visible={unlockSplashVisible}
            onFadeOutComplete={handleUnlockSplashFadeComplete}
          />
        ) : null}
      </View>
    </SecurityCodeContext.Provider>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
