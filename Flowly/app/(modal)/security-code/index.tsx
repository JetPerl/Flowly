import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useAuth } from '@/auth/AuthContext';
import { useAvatar } from '@/avatar/AvatarContext';
import {
  SECURITY_CODE_LENGTH,
  sanitizeSecurityCode,
} from '@/features/security/constants';
import {
  SecurityAvatarHeader,
  SecurityBackdrop,
  SecurityPinDots,
  SecurityPinKeypad,
} from '@/features/security/components/SecurityPinShared';
import { useSecurityCode } from '@/security/SecurityCodeProvider';
import { APP_FONT_FAMILY } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

type SetupStep = 'create' | 'confirm';

export default function SecurityCodeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ enableBiometrics?: string }>();
  const { user } = useAuth();
  const { avatarUri } = useAvatar();
  const { enable, setBiometricsEnabled } = useSecurityCode();

  const shouldEnableBiometrics = params.enableBiometrics === '1';

  const [step, setStep] = useState<SetupStep>('create');
  const [code, setCode] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const mountedRef = useRef(true);
  const stepRef = useRef<SetupStep>('create');
  const firstCodeRef = useRef('');
  const codeRef = useRef('');
  const savingRef = useRef(false);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, []);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: '#FFFFFF',
        onClose: () => router.back(),
      }),
    [router],
  );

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
      if (
        savingRef.current ||
        advanceTimerRef.current ||
        clearTimerRef.current
      ) {
        return;
      }
      if (codeRef.current.length >= SECURITY_CODE_LENGTH) return;
      setErrorText(null);
      const nextCode = sanitizeSecurityCode(`${codeRef.current}${digit}`);
      codeRef.current = nextCode;
      setCode(nextCode);

      if (nextCode.length !== SECURITY_CODE_LENGTH) return;

      if (stepRef.current === 'create') {
        advanceTimerRef.current = setTimeout(() => {
          advanceTimerRef.current = null;
          if (!mountedRef.current) return;
          firstCodeRef.current = nextCode;
          codeRef.current = '';
          stepRef.current = 'confirm';
          setCode('');
          setStep('confirm');
        }, 140);
        return;
      }

      if (nextCode !== firstCodeRef.current) {
        setErrorText('Коды не совпадают. Попробуйте ещё раз.');
        triggerShake();
        clearTimerRef.current = setTimeout(() => {
          clearTimerRef.current = null;
          if (!mountedRef.current) return;
          codeRef.current = '';
          setCode('');
        }, 180);
        return;
      }

      savingRef.current = true;
      setSaving(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      void (async () => {
        try {
          await enable(nextCode);
          if (shouldEnableBiometrics) {
            await setBiometricsEnabled(true);
          }
          if (mountedRef.current) {
            router.back();
          }
        } finally {
          savingRef.current = false;
          if (mountedRef.current) {
            setSaving(false);
          }
        }
      })();
    },
    [
      enable,
      router,
      setBiometricsEnabled,
      shouldEnableBiometrics,
      triggerShake,
    ],
  );

  const handleBackspace = useCallback(() => {
    if (savingRef.current || advanceTimerRef.current || clearTimerRef.current) {
      return;
    }
    setErrorText(null);
    const nextCode = codeRef.current.slice(0, -1);
    codeRef.current = nextCode;
    setCode(nextCode);
  }, []);

  const handleResetToCreate = useCallback(() => {
    if (savingRef.current) return;
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    stepRef.current = 'create';
    firstCodeRef.current = '';
    codeRef.current = '';
    setStep('create');
    setCode('');
    setErrorText(null);
  }, []);

  const title =
    step === 'create' ? 'Придумайте код доступа' : 'Повторите код доступа';
  const subtitle =
    step === 'create'
      ? 'Введите 4-значный код для защиты приложения'
      : 'Введите код ещё раз для подтверждения';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          title: '',
          headerTintColor: '#FFFFFF',
          ...headerButtons,
        }}
      />
      <SecurityBackdrop />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.inner}>
          <Animated.View style={styles.topStage}>
            <SecurityAvatarHeader
              user={user}
              avatarUri={avatarUri}
              title={title}
              subtitle={subtitle}
            />

            <View style={styles.dotsSection}>
              <SecurityPinDots
                length={code.length}
                error={Boolean(errorText)}
                shakeX={shakeX}
              />
              <View style={styles.statusSlot}>
                {errorText ? (
                  <Text style={styles.errorText}>{errorText}</Text>
                ) : null}
              </View>
            </View>
          </Animated.View>

          <View style={styles.bottomDock}>
            <SecurityPinKeypad
              onDigit={handleDigit}
              onBackspace={handleBackspace}
              showBackspace={code.length > 0}
              digitsDisabled={saving || code.length >= SECURITY_CODE_LENGTH}
              backspaceDisabled={saving}
              glassActive
            />

            <View style={styles.footerSlot}>
              {step === 'confirm' ? (
                <Pressable
                  onPress={handleResetToCreate}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Изменить код"
                  style={({ pressed }) => [
                    styles.footerButton,
                    pressed && styles.footerButtonPressed,
                  ]}
                >
                  <Text style={styles.footerButtonText}>Изменить код</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B0E11',
  },
  safeArea: {
    flex: 1,
  },
  inner: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 84,
    paddingBottom: 20,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topStage: {
    width: '100%',
    alignItems: 'center',
  },
  dotsSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
  },
  statusSlot: {
    minHeight: 24,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  errorText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: '#FF6961',
    textAlign: 'center',
  },
  bottomDock: {
    width: '100%',
    alignItems: 'center',
    gap: 18,
    marginTop: 'auto',
    paddingBottom: 6,
  },
  footerSlot: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  footerButtonPressed: {
    opacity: 0.65,
  },
  footerButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.88)',
    letterSpacing: -0.2,
  },
});
