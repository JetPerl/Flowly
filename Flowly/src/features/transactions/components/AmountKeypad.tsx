import React, { memo, useCallback, useEffect, useMemo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { APP_FONT_FAMILY, useModalPalette } from '@/shared/theme';
import type { CalculatorOperator, KeypadKey } from '../domain/amountCalculator';

export interface AmountKeypadProps {
  visible: boolean;
  onKeyPress: (key: KeypadKey) => void;
}

const OPERATOR_KEYS: ReadonlyArray<{
  key: CalculatorOperator | '=';
  label: string;
  accessibilityLabel: string;
}> = [
  { key: '+', label: '+', accessibilityLabel: 'Плюс' },
  { key: '-', label: '−', accessibilityLabel: 'Минус' },
  { key: '×', label: '×', accessibilityLabel: 'Умножить' },
  { key: '÷', label: '÷', accessibilityLabel: 'Разделить' },
  { key: '=', label: '=', accessibilityLabel: 'Равно' },
];

const NUMBER_ROWS: ReadonlyArray<ReadonlyArray<KeypadKey>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'backspace'],
];

const OPERATOR_ROW_HEIGHT = 44;
const OPERATOR_ROW_MARGIN_BOTTOM = 12;
const DIGIT_ROW_HEIGHT = 52;
const KEYPAD_PADDING_TOP = 8;
const KEYPAD_PADDING_BOTTOM = 6;
export const AMOUNT_KEYPAD_HEIGHT =
  KEYPAD_PADDING_TOP +
  OPERATOR_ROW_HEIGHT +
  OPERATOR_ROW_MARGIN_BOTTOM +
  DIGIT_ROW_HEIGHT * 4 +
  KEYPAD_PADDING_BOTTOM;

const KEY_SPRING_IN = { damping: 20, stiffness: 420, mass: 0.55 };
const KEY_SPRING_OUT = { damping: 18, stiffness: 320, mass: 0.55 };

const OperatorPillKey = memo(function OperatorPillKeyInner({
  keyValue,
  label,
  accessibilityLabel,
  visible,
  liquidGlassEnabled,
  isDark,
  textColor,
  glassTint,
  fallbackBg,
  fallbackBorderColor,
  onKeyPress,
}: {
  keyValue: CalculatorOperator | '=';
  label: string;
  accessibilityLabel: string;
  visible: boolean;
  liquidGlassEnabled: boolean;
  isDark: boolean;
  textColor: string;
  glassTint?: string;
  fallbackBg: string;
  fallbackBorderColor: string;
  onKeyPress: (key: KeypadKey) => void;
}) {
  const press = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 0.94]) }],
  }));

  const handlePressIn = useCallback(() => {
    press.value = withSpring(1, KEY_SPRING_IN);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, KEY_SPRING_OUT);
  }, [press]);

  const handlePress = useCallback(() => {
    onKeyPress(keyValue);
  }, [keyValue, onKeyPress]);

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.operatorPressSlot}
    >
      <Animated.View style={[styles.operatorAnimatedWrap, animatedStyle]}>
        {liquidGlassEnabled ? (
          <GlassView
            key={isDark ? `op-glass-dark-${keyValue}` : `op-glass-light-${keyValue}`}
            glassEffectStyle={visible ? 'regular' : 'none'}
            colorScheme={isDark ? 'dark' : 'light'}
            tintColor={glassTint}
            isInteractive
            style={styles.operatorGlassPill}
          >
            <Text style={[styles.operatorLabel, { color: textColor }]}>
              {label}
            </Text>
          </GlassView>
        ) : (
          <View
            style={[
              styles.operatorFallbackPill,
              {
                backgroundColor: fallbackBg,
                borderColor: fallbackBorderColor,
              },
            ]}
          >
            <Text style={[styles.operatorLabel, { color: textColor }]}>
              {label}
            </Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
});

const DigitKey = memo(function DigitKeyInner({
  keyValue,
  textColor,
  pressHighlightBg,
  onKeyPress,
}: {
  keyValue: KeypadKey;
  textColor: string;
  pressHighlightBg: string;
  onKeyPress: (key: KeypadKey) => void;
}) {
  const press = useSharedValue(0);
  const isBackspace = keyValue === 'backspace';

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 0.88]) }],
  }));

  const haloAnimatedStyle = useAnimatedStyle(() => ({
    opacity: press.value,
    transform: [{ scale: interpolate(press.value, [0, 1], [0.78, 1]) }],
  }));

  const handlePressIn = useCallback(() => {
    press.value = withSpring(1, KEY_SPRING_IN);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, KEY_SPRING_OUT);
  }, [press]);

  const handlePress = useCallback(() => {
    onKeyPress(keyValue);
  }, [keyValue, onKeyPress]);

  const handleLongPress = useCallback(() => {
    if (!isBackspace) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onKeyPress('clear');
  }, [isBackspace, onKeyPress]);

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={isBackspace ? handleLongPress : undefined}
      delayLongPress={360}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={
        isBackspace ? 'Удалить цифру' : keyValue === '.' ? 'Десятичная точка' : keyValue
      }
      style={styles.digitPressSlot}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.digitPressHalo,
          { backgroundColor: pressHighlightBg },
          haloAnimatedStyle,
        ]}
      />
      <Animated.View style={contentAnimatedStyle}>
        {isBackspace ? (
          <Ionicons name="backspace-outline" size={26} color={textColor} />
        ) : (
          <Text style={[styles.digitLabel, { color: textColor }]}>{keyValue}</Text>
        )}
      </Animated.View>
    </Pressable>
  );
});

export function AmountKeypad({ visible, onKeyPress }: AmountKeypadProps) {
  const modalPalette = useModalPalette();
  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

  const openProgress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    openProgress.value = withTiming(visible ? 1 : 0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [openProgress, visible]);

  // Animate height & translateY WITHOUT animating opacity on an ancestor of GlassView,
  // so iOS 26 UIGlassEffect always stays renderable on reopen.
  const clipAnimatedStyle = useAnimatedStyle(() => ({
    height: openProgress.value * AMOUNT_KEYPAD_HEIGHT,
  }));

  const slideAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(openProgress.value, [0, 1], [28, 0]) },
    ],
  }));

  // Pure crystal iOS 26 Liquid Glass: omit opaque tint in light mode so native specular
  // refraction & rim shine through (identical to native iOS 26 navigation bar glass buttons).
  const operatorGlassTint = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : undefined;
  const operatorFallbackBg = modalPalette.isDark ? modalPalette.blockElevated : '#FFFFFF';
  const operatorBorderColor = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(15, 23, 42, 0.08)';
  const pressHighlightBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.10)'
    : 'rgba(15, 23, 42, 0.07)';

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.clipContainer, clipAnimatedStyle]}
    >
      <Animated.View style={[styles.inner, slideAnimatedStyle]}>
        <View style={styles.operatorRow}>
          {OPERATOR_KEYS.map(op => (
            <OperatorPillKey
              key={op.key}
              keyValue={op.key}
              label={op.label}
              accessibilityLabel={op.accessibilityLabel}
              visible={visible}
              liquidGlassEnabled={liquidGlassEnabled}
              isDark={modalPalette.isDark}
              textColor={modalPalette.textPrimary}
              glassTint={operatorGlassTint}
              fallbackBg={operatorFallbackBg}
              fallbackBorderColor={operatorBorderColor}
              onKeyPress={onKeyPress}
            />
          ))}
        </View>

        <View style={styles.digitsGrid}>
          {NUMBER_ROWS.map((row, rowIdx) => (
            <View key={rowIdx} style={styles.digitRow}>
              {row.map(key => (
                <DigitKey
                  key={key}
                  keyValue={key}
                  textColor={modalPalette.textPrimary}
                  pressHighlightBg={pressHighlightBg}
                  onKeyPress={onKeyPress}
                />
              ))}
            </View>
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clipContainer: {
    width: '100%',
    overflow: 'hidden',
  },
  inner: {
    paddingTop: KEYPAD_PADDING_TOP,
    paddingBottom: KEYPAD_PADDING_BOTTOM,
  },
  operatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: OPERATOR_ROW_MARGIN_BOTTOM,
  },
  operatorPressSlot: {
    flex: 1,
    height: OPERATOR_ROW_HEIGHT,
  },
  operatorAnimatedWrap: {
    flex: 1,
  },
  operatorGlassPill: {
    flex: 1,
    borderRadius: OPERATOR_ROW_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  operatorFallbackPill: {
    flex: 1,
    borderRadius: OPERATOR_ROW_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  operatorLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 21,
    lineHeight: 24,
    fontWeight: '600',
  },
  digitsGrid: {
    paddingHorizontal: 12,
  },
  digitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: DIGIT_ROW_HEIGHT,
  },
  digitPressSlot: {
    flex: 1,
    height: DIGIT_ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  digitPressHalo: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  digitLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});

