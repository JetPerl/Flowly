import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { APP_FONT_FAMILY } from '@/shared/theme';
import { SECURITY_CODE_LENGTH, sanitizeSecurityCode } from '../constants';
import { buildLockGreeting, type LockScreenUser } from '../lockScreenHelpers';
import {
  SecurityAvatarHeader,
  SecurityBackdrop,
  SecurityPinDots,
  SecurityPinKeypad,
} from './SecurityPinShared';

const REVEAL_DURATION_MS = 300;
const MOUNT_FADE_DURATION_MS = 280;

export interface LockScreenOverlayProps {
  user: LockScreenUser;
  avatarUri: string | null;
  onUnlock: (code: string) => Promise<boolean>;
  onForgotCode: () => void;
  biometricsEnabled: boolean;
  onBiometricUnlock: (manual?: boolean) => Promise<boolean>;
  biometricBusy: boolean;
  lockoutUntilMs: number | null;
}

export function LockScreenOverlay({
  user,
  avatarUri,
  onUnlock,
  onForgotCode,
  biometricsEnabled,
  onBiometricUnlock,
  biometricBusy,
  lockoutUntilMs,
}: LockScreenOverlayProps) {
  const { height: windowHeight } = useWindowDimensions();

  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [keypadRevealed, setKeypadRevealed] = useState(!biometricsEnabled);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const mountedRef = useRef(true);
  const checkingRef = useRef(false);
  const codeRef = useRef('');
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevBiometricBusyRef = useRef(biometricBusy);
  const mountOpacity = useSharedValue(0);
  const revealProgress = useSharedValue(biometricsEnabled ? 0 : 1);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, []);

  // Smooth fade-in whenever the lock screen appears (cold start, background, or inactivity)
  useEffect(() => {
    mountOpacity.value = withTiming(1, {
      duration: MOUNT_FADE_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [mountOpacity]);

  const remainingLockoutSec = useMemo(() => {
    if (!lockoutUntilMs) return 0;
    const diff = lockoutUntilMs - nowMs;
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }, [lockoutUntilMs, nowMs]);

  const isLockedOut = remainingLockoutSec > 0;

  useEffect(() => {
    if (!lockoutUntilMs || lockoutUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockoutUntilMs) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutUntilMs]);

  useEffect(() => {
    if (!biometricsEnabled) {
      setKeypadRevealed(true);
      return;
    }
    if (prevBiometricBusyRef.current && !biometricBusy) {
      setKeypadRevealed(true);
    }
    prevBiometricBusyRef.current = biometricBusy;
  }, [biometricBusy, biometricsEnabled]);

  // Fallback if auto-biometrics never fires or finishes unexpectedly
  useEffect(() => {
    if (keypadRevealed || !biometricsEnabled || biometricBusy) return;
    const fallbackTimer = setTimeout(() => {
      setKeypadRevealed(true);
    }, 1400);
    return () => clearTimeout(fallbackTimer);
  }, [biometricBusy, biometricsEnabled, keypadRevealed]);

  useEffect(() => {
    revealProgress.value = withTiming(keypadRevealed ? 1 : 0, {
      duration: REVEAL_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [keypadRevealed, revealProgress]);

  const triggerShake = useCallback(() => {
    shakeX.value = withSequence(
      withTiming(-10, { duration: 48 }),
      withTiming(10, { duration: 56 }),
      withTiming(-7, { duration: 52 }),
      withTiming(7, { duration: 52 }),
      withTiming(0, { duration: 48 }),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {},
    );
  }, [shakeX]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (checkingRef.current || clearTimerRef.current || isLockedOut) return;
      if (codeRef.current.length >= SECURITY_CODE_LENGTH) return;
      setError(false);
      const nextCode = sanitizeSecurityCode(`${codeRef.current}${digit}`);
      codeRef.current = nextCode;
      setCode(nextCode);

      if (nextCode.length !== SECURITY_CODE_LENGTH) return;

      checkingRef.current = true;
      setChecking(true);
      void (async () => {
        try {
          const ok = await onUnlock(nextCode);
          if (!ok && mountedRef.current) {
            setError(true);
            triggerShake();
            clearTimerRef.current = setTimeout(() => {
              clearTimerRef.current = null;
              if (!mountedRef.current) return;
              codeRef.current = '';
              setCode('');
            }, 180);
          }
        } finally {
          checkingRef.current = false;
          if (mountedRef.current) {
            setChecking(false);
          }
        }
      })();
    },
    [isLockedOut, onUnlock, triggerShake],
  );

  const handleBackspace = useCallback(() => {
    if (checkingRef.current || clearTimerRef.current) return;
    setError(false);
    const nextCode = codeRef.current.slice(0, -1);
    codeRef.current = nextCode;
    setCode(nextCode);
  }, []);

  const handleBiometric = useCallback(async () => {
    if (!biometricsEnabled || biometricBusy) return;
    setError(false);
    const ok = await onBiometricUnlock(true);
    if (!ok) {
      setKeypadRevealed(true);
    }
  }, [biometricBusy, biometricsEnabled, onBiometricUnlock]);

  const handleRevealKeypad = useCallback(() => {
    if (!keypadRevealed) {
      setKeypadRevealed(true);
    }
  }, [keypadRevealed]);

  const handleForgotPress = useCallback(() => {
    Alert.alert(
      'Сбросить код доступа?',
      'Чтобы сбросить код доступа, необходимо выйти из аккаунта и войти заново с помощью email и пароля.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Выйти из аккаунта',
          style: 'destructive',
          onPress: onForgotCode,
        },
      ],
      { userInterfaceStyle: 'dark' },
    );
  }, [onForgotCode]);

  const greetingText = useMemo(() => buildLockGreeting(user), [user]);
  const heroCenteredOffset = useMemo(
    () => Math.max(96, Math.min(200, Math.round(windowHeight * 0.22))),
    [windowHeight],
  );

  const rootAnimatedStyle = useAnimatedStyle(() => ({
    opacity: mountOpacity.value,
  }));

  const heroAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: interpolate(
          revealProgress.value,
          [0, 1],
          [heroCenteredOffset, 0],
        ),
      },
    ],
  }));

  const dotsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: revealProgress.value,
    transform: [
      { translateY: interpolate(revealProgress.value, [0, 1], [16, 0]) },
    ],
  }));

  const keypadContainerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(revealProgress.value, [0, 1], [32, 0]) },
    ],
  }));

  return (
    <Animated.View style={[styles.overlay, rootAnimatedStyle]}>
      <StatusBar barStyle="light-content" />
      <SecurityBackdrop />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.inner}>
          {/* Upper stage: tap to reveal keypad if biometrics were dismissed */}
          {keypadRevealed ? (
            <View style={styles.topStage}>
              <Animated.View style={heroAnimatedStyle}>
                <SecurityAvatarHeader
                  user={user}
                  avatarUri={avatarUri}
                  title={greetingText}
                />
              </Animated.View>

              <Animated.View style={[styles.dotsSection, dotsAnimatedStyle]}>
                <SecurityPinDots
                  length={code.length}
                  error={error}
                  shakeX={shakeX}
                />
                <View style={styles.statusSlot}>
                  {isLockedOut ? (
                    <Text style={styles.statusText}>
                      {`Слишком много попыток. Повторите через ${remainingLockoutSec} сек.`}
                    </Text>
                  ) : error ? (
                    <Text style={[styles.statusText, styles.errorText]}>
                      Неверный код доступа
                    </Text>
                  ) : null}
                </View>
              </Animated.View>
            </View>
          ) : (
            <Pressable
              onPress={handleRevealKeypad}
              accessibilityLabel="Показать клавиатуру ввода кода"
              style={styles.topStageTapArea}
            >
              <Animated.View style={heroAnimatedStyle}>
                <SecurityAvatarHeader
                  user={user}
                  avatarUri={avatarUri}
                  title={greetingText}
                />
              </Animated.View>
            </Pressable>
          )}

          {/* Circular glass keypad without any competing outer Pressable */}
          {keypadRevealed ? (
            <Animated.View style={[styles.bottomDock, keypadContainerAnimatedStyle]}>
              <SecurityPinKeypad
                onDigit={handleDigit}
                onBackspace={handleBackspace}
                showBackspace={code.length > 0}
                digitsDisabled={
                  isLockedOut ||
                  checking ||
                  code.length >= SECURITY_CODE_LENGTH
                }
                backspaceDisabled={checking}
                glassActive={keypadRevealed}
                showBiometricKey={biometricsEnabled}
                biometricDisabled={biometricBusy}
                onBiometricPress={() => void handleBiometric()}
              />

              <Pressable
                onPress={handleForgotPress}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Забыли пароль?"
                style={({ pressed }) => [
                  styles.forgotButton,
                  pressed && styles.forgotButtonPressed,
                ]}
              >
                <Text style={styles.forgotText}>Забыли пароль?</Text>
              </Pressable>
            </Animated.View>
          ) : null}
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 99,
    backgroundColor: '#0B0E11',
  },
  safeArea: {
    flex: 1,
  },
  inner: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 42,
    paddingBottom: 20,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topStage: {
    width: '100%',
    alignItems: 'center',
  },
  topStageTapArea: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
  },
  dotsSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 32,
  },
  statusSlot: {
    minHeight: 24,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  statusText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
  },
  errorText: {
    color: '#FF6961',
  },
  bottomDock: {
    width: '100%',
    alignItems: 'center',
    gap: 24,
    marginTop: 'auto',
    paddingBottom: 6,
  },
  forgotButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  forgotButtonPressed: {
    opacity: 0.65,
  },
  forgotText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.88)',
    letterSpacing: -0.2,
  },
});
