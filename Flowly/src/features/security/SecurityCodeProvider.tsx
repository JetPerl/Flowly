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
import { AppState, type AppStateStatus, DeviceEventEmitter, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { getSecureItem, removeSecureItem, setSecureItem } from '@/security/secureStorage';
import { LockScreenOverlay } from './components/LockScreenOverlay';
import {
  SECURITY_BIOMETRY_STORAGE_KEY,
  SECURITY_CODE_LENGTH,
  SECURITY_CODE_SECURE_KEY,
  SECURITY_CODE_STORAGE_KEY,
  SECURITY_FORCE_REAUTH_EVENT,
  SECURITY_IDLE_TIMEOUT_MS,
  sanitizeSecurityCode,
} from './constants';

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
  setBiometricsEnabled: (enabled: boolean) => Promise<void>;
  tryBiometricUnlock: (manual?: boolean) => Promise<boolean>;
};

const SecurityCodeContext = createContext<SecurityCodeContextValue | undefined>(undefined);

export const useSecurityCode = (): SecurityCodeContextValue => {
  const ctx = useContext(SecurityCodeContext);
  if (!ctx) {
    throw new Error('useSecurityCode must be used within SecurityCodeProvider');
  }
  return ctx;
};

export const SecurityCodeProvider = ({ children }: { children: ReactNode }) => {
  const [storedCode, setStoredCode] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricsReason, setBiometricsReason] = useState<string | undefined>(undefined);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);

  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInteractionRef = useRef<number>(Date.now());
  const biometricAttemptedRef = useRef(false);
  const backgroundedAtRef = useRef<number | null>(null);
  const autoBiometricAllowedRef = useRef(true);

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
      setBiometricsReason('Не найден нативный модуль биометрии. Пересоберите dev‑client.');
      setBiometricsAvailable(false);
      return false;
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        let saved = await getSecureItem(SECURITY_CODE_SECURE_KEY);
        if (saved) {
          await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(() => undefined);
        } else {
          const legacySaved = await AsyncStorage.getItem(SECURITY_CODE_STORAGE_KEY);
          if (legacySaved) {
            const normalizedLegacy = sanitizeSecurityCode(legacySaved);
            if (normalizedLegacy.length === SECURITY_CODE_LENGTH) {
              await setSecureItem(SECURITY_CODE_SECURE_KEY, normalizedLegacy);
              saved = normalizedLegacy;
            }
            await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(() => undefined);
          }
        }
        const savedBiometry = await AsyncStorage.getItem(SECURITY_BIOMETRY_STORAGE_KEY);
        const available = await evaluateBiometricsAvailability();
        if (saved) {
          setStoredCode(saved);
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
    load();
  }, [evaluateBiometricsAvailability]);

  const clearTimer = useCallback(() => {
    if (inactivityTimer.current) {
      clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    }
  }, []);

  const scheduleInactivityLock = useCallback(() => {
    clearTimer();
    if (!storedCode || locked) return;
    inactivityTimer.current = setTimeout(() => setLocked(true), SECURITY_IDLE_TIMEOUT_MS);
  }, [clearTimer, storedCode, locked]);

  const enable = useCallback(
    async (code: string) => {
      const normalized = sanitizeSecurityCode(code);
      if (normalized.length !== SECURITY_CODE_LENGTH) return;
      try {
        await setSecureItem(SECURITY_CODE_SECURE_KEY, normalized);
        await AsyncStorage.removeItem(SECURITY_CODE_STORAGE_KEY).catch(() => undefined);
        setStoredCode(normalized);
        setLocked(false);
        lastInteractionRef.current = Date.now();
        scheduleInactivityLock();
      } catch (e) {
        console.warn('Security code save error', e);
      }
    },
    [scheduleInactivityLock],
  );

  const disable = useCallback(async () => {
    setLocked(false);
    setStoredCode(null);
    clearTimer();
    setBiometricsEnabled(false);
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
  }, [clearTimer]);

  const markActivity = useCallback(() => {
    if (!storedCode || locked) return;
    lastInteractionRef.current = Date.now();
    scheduleInactivityLock();
  }, [locked, scheduleInactivityLock, storedCode]);

  const unlock = useCallback(
    async (value: string) => {
      if (!storedCode) return true;
      const normalized = sanitizeSecurityCode(value);
      const ok = normalized === storedCode;
      if (ok) {
        setLocked(false);
        lastInteractionRef.current = Date.now();
        scheduleInactivityLock();
      }
      return ok;
    },
    [scheduleInactivityLock, storedCode],
  );

  const setBiometry = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        const available = await evaluateBiometricsAvailability();
        if (!available) {
          setBiometricsEnabled(false);
          await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY);
          return;
        }
      }
      setBiometricsEnabled(enabled);
      try {
        if (enabled) {
          await AsyncStorage.setItem(SECURITY_BIOMETRY_STORAGE_KEY, '1');
        } else {
          await AsyncStorage.removeItem(SECURITY_BIOMETRY_STORAGE_KEY);
        }
      } catch (e) {
        console.warn('Security biometry persist error', e);
      }
    },
    [evaluateBiometricsAvailability],
  );

  const tryBiometricUnlock = useCallback(
    async (manual = false) => {
      if (!biometricsEnabled || !biometricsAvailable || !locked || biometricBusy) return false;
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
          setLocked(false);
          lastInteractionRef.current = Date.now();
          scheduleInactivityLock();
          return true;
        }
        if (!manual) {
          autoBiometricAllowedRef.current = false;
        }
        return false;
      } catch (e) {
        console.warn('Biometric unlock error', e);
        if (!manual) {
          autoBiometricAllowedRef.current = false;
        }
        return false;
      } finally {
        setBiometricBusy(false);
      }
    },
    [biometricBusy, biometricsAvailable, biometricsEnabled, locked, scheduleInactivityLock],
  );

  useEffect(() => {
    biometricAttemptedRef.current = false;
  }, [locked]);

  useEffect(() => {
    if (locked && biometricsEnabled && biometricsAvailable && !biometricAttemptedRef.current) {
      if (autoBiometricAllowedRef.current) {
        biometricAttemptedRef.current = true;
        tryBiometricUnlock();
      }
    }
  }, [biometricsAvailable, biometricsEnabled, locked, tryBiometricUnlock]);

  useEffect(() => {
    scheduleInactivityLock();
    return clearTimer;
  }, [clearTimer, scheduleInactivityLock]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(SECURITY_FORCE_REAUTH_EVENT, () => {
      if (!storedCode) return;
      clearTimer();
      setLocked(true);
      biometricAttemptedRef.current = false;
      autoBiometricAllowedRef.current = true;
    });
    return () => sub.remove();
  }, [clearTimer, storedCode]);

  useEffect(() => {
    const onAppStateChange = (next: AppStateStatus) => {
      if (!storedCode) return;
      const handleActive = async () => {
        const available = await evaluateBiometricsAvailability();
        if (next !== 'active') {
          lastInteractionRef.current = Date.now();
          backgroundedAtRef.current = Date.now();
          clearTimer();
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
          setLocked(true);
          clearTimer();
          biometricAttemptedRef.current = false;
          autoBiometricAllowedRef.current = true;
        } else if (!locked) {
          lastInteractionRef.current = Date.now();
          scheduleInactivityLock();
        }
        if (
          locked &&
          available &&
          biometricsEnabled &&
          !biometricBusy &&
          autoBiometricAllowedRef.current
        ) {
          biometricAttemptedRef.current = false;
          tryBiometricUnlock();
        }
      };
      handleActive();
    };
    const sub = AppState.addEventListener('change', onAppStateChange);
    return () => sub.remove();
  }, [
    biometricsEnabled,
    biometricBusy,
    clearTimer,
    evaluateBiometricsAvailability,
    locked,
    scheduleInactivityLock,
    storedCode,
    tryBiometricUnlock,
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

  return (
    <SecurityCodeContext.Provider value={ctxValue}>
      <View
        style={styles.fill}
        onStartShouldSetResponderCapture={handleTouch}
        onTouchStart={handleTouch}
      >
        {children}
        {!loading && locked && storedCode ? (
          <LockScreenOverlay
            onUnlock={unlock}
            biometricsEnabled={biometricsEnabled && biometricsAvailable}
            onBiometricUnlock={tryBiometricUnlock}
            biometricBusy={biometricBusy}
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

