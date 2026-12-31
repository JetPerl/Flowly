import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Canvas,
  LinearGradient,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  APP_FONT_FAMILY,
  MOTION_EASING,
  buildFlowlyPalette,
} from '@/shared/theme';
import { FlowlyLogo } from '@/shared/ui';
import { SECURITY_CODE_LENGTH } from '../constants';
import { buildUserInitials, type LockScreenUser } from '../lockScreenHelpers';

const LINEAR_POSITIONS = [0, 0.26, 0.54, 0.8, 1];
const RADIAL_POSITIONS = [0, 0.48, 1];
const DEFAULT_MAIN_BACKDROP_COLOR = '#22252A';

export const SECURITY_KEY_SIZE = 78;
const KEY_SPRING_IN = { damping: 18, stiffness: 420, mass: 0.5 };
const KEY_SPRING_OUT = { damping: 16, stiffness: 300, mass: 0.5 };

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['left', '0', 'backspace'],
] as const;

/**
 * Exact same multi-layer Skia obsidian gradient + drifting radial glows
 * rendered by `HeroParallaxHeader` on `MainScreen`.
 */
export const SecurityBackdrop: React.FC = () => {
  const { width, height } = useWindowDimensions();
  const reducedMotion = Boolean(useReducedMotion());
  const palette = useMemo(
    () => buildFlowlyPalette(DEFAULT_MAIN_BACKDROP_COLOR, 'dark'),
    [],
  );

  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
      driftA.value = 0;
      driftB.value = 0;
      return;
    }

    driftA.value = withRepeat(
      withTiming(1, { duration: 7500, easing: MOTION_EASING.ambient }),
      -1,
      true,
    );
    driftB.value = withRepeat(
      withTiming(1, { duration: 10500, easing: MOTION_EASING.ambient }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
    };
  }, [driftA, driftB, reducedMotion]);

  const glow1Center = useDerivedValue(() =>
    vec(width * 0.84 - driftA.value * 36, -height * 0.03 + driftB.value * 26),
  );
  const glow2Center = useDerivedValue(() =>
    vec(width * 0.1 + driftB.value * 34, height * 0.12 - driftA.value * 22),
  );
  const glow3Center = useDerivedValue(() =>
    vec(
      width * 0.48 + (driftA.value - 0.5) * 44,
      height * 0.24 + (driftB.value - 0.5) * 28,
    ),
  );

  return (
    <View pointerEvents="none" style={styles.backdropContainer}>
      <Canvas style={{ width, height }}>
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
    </View>
  );
};

export interface SecurityAvatarHeaderProps {
  user?: LockScreenUser;
  avatarUri?: string | null;
  title: string;
  subtitle?: string;
}

export const SecurityAvatarHeader: React.FC<SecurityAvatarHeaderProps> = ({
  user,
  avatarUri,
  title,
  subtitle,
}) => {
  const initials = useMemo(() => buildUserInitials(user), [user]);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [avatarUri]);

  return (
    <View style={styles.heroBlock}>
      <View style={styles.avatarCircle}>
        {avatarUri && !imageError ? (
          <Image
            source={{ uri: avatarUri }}
            onError={() => setImageError(true)}
            style={styles.avatarImage}
          />
        ) : initials ? (
          <Text style={styles.avatarInitials}>{initials}</Text>
        ) : (
          <FlowlyLogo variant="mark-transparent" tone="white" size={30} />
        )}
      </View>
      <Text style={styles.greeting} numberOfLines={2}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
};

export interface SecurityPinDotsProps {
  length: number;
  error?: boolean;
  shakeX?: SharedValue<number>;
}

export const SecurityPinDots: React.FC<SecurityPinDotsProps> = ({
  length,
  error = false,
  shakeX,
}) => {
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX ? shakeX.value : 0 }],
  }));

  return (
    <Animated.View style={[styles.dotsRow, shakeStyle]}>
      {Array.from({ length: SECURITY_CODE_LENGTH }).map((_, idx) => {
        const filled = idx < length;
        return (
          <View
            key={idx}
            style={[
              styles.dot,
              filled && styles.dotFilled,
              error && styles.dotError,
            ]}
          />
        );
      })}
    </Animated.View>
  );
};

interface CircularKeyButtonProps {
  keyId: string;
  accessibilityLabel: string;
  disabled?: boolean;
  liquidGlassEnabled: boolean;
  glassActive: boolean;
  onPress: () => void;
  children: React.ReactNode;
}

const CircularKeyButton = memo(function CircularKeyButtonInner({
  keyId,
  accessibilityLabel,
  disabled = false,
  liquidGlassEnabled,
  glassActive,
  onPress,
  children,
}: CircularKeyButtonProps) {
  const press = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 0.92]) }],
  }));

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    press.value = withSpring(1, KEY_SPRING_IN);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [disabled, press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, KEY_SPRING_OUT);
  }, [press]);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.keySlot}
    >
      <Animated.View
        style={[
          styles.keyAnimatedWrap,
          disabled && styles.keyDisabled,
          animatedStyle,
        ]}
      >
        {liquidGlassEnabled ? (
          <View pointerEvents="none" style={styles.keyCircle}>
            <GlassView
              key={`security-key-${keyId}`}
              pointerEvents="none"
              glassEffectStyle={glassActive ? 'regular' : 'none'}
              colorScheme="dark"
              tintColor="rgba(255, 255, 255, 0.14)"
              style={styles.keyGlassFill}
            />
            {children}
          </View>
        ) : (
          <View
            pointerEvents="none"
            style={[styles.keyCircle, styles.keyCircleFallback]}
          >
            {children}
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
});

export interface SecurityPinKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  showBackspace: boolean;
  digitsDisabled?: boolean;
  backspaceDisabled?: boolean;
  glassActive?: boolean;
  showBiometricKey?: boolean;
  biometricDisabled?: boolean;
  onBiometricPress?: () => void;
}

export const SecurityPinKeypad: React.FC<SecurityPinKeypadProps> = ({
  onDigit,
  onBackspace,
  showBackspace,
  digitsDisabled = false,
  backspaceDisabled = false,
  glassActive = true,
  showBiometricKey = false,
  biometricDisabled = false,
  onBiometricPress,
}) => {
  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

  return (
    <View style={styles.keypad}>
      {KEYPAD_ROWS.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.keypadRow}>
          {row.map(item => {
            if (item === 'left') {
              if (!showBiometricKey || !onBiometricPress) {
                return <View key={item} style={styles.keySlot} />;
              }
              return (
                <CircularKeyButton
                  key={item}
                  keyId={item}
                  accessibilityLabel="Войти по биометрии"
                  disabled={biometricDisabled}
                  liquidGlassEnabled={liquidGlassEnabled}
                  glassActive={glassActive}
                  onPress={onBiometricPress}
                >
                  <Ionicons name="scan-outline" size={28} color="#FFFFFF" />
                </CircularKeyButton>
              );
            }

            if (item === 'backspace') {
              if (!showBackspace) {
                return <View key={item} style={styles.keySlot} />;
              }
              return (
                <CircularKeyButton
                  key={item}
                  keyId={item}
                  accessibilityLabel="Удалить цифру"
                  disabled={backspaceDisabled}
                  liquidGlassEnabled={liquidGlassEnabled}
                  glassActive={glassActive}
                  onPress={onBackspace}
                >
                  <Ionicons name="backspace-outline" size={26} color="#FFFFFF" />
                </CircularKeyButton>
              );
            }

            return (
              <CircularKeyButton
                key={item}
                keyId={item}
                accessibilityLabel={item}
                disabled={digitsDisabled}
                liquidGlassEnabled={liquidGlassEnabled}
                glassActive={glassActive}
                onPress={() => onDigit(item)}
              >
                <Text style={styles.digitLabel}>{item}</Text>
              </CircularKeyButton>
            );
          })}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  backdropContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0B0E11',
  },
  heroBlock: {
    alignItems: 'center',
    gap: 14,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  greeting: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.35,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
    color: 'rgba(255, 255, 255, 0.72)',
    textAlign: 'center',
    marginTop: -6,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  dotFilled: {
    backgroundColor: '#FFFFFF',
  },
  dotError: {
    backgroundColor: '#FF453A',
  },
  keypad: {
    width: '100%',
    maxWidth: 300,
    gap: 16,
  },
  keypadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
  },
  keySlot: {
    width: SECURITY_KEY_SIZE,
    height: SECURITY_KEY_SIZE,
  },
  keyAnimatedWrap: {
    width: SECURITY_KEY_SIZE,
    height: SECURITY_KEY_SIZE,
  },
  keyDisabled: {
    opacity: 0.45,
  },
  keyCircle: {
    width: SECURITY_KEY_SIZE,
    height: SECURITY_KEY_SIZE,
    borderRadius: SECURITY_KEY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyGlassFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: SECURITY_KEY_SIZE / 2,
  },
  keyCircleFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  digitLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 30,
    lineHeight: 35,
    fontWeight: '400',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
});

