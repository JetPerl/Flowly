import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type EntryAnimationsValues,
  type ExitAnimationsValues,
} from 'react-native-reanimated';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import CategoryIcon from '@/components/CategoryIcon';
import type { DraftAccount } from '@/context/_TransactionDraftContext';
import {
  APP_FONT_FAMILY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  buildRevolutDisplayModel,
  computeDisplayScale,
  type RevolutDisplayToken,
} from '../domain/amountCalculator';

export interface AmountSectionProps {
  type: 'expense' | 'income';
  account?: DraftAccount;
  expression: string;
  currencySymbol: string;
  shakeTrigger: number;
  isKeypadOpen: boolean;
  onPressAmount: () => void;
  onOpenAccountPicker: () => void;
}

const CHAR_ENTER_SPRING = { damping: 18, stiffness: 360, mass: 0.55 };
const PILL_PRESS_IN_SPRING = { damping: 16, stiffness: 360, mass: 0.55 };
const PILL_PRESS_OUT_SPRING = { damping: 15, stiffness: 280, mass: 0.6 };
const CHAR_LAYOUT_TRANSITION = LinearTransition.springify()
  .damping(22)
  .stiffness(320)
  .mass(0.65);

const revolutCharEntering = (_values: EntryAnimationsValues) => {
  'worklet';
  return {
    initialValues: {
      opacity: 0,
      transform: [{ translateY: 16 }, { scale: 0.72 }],
    },
    animations: {
      opacity: withTiming(1, { duration: 130, easing: Easing.out(Easing.cubic) }),
      transform: [
        { translateY: withSpring(0, CHAR_ENTER_SPRING) },
        { scale: withSpring(1, CHAR_ENTER_SPRING) },
      ],
    },
  };
};

const revolutCharExiting = (_values: ExitAnimationsValues) => {
  'worklet';
  return {
    initialValues: {
      opacity: 1,
      transform: [{ translateY: 0 }, { scale: 1 }],
    },
    animations: {
      opacity: withTiming(0, { duration: 100, easing: Easing.in(Easing.cubic) }),
      transform: [
        { translateY: withTiming(12, { duration: 100, easing: Easing.in(Easing.cubic) }) },
        { scale: withTiming(0.76, { duration: 100, easing: Easing.in(Easing.cubic) }) },
      ],
    },
  };
};

const AnimatedChar = memo(function AnimatedCharInner({
  char,
  color,
  animateEnter,
}: {
  char: string;
  color: string;
  animateEnter: boolean;
}) {
  return (
    <Animated.View
      entering={animateEnter ? revolutCharEntering : undefined}
      exiting={revolutCharExiting}
      layout={CHAR_LAYOUT_TRANSITION}
    >
      <Text style={[styles.heroChar, { color }]}>{char}</Text>
    </Animated.View>
  );
});

export interface AnimatedAmountDisplayProps {
  expression: string;
  currencySymbol: string;
  primaryColor: string;
  shakeTrigger: number;
  isNegative?: boolean;
  onPress?: () => void;
  accessibilityExpanded?: boolean;
}

export function AnimatedAmountDisplay({
  expression,
  currencySymbol,
  primaryColor,
  shakeTrigger,
  isNegative = false,
  onPress,
  accessibilityExpanded,
}: AnimatedAmountDisplayProps) {
  const modalPalette = useModalPalette();
  const { width: windowWidth } = useWindowDimensions();

  const hasMountedRef = useRef(false);
  useEffect(() => {
    hasMountedRef.current = true;
  }, []);

  const displayModel = useMemo(() => {
    const base = buildRevolutDisplayModel(expression, currencySymbol);
    if (isNegative && !base.isEmpty) {
      return {
        ...base,
        tokens: [
          { key: 'sign-minus', char: '−', tone: 'primary' as const },
          ...base.tokens,
        ],
        totalCharCount: base.totalCharCount + 1,
      };
    }
    return base;
  }, [currencySymbol, expression, isNegative]);

  const availableWidth = Math.max(220, windowWidth - 44);
  const measuredWidthRef = useRef(0);
  const displayScale = useSharedValue(1);
  const shakeX = useSharedValue(0);

  const updateTargetScale = (naturalWidth: number, charCount: number) => {
    const charBasedScale = computeDisplayScale(charCount);
    const widthBasedScale =
      naturalWidth > 0 ? Math.min(1, availableWidth / naturalWidth) : 1;
    const nextScale = Math.max(0.22, Math.min(charBasedScale, widthBasedScale));
    displayScale.value = withSpring(nextScale, {
      damping: 22,
      stiffness: 260,
      mass: 0.7,
    });
  };

  useEffect(() => {
    updateTargetScale(measuredWidthRef.current, displayModel.totalCharCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableWidth, displayModel.totalCharCount]);

  useEffect(() => {
    if (shakeTrigger === 0) return;
    shakeX.value = withSequence(
      withTiming(-6, { duration: 42 }),
      withTiming(6, { duration: 42 }),
      withTiming(-4, { duration: 38 }),
      withTiming(4, { duration: 38 }),
      withSpring(0, { damping: 18, stiffness: 360 }),
    );
  }, [shakeTrigger, shakeX]);

  const handleRowLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (Math.abs(width - measuredWidthRef.current) > 1) {
      measuredWidthRef.current = width;
      updateTargetScale(width, displayModel.totalCharCount);
    }
  };

  const heroRowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeX.value },
      { scale: displayScale.value },
    ],
  }));

  const placeholderColor = modalPalette.isDark
    ? 'rgba(248, 250, 252, 0.34)'
    : 'rgba(33, 33, 33, 0.30)';

  const resolveTokenColor = (tone: RevolutDisplayToken['tone']): string => {
    if (tone === 'placeholder') return placeholderColor;
    if (tone === 'secondary') return modalPalette.textSecondary;
    return primaryColor;
  };

  const content = (
    <View style={styles.heroClip}>
      <View style={styles.heroMeasureStage}>
        <Animated.View
          onLayout={handleRowLayout}
          style={[styles.heroCharsRow, heroRowAnimatedStyle]}
        >
          {displayModel.tokens.map(token => (
            <AnimatedChar
              key={token.key}
              char={token.char}
              color={resolveTokenColor(token.tone)}
              animateEnter={hasMountedRef.current}
            />
          ))}
        </Animated.View>
      </View>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Ввести сумму"
        accessibilityState={
          accessibilityExpanded !== undefined
            ? { expanded: accessibilityExpanded }
            : undefined
        }
        style={styles.heroTapArea}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={styles.heroTapArea}>{content}</View>;
}

export function AmountSection({
  type,
  account,
  expression,
  currencySymbol,
  shakeTrigger,
  isKeypadOpen,
  onPressAmount,
  onOpenAccountPicker,
}: AmountSectionProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const pillPress = useSharedValue(0);

  const handlePillPressIn = useCallback(() => {
    pillPress.value = withSpring(1, PILL_PRESS_IN_SPRING);
  }, [pillPress]);

  const handlePillPressOut = useCallback(() => {
    pillPress.value = withSpring(0, PILL_PRESS_OUT_SPRING);
  }, [pillPress]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pillPress.value, [0, 1], [1, 1.07]) }],
  }));

  const pillHighlightStyle = useAnimatedStyle(() => ({
    opacity: pillPress.value,
  }));

  const primaryDigitColor =
    type === 'income' ? colors.income : modalPalette.textPrimary;
  const pillBg = modalPalette.isDark ? modalPalette.blockElevated : '#E6E6E6';
  const pillIconCircleBg = modalPalette.isDark ? '#3A3A3C' : '#D7D7D7';
  const pillPressGlowBg = modalPalette.isDark
    ? 'rgba(0, 0, 0, 0.22)'
    : 'rgba(0, 0, 0, 0.10)';

  const accountPillLabel = account
    ? account.currency
      ? `${account.name} · ${account.currency.toUpperCase()}`
      : account.name
    : 'Выберите счёт';

  return (
    <View style={styles.wrapper}>
      <AnimatedAmountDisplay
        expression={expression}
        currencySymbol={currencySymbol}
        primaryColor={primaryDigitColor}
        shakeTrigger={shakeTrigger}
        onPress={onPressAmount}
        accessibilityExpanded={isKeypadOpen}
      />

      <Pressable
        onPress={onOpenAccountPicker}
        onPressIn={handlePillPressIn}
        onPressOut={handlePillPressOut}
        accessibilityRole="button"
        accessibilityLabel={`Счёт: ${accountPillLabel}`}
        style={styles.accountPillTouch}
      >
        <Animated.View
          style={[
            styles.accountPill,
            { backgroundColor: pillBg },
            pillAnimatedStyle,
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.accountPillGlow,
              { backgroundColor: pillPressGlowBg },
              pillHighlightStyle,
            ]}
          />
          <View
            style={[
              styles.accountIconCircle,
              { backgroundColor: pillIconCircleBg },
            ]}
          >
            <CategoryIcon
              name={account?.icon || 'wallet'}
              color={account?.color || colors.iconPrimary}
              backgroundColor="transparent"
              size={20}
            />
          </View>
          <Text
            style={[styles.accountPillText, { color: modalPalette.textPrimary }]}
            numberOfLines={1}
          >
            {accountPillLabel}
          </Text>
          <FontAwesome6
            name="chevron-down"
            size={10}
            color={modalPalette.textPrimary}
            style={styles.accountChevron}
          />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  heroTapArea: {
    width: '100%',
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroClip: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroMeasureStage: {
    width: 2400,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCharsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    flexWrap: 'nowrap',
  },
  heroChar: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 48,
    lineHeight: 58,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  accountPillTouch: {
    marginTop: 14,
    maxWidth: '88%',
  },
  accountPill: {
    height: 34,
    borderRadius: 17,
    paddingLeft: 6,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    overflow: 'hidden',
  },
  accountPillGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 17,
  },
  accountIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountPillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  accountChevron: {
    marginLeft: -2,
    marginTop: 1,
  },
});
