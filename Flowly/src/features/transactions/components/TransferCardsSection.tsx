import React, { memo, useEffect, useMemo, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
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
import * as Haptics from 'expo-haptics';
import CategoryIcon from '@/components/CategoryIcon';
import type { DraftAccount } from '@/context/_TransactionDraftContext';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  buildRevolutDisplayModel,
  type RevolutDisplayToken,
} from '../domain/amountCalculator';
import { formatAccountBalance } from '../domain/transactionFormHelpers';

export interface TransferCardsSectionProps {
  sourceAccount?: DraftAccount;
  targetAccount?: DraftAccount;
  sourceBalance: number | null;
  targetBalance: number | null;
  sourceExpression: string;
  targetExpression: string;
  sourceCurrencySymbol: string;
  targetCurrencySymbol: string;
  activeField: 'source' | 'target';
  isKeypadOpen: boolean;
  sourceShakeTrigger: number;
  targetShakeTrigger: number;
  onPressSourceAmount: () => void;
  onPressTargetAmount: () => void;
  onOpenSourceAccountPicker: () => void;
  onOpenTargetAccountPicker: () => void;
  onSwapAccounts: () => void;
}

const CHAR_ENTER_SPRING = { damping: 18, stiffness: 360, mass: 0.55 };
const CHAR_LAYOUT_TRANSITION = LinearTransition.springify()
  .damping(22)
  .stiffness(320)
  .mass(0.65);

const transferCharEntering = (_values: EntryAnimationsValues) => {
  'worklet';
  return {
    initialValues: {
      opacity: 0,
      transform: [{ translateY: 12 }, { scale: 0.74 }],
    },
    animations: {
      opacity: withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) }),
      transform: [
        { translateY: withSpring(0, CHAR_ENTER_SPRING) },
        { scale: withSpring(1, CHAR_ENTER_SPRING) },
      ],
    },
  };
};

const transferCharExiting = (_values: ExitAnimationsValues) => {
  'worklet';
  return {
    initialValues: {
      opacity: 1,
      transform: [{ translateY: 0 }, { scale: 1 }],
    },
    animations: {
      opacity: withTiming(0, { duration: 95, easing: Easing.in(Easing.cubic) }),
      transform: [
        { translateY: withTiming(10, { duration: 95, easing: Easing.in(Easing.cubic) }) },
        { scale: withTiming(0.78, { duration: 95, easing: Easing.in(Easing.cubic) }) },
      ],
    },
  };
};

const AnimatedTransferChar = memo(function AnimatedTransferCharInner({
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
      entering={animateEnter ? transferCharEntering : undefined}
      exiting={transferCharExiting}
      layout={CHAR_LAYOUT_TRANSITION}
    >
      <Text style={[styles.amountChar, { color }]}>{char}</Text>
    </Animated.View>
  );
});

const AnimatedTransferAmount = memo(function AnimatedTransferAmountInner({
  prefix,
  expression,
  currencySymbol,
  primaryColor,
  secondaryColor,
  placeholderColor,
  shakeTrigger,
  isActive,
  accessibilityLabel,
  onPress,
}: {
  prefix: '-' | '+';
  expression: string;
  currencySymbol: string;
  primaryColor: string;
  secondaryColor: string;
  placeholderColor: string;
  shakeTrigger: number;
  isActive: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const hasMountedRef = useRef(false);
  useEffect(() => {
    hasMountedRef.current = true;
  }, []);

  const displayModel = useMemo(
    () => buildRevolutDisplayModel(expression, currencySymbol),
    [currencySymbol, expression],
  );

  const tokensWithSign = useMemo<RevolutDisplayToken[]>(() => {
    const signTone: RevolutDisplayToken['tone'] = displayModel.isEmpty
      ? 'placeholder'
      : displayModel.isExpressionMode
        ? 'secondary'
        : 'primary';
    return [
      { key: `sign-${prefix}`, char: prefix, tone: signTone },
      ...displayModel.tokens,
    ];
  }, [displayModel.isEmpty, displayModel.isExpressionMode, displayModel.tokens, prefix]);

  const slotWidthRef = useRef(156);
  const naturalWidthRef = useRef(0);
  const displayScale = useSharedValue(1);
  const shakeX = useSharedValue(0);

  const recomputeScale = (slotW: number, naturalW: number) => {
    if (slotW <= 0 || naturalW <= 0) {
      displayScale.value = withSpring(1, { damping: 22, stiffness: 260, mass: 0.7 });
      return;
    }
    const nextScale = Math.max(0.32, Math.min(1, slotW / naturalW));
    displayScale.value = withSpring(nextScale, {
      damping: 22,
      stiffness: 260,
      mass: 0.7,
    });
  };

  useEffect(() => {
    recomputeScale(slotWidthRef.current, naturalWidthRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokensWithSign.length]);

  useEffect(() => {
    if (shakeTrigger === 0) return;
    shakeX.value = withSequence(
      withTiming(-5, { duration: 40 }),
      withTiming(5, { duration: 40 }),
      withTiming(-3, { duration: 36 }),
      withTiming(3, { duration: 36 }),
      withSpring(0, { damping: 18, stiffness: 360 }),
    );
  }, [shakeTrigger, shakeX]);

  const handleSlotLayout = (event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - slotWidthRef.current) > 1) {
      slotWidthRef.current = w;
      recomputeScale(w, naturalWidthRef.current);
    }
  };

  const handleNaturalLayout = (event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (Math.abs(w - naturalWidthRef.current) > 1) {
      naturalWidthRef.current = w;
      recomputeScale(slotWidthRef.current, w);
    }
  };

  const rowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeX.value },
      { scale: displayScale.value },
    ],
  }));

  const resolveColor = (tone: RevolutDisplayToken['tone']): string => {
    if (tone === 'placeholder') {
      return isActive ? primaryColor : placeholderColor;
    }
    if (tone === 'secondary') {
      return secondaryColor;
    }
    return primaryColor;
  };

  return (
    <Pressable
      onPress={onPress}
      onLayout={handleSlotLayout}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: isActive }}
      style={styles.amountSlot}
    >
      <View style={styles.amountMeasureStage}>
        <Animated.View
          onLayout={handleNaturalLayout}
          style={[styles.amountCharsRow, rowAnimatedStyle]}
        >
          {tokensWithSign.map(token => (
            <AnimatedTransferChar
              key={token.key}
              char={token.char}
              color={resolveColor(token.tone)}
              animateEnter={hasMountedRef.current}
            />
          ))}
        </Animated.View>
      </View>
    </Pressable>
  );
});

export function TransferCardsSection({
  sourceAccount,
  targetAccount,
  sourceBalance,
  targetBalance,
  sourceExpression,
  targetExpression,
  sourceCurrencySymbol,
  targetCurrencySymbol,
  activeField,
  isKeypadOpen,
  sourceShakeTrigger,
  targetShakeTrigger,
  onPressSourceAmount,
  onPressTargetAmount,
  onOpenSourceAccountPicker,
  onOpenTargetAccountPicker,
  onSwapAccounts,
}: TransferCardsSectionProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const swapRotation = useSharedValue(0);
  const targetRotationRef = useRef(0);

  const swapArrowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${swapRotation.value}deg` }],
  }));

  const cardBg = modalPalette.isDark ? modalPalette.block : modalPalette.blockElevated;
  const cardBorderColor = modalPalette.isDark ? modalPalette.blockBorder : 'transparent';
  const activeBorderColor = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.20)'
    : 'rgba(15, 23, 42, 0.14)';
  const secondaryTextColor = modalPalette.textSecondary;
  const swapCircleBg = modalPalette.isDark ? modalPalette.textPrimary : '#181B20';
  const swapArrowColor = modalPalette.isDark ? '#0B0E11' : '#FFFFFF';

  const handleSwapPress = () => {
    Haptics.selectionAsync().catch(() => {});
    targetRotationRef.current += 180;
    swapRotation.value = withTiming(targetRotationRef.current, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    onSwapAccounts();
  };

  const isSourceActive = isKeypadOpen && activeField === 'source';
  const isTargetActive = isKeypadOpen && activeField === 'target';

  return (
    <View style={styles.wrapper}>
      <View style={styles.cardsStack}>
        {/* Source (From) Card */}
        <View
          style={[
            styles.transferCard,
            styles.sourceCard,
            {
              backgroundColor: cardBg,
              borderColor: isSourceActive ? activeBorderColor : cardBorderColor,
            },
          ]}
        >
          <View style={styles.cardRow}>
            <TouchableOpacity
              style={styles.accountColumn}
              activeOpacity={0.7}
              onPress={onOpenSourceAccountPicker}
            >
              <View style={styles.accountHeaderRow}>
                <CategoryIcon
                  name={sourceAccount?.icon || 'wallet'}
                  color={sourceAccount?.color || colors.iconPrimary}
                  backgroundColor="transparent"
                  size={28}
                />
                <Text
                  style={[styles.accountName, { color: modalPalette.textPrimary }]}
                  numberOfLines={1}
                >
                  {sourceAccount?.name || 'Выберите счёт'}
                </Text>
                <FontAwesome6
                  name="chevron-down"
                  size={11}
                  color={modalPalette.textPrimary}
                  style={styles.accountChevron}
                />
              </View>
              <Text
                style={[styles.balanceText, { color: secondaryTextColor }]}
                numberOfLines={1}
              >
                {sourceAccount
                  ? `Баланс: ${formatAccountBalance(sourceBalance, sourceAccount.currency)}`
                  : 'Счёт не выбран'}
              </Text>
            </TouchableOpacity>

            <AnimatedTransferAmount
              prefix="-"
              expression={sourceExpression}
              currencySymbol={sourceCurrencySymbol}
              primaryColor={modalPalette.textPrimary}
              secondaryColor={secondaryTextColor}
              placeholderColor={secondaryTextColor}
              shakeTrigger={sourceShakeTrigger}
              isActive={isSourceActive}
              accessibilityLabel="Сумма списания"
              onPress={onPressSourceAmount}
            />
          </View>
        </View>

        {/* Target (To) Card */}
        <View
          style={[
            styles.transferCard,
            styles.targetCard,
            {
              backgroundColor: cardBg,
              borderColor: isTargetActive ? activeBorderColor : cardBorderColor,
            },
          ]}
        >
          <View style={styles.cardRow}>
            <TouchableOpacity
              style={styles.accountColumn}
              activeOpacity={0.7}
              onPress={onOpenTargetAccountPicker}
            >
              <View style={styles.accountHeaderRow}>
                <CategoryIcon
                  name={targetAccount?.icon || 'wallet'}
                  color={targetAccount?.color || colors.iconPrimary}
                  backgroundColor="transparent"
                  size={28}
                />
                <Text
                  style={[styles.accountName, { color: modalPalette.textPrimary }]}
                  numberOfLines={1}
                >
                  {targetAccount?.name || 'Выберите счёт'}
                </Text>
                <FontAwesome6
                  name="chevron-down"
                  size={11}
                  color={modalPalette.textPrimary}
                  style={styles.accountChevron}
                />
              </View>
              <Text
                style={[styles.balanceText, { color: secondaryTextColor }]}
                numberOfLines={1}
              >
                {targetAccount
                  ? `Баланс: ${formatAccountBalance(targetBalance, targetAccount.currency)}`
                  : 'Счёт не выбран'}
              </Text>
            </TouchableOpacity>

            <AnimatedTransferAmount
              prefix="+"
              expression={targetExpression}
              currencySymbol={targetCurrencySymbol}
              primaryColor={modalPalette.textPrimary}
              secondaryColor={secondaryTextColor}
              placeholderColor={secondaryTextColor}
              shakeTrigger={targetShakeTrigger}
              isActive={isTargetActive}
              accessibilityLabel="Сумма зачисления"
              onPress={onPressTargetAmount}
            />
          </View>
        </View>

        {/* Centered floating swap / direction indicator */}
        <View style={styles.swapButtonAnchor} pointerEvents="box-none">
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleSwapPress}
            accessibilityRole="button"
            accessibilityLabel="Поменять счета местами"
            style={[styles.swapCircle, { backgroundColor: swapCircleBg }]}
          >
            <Animated.View style={swapArrowAnimatedStyle}>
              <FontAwesome6 name="arrow-down" size={14} color={swapArrowColor} />
            </Animated.View>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 20,
    marginBottom: 4,
  },
  cardsStack: {
    position: 'relative',
  },
  transferCard: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  sourceCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    marginBottom: 3,
  },
  targetCard: {
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  accountColumn: {
    flex: 1,
    minWidth: 0,
  },
  accountHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accountName: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
    fontWeight: '600',
    flexShrink: 1,
  },
  accountChevron: {
    marginLeft: -1,
    marginTop: 1,
  },
  balanceText: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginTop: 10,
    fontVariant: ['tabular-nums'],
  },
  amountSlot: {
    flex: 1,
    maxWidth: '52%',
    minHeight: 42,
    alignItems: 'flex-end',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  amountMeasureStage: {
    width: 1600,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  amountCharsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    flexWrap: 'nowrap',
    transformOrigin: 'right center',
  },
  amountChar: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  swapButtonAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: -17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swapCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
