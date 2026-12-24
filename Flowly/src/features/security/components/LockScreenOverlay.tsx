import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {
  Canvas,
  LinearGradient,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlowlyLogo } from '@/shared/ui';
import {
  buildFlowlyPalette,
  useResolvedColorScheme,
  useThemeColors,
} from '@/shared/theme';
import { SECURITY_CODE_LENGTH, sanitizeSecurityCode } from '../constants';

const LINEAR_POSITIONS = [0, 0.26, 0.54, 0.8, 1];
const RADIAL_POSITIONS = [0, 0.48, 1];

const KEYPAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['back', '0', 'face'],
] as const;

export interface LockScreenOverlayProps {
  onUnlock: (code: string) => Promise<boolean>;
  biometricsEnabled: boolean;
  onBiometricUnlock: (manual?: boolean) => Promise<boolean>;
  biometricBusy: boolean;
}

export function LockScreenOverlay({
  onUnlock,
  biometricsEnabled,
  onBiometricUnlock,
  biometricBusy,
}: LockScreenOverlayProps) {
  const colorScheme = useResolvedColorScheme();
  const themeColors = useThemeColors();
  const { width, height } = useWindowDimensions();
  const palette = useMemo(() => buildFlowlyPalette('emerald', colorScheme), [colorScheme]);

  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    driftA.value = withRepeat(
      withTiming(1, { duration: 7500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    driftB.value = withRepeat(
      withTiming(1, { duration: 10500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
    };
  }, [driftA, driftB]);

  const glow1Center = useDerivedValue(() =>
    vec(width * 0.84 - driftA.value * 36, -height * 0.03 + driftB.value * 26),
  );
  const glow2Center = useDerivedValue(() =>
    vec(width * 0.1 + driftB.value * 34, height * 0.16 - driftA.value * 22),
  );
  const glow3Center = useDerivedValue(() =>
    vec(
      width * 0.5 + (driftA.value - 0.5) * 44,
      height * 0.34 + (driftB.value - 0.5) * 28,
    ),
  );

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 200);
    return () => clearTimeout(timer);
  }, []);

  const handleChange = useCallback((value: string) => {
    setError(false);
    setCode(sanitizeSecurityCode(value));
  }, []);

  const handleDigit = useCallback((digit: string) => {
    setError(false);
    setCode(prev => sanitizeSecurityCode(prev + digit));
  }, []);

  const handleBackspace = useCallback(() => {
    setError(false);
    setCode(prev => prev.slice(0, -1));
  }, []);

  const handleKeyPress = useCallback(
    ({ nativeEvent }: { nativeEvent: { key: string } }) => {
      if (nativeEvent.key === 'Backspace') {
        handleBackspace();
        return;
      }
      if (/^\d$/.test(nativeEvent.key)) {
        handleDigit(nativeEvent.key);
      }
    },
    [handleBackspace, handleDigit],
  );

  const handleSubmit = useCallback(async () => {
    if (code.length !== SECURITY_CODE_LENGTH) return;
    const ok = await onUnlock(code);
    if (!ok) {
      setError(true);
      setCode('');
      inputRef.current?.focus();
    }
  }, [code, onUnlock]);

  useEffect(() => {
    if (code.length === SECURITY_CODE_LENGTH) {
      handleSubmit();
    }
  }, [code, handleSubmit]);

  const handleBiometric = useCallback(async () => {
    await onBiometricUnlock(true);
  }, [onBiometricUnlock]);

  const errorColor = themeColors.danger;
  const keyPressedBg = palette.isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.94)';
  const cellActiveBg = palette.isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.92)';

  return (
    <View style={[styles.overlay, { backgroundColor: palette.baseSurface }]}>
      <StatusBar barStyle={palette.isDark ? 'light-content' : 'dark-content'} />

      <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient
            start={vec(width * 0.12, 0)}
            end={vec(width * 0.88, height)}
            colors={palette.gradientColors}
            positions={LINEAR_POSITIONS}
          />
        </Rect>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow1Center}
            r={width * 1.12}
            colors={palette.glowPrimaryColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow2Center}
            r={width * 0.92}
            colors={palette.glowSecondaryColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow3Center}
            r={width * 0.78}
            colors={palette.glowAccentColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>
      </Canvas>

      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.fill}
        >
          <View style={styles.lockCenter}>
            <View style={styles.headerRow}>
              <View
                style={[
                  styles.appIcon,
                  {
                    backgroundColor: palette.glassSurface,
                    borderColor: palette.glassBorder,
                  },
                ]}
              >
                <FlowlyLogo
                  variant="mark-transparent"
                  tone={palette.isDark ? 'white' : 'black'}
                  size={30}
                />
              </View>
              <View>
                <Text style={[styles.greeting, { color: palette.heroTextMain }]}>
                  Добрый день, Илья!
                </Text>
                <Text style={[styles.greetingName, { color: palette.heroTextSecondary }]}>
                  Flowly
                </Text>
              </View>
            </View>

            <View style={styles.codeSection}>
              <Text style={[styles.prompt, { color: palette.heroTextSecondary }]}>
                Введите пароль
              </Text>
              <Pressable style={styles.codeWrap} onPress={() => inputRef.current?.focus()}>
                <View style={styles.codeRow}>
                  {Array.from({ length: SECURITY_CODE_LENGTH }).map((_, idx) => {
                    const filled = idx < code.length;
                    const active = idx === code.length;
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.codeCell,
                          {
                            backgroundColor: active ? cellActiveBg : palette.glassSurface,
                            borderColor: error
                              ? errorColor
                              : active
                                ? palette.primary
                                : palette.glassBorder,
                          },
                        ]}
                      >
                        <Text style={[styles.codeCellText, { color: palette.heroTextMain }]}>
                          {filled ? '•' : ''}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </Pressable>
            </View>

            <TextInput
              ref={inputRef}
              value={code}
              onChangeText={handleChange}
              keyboardType="number-pad"
              onKeyPress={handleKeyPress}
              autoFocus={false}
              textContentType="oneTimeCode"
              returnKeyType="done"
              maxLength={SECURITY_CODE_LENGTH}
              secureTextEntry
              caretHidden
              showSoftInputOnFocus={false}
              editable={false}
              focusable={false}
              style={styles.hiddenInput}
              onSubmitEditing={handleSubmit}
            />

            <View style={styles.keypad}>
              {KEYPAD.map((row, rowIdx) => (
                <View key={rowIdx} style={styles.keypadRow}>
                  {row.map(key => {
                    if (key === 'back') {
                      return (
                        <Pressable
                          key={key}
                          style={({ pressed }) => [
                            styles.keyBtn,
                            {
                              backgroundColor: pressed ? keyPressedBg : palette.glassSurface,
                              borderColor: palette.glassBorder,
                            },
                          ]}
                          onPress={handleBackspace}
                          disabled={code.length === 0}
                        >
                          <Ionicons
                            name="backspace-outline"
                            size={24}
                            color={palette.heroTextMain}
                            style={code.length === 0 ? styles.iconMuted : styles.iconActive}
                          />
                        </Pressable>
                      );
                    }
                    if (key === 'face') {
                      return (
                        <Pressable
                          key={key}
                          style={({ pressed }) => [
                            styles.keyBtn,
                            {
                              backgroundColor: pressed ? keyPressedBg : palette.glassSurface,
                              borderColor: palette.glassBorder,
                            },
                            biometricBusy && styles.buttonDisabled,
                          ]}
                          onPress={handleBiometric}
                          disabled={!biometricsEnabled || biometricBusy}
                        >
                          <Ionicons
                            name="scan-outline"
                            size={26}
                            color={palette.heroTextMain}
                            style={biometricsEnabled ? styles.iconActive : styles.iconMuted}
                          />
                        </Pressable>
                      );
                    }
                    return (
                      <Pressable
                        key={key}
                        style={({ pressed }) => [
                          styles.keyBtn,
                          {
                            backgroundColor: pressed ? keyPressedBg : palette.glassSurface,
                            borderColor: palette.glassBorder,
                          },
                        ]}
                        onPress={() => handleDigit(key)}
                        disabled={code.length >= SECURITY_CODE_LENGTH}
                      >
                        <Text style={[styles.keyText, { color: palette.heroTextMain }]}>
                          {key}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            {biometricsEnabled ? (
              <Pressable
                style={[styles.biometricBtn, biometricBusy && styles.buttonDisabled]}
                onPress={handleBiometric}
                disabled={biometricBusy}
              >
                <Text style={[styles.biometricText, { color: palette.primary }]}>
                  {biometricBusy ? 'Проверяем...' : 'Войти по Face ID / Touch ID'}
                </Text>
              </Pressable>
            ) : null}

            {error ? (
              <Text style={[styles.errorText, { color: errorColor }]}>
                Неверный код. Попробуйте еще раз.
              </Text>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 99,
  },
  lockCenter: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'flex-start',
    paddingTop: 48,
    gap: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  appIcon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greeting: {
    fontSize: 22,
    fontWeight: '700',
  },
  greetingName: {
    fontSize: 16,
  },
  codeSection: {
    width: '100%',
    gap: 10,
    marginTop: 18,
  },
  prompt: {
    fontSize: 16,
    fontWeight: '600',
  },
  codeWrap: {
    alignItems: 'flex-start',
  },
  codeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  codeCell: {
    width: 54,
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCellText: {
    fontSize: 24,
    fontWeight: '700',
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0.01,
    height: 60,
    width: '100%',
    padding: 0,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  iconMuted: {
    opacity: 0.35,
  },
  iconActive: {
    opacity: 1,
  },
  biometricBtn: {
    marginTop: 10,
    alignItems: 'center',
    paddingVertical: 10,
  },
  biometricText: {
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 14,
  },
  keypad: {
    width: '100%',
    marginTop: 40,
    gap: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  keyBtn: {
    flex: 1,
    height: 68,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 26,
    fontWeight: '700',
  },
});
