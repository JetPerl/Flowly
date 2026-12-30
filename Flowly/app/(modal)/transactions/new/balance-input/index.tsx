import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { usePickerSessionStore } from '@/features/pickers';
import { AmountKeypad } from '@/features/transactions/components/AmountKeypad';
import { AnimatedAmountDisplay } from '@/features/transactions/components/AmountSection';
import {
  applyCalculatorKey,
  evaluateAmountExpression,
  type KeypadKey,
} from '@/features/transactions/domain/amountCalculator';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  createModalHeaderButtons,
  ModalPrimaryButton,
} from '@/shared/ui';
import { getCurrencySymbol } from '@/utils/currency';

export default function BalanceInputModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();

  const sessionId =
    typeof params.sessionId === 'string' && params.sessionId.trim()
      ? params.sessionId
      : undefined;
  const currency =
    typeof params.currency === 'string' && params.currency.trim()
      ? params.currency.trim().toUpperCase()
      : 'BYN';
  const allowNegative = params.allowNegative === '1';
  const title =
    typeof params.title === 'string' && params.title.trim()
      ? params.title.trim()
      : 'Начальный баланс';

  const initialState = useMemo(() => {
    const raw =
      typeof params.initialAmount === 'string' ? params.initialAmount.trim() : '';
    const num = Number(raw.replace(',', '.'));
    if (!Number.isFinite(num) || num === 0) {
      return { expression: '', isNegative: false };
    }
    const rounded = Math.round(num * 100) / 100;
    if (rounded === 0) {
      return { expression: '', isNegative: false };
    }
    if (rounded < 0 && allowNegative) {
      return { expression: String(Math.abs(rounded)), isNegative: true };
    }
    return { expression: String(Math.abs(rounded)), isNegative: false };
  }, [allowNegative, params.initialAmount]);

  const resolveBalancePicker = usePickerSessionStore(s => s.resolveBalancePicker);
  const cancelBalancePicker = usePickerSessionStore(s => s.cancelBalancePicker);

  const [expression, setExpression] = useState(initialState.expression);
  const expressionRef = useRef(expression);
  expressionRef.current = expression;
  const [isNegative, setIsNegative] = useState(initialState.isNegative);
  const [shakeTrigger, setShakeTrigger] = useState(0);

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelBalancePicker(sessionId);
    };
  }, [cancelBalancePicker, sessionId]);

  const currencySymbol = getCurrencySymbol(currency);

  const handleKeypadPress = useCallback((key: KeypadKey) => {
    const result = applyCalculatorKey(expressionRef.current, key);
    if (result.rejected) {
      setShakeTrigger(n => n + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {},
      );
    }
    if (result.expression !== expressionRef.current) {
      expressionRef.current = result.expression;
      setExpression(result.expression);
    }
  }, []);

  const handleToggleSign = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsNegative(prev => !prev);
  }, []);

  const handleConfirm = useCallback(() => {
    const currentExpr = expressionRef.current.trim();
    let finalValue = 0;

    if (currentExpr.length > 0) {
      const evaluated = evaluateAmountExpression(currentExpr);
      if (evaluated === null) {
        setShakeTrigger(n => n + 1);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => {},
        );
        return;
      }
      const rounded = Math.round(evaluated * 100) / 100;
      finalValue = allowNegative && isNegative && rounded > 0 ? -rounded : rounded;
    }

    if (sessionId) {
      resolveBalancePicker(sessionId, finalValue);
    }
    router.back();
  }, [allowNegative, isNegative, resolveBalancePicker, router, sessionId]);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
      }),
    [colors.textMain, router],
  );

  const signPillBg = modalPalette.isDark ? modalPalette.blockElevated : '#E6E6E6';
  const bottomBarPaddingBottom = Math.max(insets.bottom + 4, 14);
  const closedBottomBarPadding = Math.max(insets.bottom + 14, 28);
  const bottomBlurHeight = 38 + 6 + 54 + closedBottomBarPadding;

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title,
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          ...headerButtons,
        }}
      />

      <View style={styles.centerStage}>
        <AnimatedAmountDisplay
          expression={expression}
          currencySymbol={currencySymbol}
          primaryColor={modalPalette.textPrimary}
          shakeTrigger={shakeTrigger}
          isNegative={allowNegative && isNegative}
        />

        {allowNegative ? (
          <Pressable
            onPress={handleToggleSign}
            accessibilityRole="button"
            accessibilityLabel={
              isNegative ? 'Сделать баланс положительным' : 'Сделать баланс отрицательным'
            }
            style={({ pressed }) => [
              styles.signPill,
              { backgroundColor: signPillBg },
              pressed && styles.pressedFallback,
            ]}
          >
            <Text style={[styles.signPillText, { color: modalPalette.textPrimary }]}>
              {isNegative ? '− Отрицательный' : '+ Положительный'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View pointerEvents="box-none" style={styles.bottomDock}>
        <View style={styles.confirmButtonWrap}>
          <BottomFeatheredBlur
            height={bottomBlurHeight}
            bottomOffset={-closedBottomBarPadding}
          />
          <ModalPrimaryButton label="Готово" onPress={handleConfirm} />
        </View>

        <View
          style={[
            styles.keypadSurface,
            {
              backgroundColor: modalPalette.background,
              paddingBottom: bottomBarPaddingBottom,
            },
          ]}
        >
          <AmountKeypad visible onKeyPress={handleKeypadPress} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 290,
    paddingTop: 64,
  },
  signPill: {
    marginTop: 14,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signPillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
  },
  confirmButtonWrap: {
    position: 'relative',
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
    paddingBottom: 6,
  },
  keypadSurface: {
    width: '100%',
  },
  pressedFallback: {
    opacity: 0.78,
  },
});

