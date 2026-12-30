import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Stack } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  FIRST_OPERATION_TOUR_STEPS,
  SpotlightTourOverlay,
  getTourStepProgress,
  useFirstOperationTourStore,
} from '@/features/onboarding';
import { AMOUNT_KEYPAD_HEIGHT, AmountKeypad } from './components/AmountKeypad';
import { AmountSection } from './components/AmountSection';
import {
  SaveOperationButton,
  TransactionActionsSection,
} from './components/TransactionActionsSection';
import { TransactionDetailsSection } from './components/TransactionDetailsSection';
import { TransferCardsSection } from './components/TransferCardsSection';
import {
  applyCalculatorKey,
  expressionHasOperator,
  type KeypadKey,
} from './domain/amountCalculator';
import {
  formatAccountBalance,
  OPERATION_LABELS,
} from './domain/transactionFormHelpers';
import { useTransactionForm } from './hooks/useTransactionForm';

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

export function TransactionFormScreen() {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const [hasPendingExpression, setHasPendingExpression] = useState(false);
  const form = useTransactionForm({ hasPendingExpression });
  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scrollY = useSharedValue(0);
  const noteInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const activeTourStep = useFirstOperationTourStore(s => s.activeStep);
  const tourHasOperationsBlock = useFirstOperationTourStore(
    s => s.hasOperationsBlock,
  );
  const advanceTourStep = useFirstOperationTourStore(s => s.advanceStep);
  const completeTour = useFirstOperationTourStore(s => s.completeTour);
  const dismissTour = useFirstOperationTourStore(s => s.dismissTour);

  const tourContainerRef = useRef<ComponentRef<typeof View>>(null);
  const segmentAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const amountAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const detailsAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const actionsAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const saveButtonAnchorRef = useRef<ComponentRef<typeof View>>(null);

  const txTourMeta =
    activeTourStep &&
    FIRST_OPERATION_TOUR_STEPS[activeTourStep].phase === 'transaction'
      ? FIRST_OPERATION_TOUR_STEPS[activeTourStep]
      : null;

  const handleScroll = useAnimatedScrollHandler({
    onScroll: event => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const topHeaderBlurAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [4, 30], [0, 1], Extrapolation.CLAMP),
  }));

  const [expression, setExpression] = useState<string>(() => form.draft.amount || '');
  const expressionRef = useRef(expression);
  expressionRef.current = expression;
  const [targetExpression, setTargetExpression] = useState<string>(
    () => form.transferTargetAmount || '',
  );
  const targetExpressionRef = useRef(targetExpression);
  targetExpressionRef.current = targetExpression;
  const [shakeTrigger, setShakeTrigger] = useState(0);
  const [targetShakeTrigger, setTargetShakeTrigger] = useState(0);
  const [isKeypadOpen, setIsKeypadOpen] = useState<boolean>(
    () => !form.canModifyExisting,
  );
  const [isSystemKeyboardVisible, setIsSystemKeyboardVisible] = useState(false);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);
  const keypadProgress = useSharedValue(isKeypadOpen ? 1 : 0);
  const systemKeyboardProgress = useSharedValue(0);
  const lastSyncedAmountRef = useRef<string>(form.draft.amount || '');
  const lastSyncedTargetAmountRef = useRef<string>(form.transferTargetAmount || '');

  useEffect(() => {
    keypadProgress.value = withTiming(isKeypadOpen ? 1 : 0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [isKeypadOpen, keypadProgress]);

  useEffect(() => {
    systemKeyboardProgress.value = withTiming(isSystemKeyboardVisible ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [isSystemKeyboardVisible, systemKeyboardProgress]);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, event => {
      setIsSystemKeyboardVisible(true);
      if (Platform.OS !== 'ios') {
        setAndroidKeyboardHeight(event.endCoordinates?.height ?? 0);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setIsSystemKeyboardVisible(false);
      if (Platform.OS !== 'ios') {
        setAndroidKeyboardHeight(0);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    setHasPendingExpression(
      expressionHasOperator(expression) || expressionHasOperator(targetExpression),
    );
  }, [expression, targetExpression]);

  // Keep source expression synchronized when draft.amount changes externally (hydration,
  // reverse currency conversion from target card, or account swap) without clobbering active typing.
  useEffect(() => {
    const incoming = form.draft.amount || '';
    if (incoming !== lastSyncedAmountRef.current) {
      lastSyncedAmountRef.current = incoming;
      expressionRef.current = incoming;
      setExpression(incoming);
    }
  }, [form.draft.amount]);

  // Keep target expression synchronized when converted target amount changes externally.
  useEffect(() => {
    const incoming = form.transferTargetAmount || '';
    if (incoming !== lastSyncedTargetAmountRef.current) {
      lastSyncedTargetAmountRef.current = incoming;
      targetExpressionRef.current = incoming;
      setTargetExpression(incoming);
    }
  }, [form.transferTargetAmount]);

  useEffect(() => {
    if (form.canModifyExisting) {
      setIsKeypadOpen(false);
    }
  }, [form.canModifyExisting]);

  const commitActiveExpression = useCallback(
    (field: 'source' | 'target') => {
      if (field === 'target') {
        if (!expressionHasOperator(targetExpressionRef.current)) return;
        const committed = applyCalculatorKey(targetExpressionRef.current, '=');
        if (!committed.rejected) {
          targetExpressionRef.current = committed.expression;
          setTargetExpression(committed.expression);
          lastSyncedTargetAmountRef.current = committed.numericAmount;
          form.handleTargetAmountChange(committed.numericAmount);
        }
        return;
      }

      if (!expressionHasOperator(expressionRef.current)) return;
      const committed = applyCalculatorKey(expressionRef.current, '=');
      if (!committed.rejected) {
        expressionRef.current = committed.expression;
        setExpression(committed.expression);
        lastSyncedAmountRef.current = committed.numericAmount;
        form.handleAmountChange(committed.numericAmount);
      }
    },
    [form],
  );

  const dismissCustomKeypad = useCallback(() => {
    setIsKeypadOpen(false);
  }, []);

  useEffect(() => {
    if (!txTourMeta) return;
    setIsKeypadOpen(false);
    Keyboard.dismiss();
    if (txTourMeta.step === 'tx-type' || txTourMeta.step === 'tx-amount') {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } else if (txTourMeta.step === 'tx-actions') {
      scrollRef.current?.scrollToEnd({ animated: false });
    }
  }, [txTourMeta]);

  useEffect(() => {
    return () => {
      const current = useFirstOperationTourStore.getState().activeStep;
      if (
        current &&
        FIRST_OPERATION_TOUR_STEPS[current].phase === 'transaction'
      ) {
        useFirstOperationTourStore.getState().dismissTour();
      }
    };
  }, []);

  const activeTxTourTargetRef = useMemo(() => {
    if (!txTourMeta) return segmentAnchorRef;
    switch (txTourMeta.step) {
      case 'tx-type':
        return segmentAnchorRef;
      case 'tx-amount':
        return amountAnchorRef;
      case 'tx-details':
        return detailsAnchorRef;
      case 'tx-actions':
        return actionsAnchorRef;
      case 'tx-save':
        return saveButtonAnchorRef;
      default:
        return segmentAnchorRef;
    }
  }, [txTourMeta]);

  const txTourProgress = txTourMeta
    ? getTourStepProgress(txTourMeta.step, tourHasOperationsBlock)
    : { current: 1, total: 9 };

  const openCustomKeypad = useCallback(() => {
    Keyboard.dismiss();
    if (form.datePickerVisible) {
      form.toggleDatePicker();
    }
    setIsKeypadOpen(true);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, [form]);

  const handlePressSourceAmount = useCallback(() => {
    if (form.isTransfer && form.activeTransferField === 'target') {
      commitActiveExpression('target');
    }
    form.setActiveTransferField('source');
    openCustomKeypad();
  }, [commitActiveExpression, form, openCustomKeypad]);

  const handlePressTargetAmount = useCallback(() => {
    if (form.isTransfer && form.activeTransferField === 'source') {
      commitActiveExpression('source');
    }
    form.setActiveTransferField('target');
    openCustomKeypad();
  }, [commitActiveExpression, form, openCustomKeypad]);

  const handleSwapTransferAccounts = useCallback(() => {
    commitActiveExpression('source');
    commitActiveExpression('target');
    form.handleSwapTransferAccounts();
  }, [commitActiveExpression, form]);

  const handleKeypadPress = useCallback(
    (key: KeypadKey) => {
      const editingTarget = form.isTransfer && form.activeTransferField === 'target';

      if (editingTarget) {
        const result = applyCalculatorKey(targetExpressionRef.current, key);
        if (result.rejected) {
          setTargetShakeTrigger(n => n + 1);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
            () => {},
          );
        }
        if (result.expression !== targetExpressionRef.current) {
          targetExpressionRef.current = result.expression;
          setTargetExpression(result.expression);
        }
        if (result.numericAmount !== lastSyncedTargetAmountRef.current) {
          lastSyncedTargetAmountRef.current = result.numericAmount;
          form.handleTargetAmountChange(result.numericAmount);
        }
        return;
      }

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
      if (result.numericAmount !== lastSyncedAmountRef.current) {
        lastSyncedAmountRef.current = result.numericAmount;
        form.handleAmountChange(result.numericAmount);
      }
    },
    [form],
  );

  const handleSavePress = useCallback(() => {
    if (form.isTransfer && form.activeTransferField === 'target') {
      commitActiveExpression('target');
    } else {
      commitActiveExpression('source');
    }
    form.handleSave();
  }, [commitActiveExpression, form]);

  const handleOpenAccountPicker = useCallback(() => {
    setIsKeypadOpen(false);
    form.openAccountPicker();
  }, [form]);

  const handleOpenTargetAccountPicker = useCallback(() => {
    setIsKeypadOpen(false);
    form.openTargetAccountPicker();
  }, [form]);

  const handleOpenCategoryPicker = useCallback(() => {
    setIsKeypadOpen(false);
    form.openCategoryPicker();
  }, [form]);

  const handleOpenTagsPicker = useCallback(() => {
    setIsKeypadOpen(false);
    form.openTagsPicker();
  }, [form]);

  const handleToggleDatePicker = useCallback(() => {
    setIsKeypadOpen(false);
    Keyboard.dismiss();
    form.toggleDatePicker();
  }, [form]);

  const rateColor = colors.isDark ? '#60A5FA' : '#2563EB';

  const headerTitleText = form.isTransfer
    ? 'Перевод'
    : form.draft.type === 'income'
      ? 'Доход'
      : 'Расход';

  const headerBalanceLabel = useMemo(() => {
    if (form.isTransfer) return null;
    if (
      form.sourceAccountBalance === null ||
      form.sourceAccountBalance === undefined
    ) {
      return null;
    }
    return `Баланс: ${formatAccountBalance(
      form.sourceAccountBalance,
      form.draft.account?.currency,
    )}`;
  }, [form.draft.account?.currency, form.isTransfer, form.sourceAccountBalance]);

  const renderHeaderTitle = useMemo(() => {
    if (form.isTransfer) {
      if (!form.headerRateLabel) {
        return undefined;
      }
      const rateLabel = form.headerRateLabel;
      return () => (
        <View style={styles.headerTitleWrap}>
          <Text
            style={[styles.headerTitleMain, { color: modalPalette.textPrimary }]}
            numberOfLines={1}
          >
            {headerTitleText}
          </Text>
          <View style={styles.headerRateRow}>
            <MaterialIcons name="trending-up" size={16} color={rateColor} />
            <Text
              style={[styles.headerRateText, { color: rateColor }]}
              numberOfLines={1}
            >
              {rateLabel}
            </Text>
          </View>
        </View>
      );
    }

    if (!headerBalanceLabel) {
      return undefined;
    }
    const balanceLabel = headerBalanceLabel;
    return () => (
      <View style={styles.headerTitleWrap}>
        <Text
          style={[styles.headerTitleMain, { color: modalPalette.textPrimary }]}
          numberOfLines={1}
        >
          {headerTitleText}
        </Text>
        <Text
          style={[styles.headerBalanceText, { color: modalPalette.textSecondary }]}
          numberOfLines={1}
        >
          {balanceLabel}
        </Text>
      </View>
    );
  }, [
    form.headerRateLabel,
    form.isTransfer,
    headerBalanceLabel,
    headerTitleText,
    modalPalette.textPrimary,
    modalPalette.textSecondary,
    rateColor,
  ]);

  const modalBg = modalPalette.background;
  const topHeaderFeatherHeight = 108;
  const topHeaderBlurTint = modalPalette.isDark ? 'dark' : 'light';
  const topHeaderBlurBands = useMemo(
    () => [
      { key: 'b1', height: 38, intensity: 18 },
      { key: 'b2', height: 50, intensity: 15 },
      { key: 'b3', height: 60, intensity: 12 },
      { key: 'b4', height: 68, intensity: 9 },
      { key: 'b5', height: 76, intensity: 6 },
      { key: 'b6', height: 84, intensity: 4 },
      { key: 'b7', height: 91, intensity: 2 },
      { key: 'b8', height: 97, intensity: 1 },
    ],
    [],
  );
  const topHeaderVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      modalPalette.isDark
        ? [
            'rgba(28, 28, 30, 0.90)',
            'rgba(28, 28, 30, 0.78)',
            'rgba(28, 28, 30, 0.56)',
            'rgba(28, 28, 30, 0.34)',
            'rgba(28, 28, 30, 0.16)',
            'rgba(28, 28, 30, 0.06)',
            'rgba(28, 28, 30, 0.02)',
            'rgba(28, 28, 30, 0)',
          ]
        : [
            'rgba(247, 247, 247, 0.90)',
            'rgba(247, 247, 247, 0.78)',
            'rgba(247, 247, 247, 0.56)',
            'rgba(247, 247, 247, 0.34)',
            'rgba(247, 247, 247, 0.16)',
            'rgba(247, 247, 247, 0.06)',
            'rgba(247, 247, 247, 0.02)',
            'rgba(247, 247, 247, 0)',
          ],
    [modalPalette.isDark],
  );
  const keypadVisible = isKeypadOpen;
  const closedBottomBarPadding = Math.max(insets.bottom + 14, 28);
  const openKeypadBottomPadding = Math.max(insets.bottom + 4, 14);
  const dockClearance = 60 + closedBottomBarPadding;
  const bottomSpacerAnimatedStyle = useAnimatedStyle(() => ({
    height:
      (1 - systemKeyboardProgress.value) * dockClearance +
      keypadProgress.value * AMOUNT_KEYPAD_HEIGHT,
  }));
  const saveButtonAnimatedStyle = useAnimatedStyle(() => ({
    paddingBottom: interpolate(
      keypadProgress.value,
      [0, 1],
      [closedBottomBarPadding, 6],
    ),
  }));
  const keypadSurfaceAnimatedStyle = useAnimatedStyle(() => ({
    paddingBottom: interpolate(
      keypadProgress.value,
      [0, 1],
      [0, openKeypadBottomPadding],
    ),
  }));
  const bottomBlurHeight = 38 + 6 + 54 + closedBottomBarPadding;
  // Ordered bottom-strongest to top-softest so each gentler band feathers the edge below it
  const bottomBlurBands = useMemo(
    () => [
      { key: 'bb1', height: Math.max(0, Math.round(bottomBlurHeight - 66)), intensity: 18 },
      { key: 'bb2', height: Math.max(0, Math.round(bottomBlurHeight - 55)), intensity: 15 },
      { key: 'bb3', height: Math.max(0, Math.round(bottomBlurHeight - 45)), intensity: 12 },
      { key: 'bb4', height: Math.max(0, Math.round(bottomBlurHeight - 36)), intensity: 9 },
      { key: 'bb5', height: Math.max(0, Math.round(bottomBlurHeight - 28)), intensity: 6 },
      { key: 'bb6', height: Math.max(0, Math.round(bottomBlurHeight - 22)), intensity: 4 },
      { key: 'bb7', height: Math.max(0, Math.round(bottomBlurHeight - 17)), intensity: 2 },
      { key: 'bb8', height: Math.max(0, Math.round(bottomBlurHeight - 14)), intensity: 1 },
    ],
    [bottomBlurHeight],
  );
  const bottomBlurVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      modalPalette.isDark
        ? [
            'rgba(28, 28, 30, 0)',
            'rgba(28, 28, 30, 0.02)',
            'rgba(28, 28, 30, 0.06)',
            'rgba(28, 28, 30, 0.16)',
            'rgba(28, 28, 30, 0.34)',
            'rgba(28, 28, 30, 0.56)',
            'rgba(28, 28, 30, 0.78)',
            'rgba(28, 28, 30, 0.90)',
          ]
        : [
            'rgba(247, 247, 247, 0)',
            'rgba(247, 247, 247, 0.02)',
            'rgba(247, 247, 247, 0.06)',
            'rgba(247, 247, 247, 0.16)',
            'rgba(247, 247, 247, 0.34)',
            'rgba(247, 247, 247, 0.56)',
            'rgba(247, 247, 247, 0.78)',
            'rgba(247, 247, 247, 0.90)',
          ],
    [modalPalette.isDark],
  );

  return (
    <>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: headerTitleText,
          headerTitle: renderHeaderTitle,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          contentStyle: { backgroundColor: modalPalette.background },
          unstable_headerLeftItems: () => [
            {
              type: 'button',
              label: 'Закрыть',
              icon: {
                type: 'sfSymbol',
                name: 'xmark',
              },
              onPress: form.closeModal,
            },
          ],
        }}
      />

      <View
        ref={tourContainerRef}
        collapsable={false}
        style={[styles.container, { backgroundColor: modalBg }]}
      >
        <Animated.ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onScrollBeginDrag={keypadVisible ? dismissCustomKeypad : undefined}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: 16 + androidKeyboardHeight,
            },
          ]}
        >
          <View ref={segmentAnchorRef} collapsable={false} style={styles.segmentWrap}>
            <NativeSegmentedControl
              values={OPERATION_LABELS}
              selectedIndex={form.selectedSegmentIndex}
              appearance={colors.isDark ? 'dark' : 'light'}
              onChange={event =>
                form.handleSegmentChange(event.nativeEvent.selectedSegmentIndex)
              }
              style={styles.segmentedControl}
            />
          </View>

          <View ref={amountAnchorRef} collapsable={false}>
            {form.isTransfer ? (
              <TransferCardsSection
                sourceAccount={form.draft.account}
                targetAccount={form.draft.targetAccount}
                sourceBalance={form.sourceAccountBalance}
                targetBalance={form.targetAccountBalance}
                sourceExpression={expression}
                targetExpression={targetExpression}
                sourceCurrencySymbol={form.sourceCurrencySymbol}
                targetCurrencySymbol={form.targetCurrencySymbol}
                activeField={form.activeTransferField}
                isKeypadOpen={keypadVisible}
                sourceShakeTrigger={shakeTrigger}
                targetShakeTrigger={targetShakeTrigger}
                onPressSourceAmount={handlePressSourceAmount}
                onPressTargetAmount={handlePressTargetAmount}
                onOpenSourceAccountPicker={handleOpenAccountPicker}
                onOpenTargetAccountPicker={handleOpenTargetAccountPicker}
                onSwapAccounts={handleSwapTransferAccounts}
              />
            ) : (
              <AmountSection
                type={form.draft.type === 'income' ? 'income' : 'expense'}
                account={form.draft.account}
                expression={expression}
                currencySymbol={form.amountCurrencySymbol}
                shakeTrigger={shakeTrigger}
                isKeypadOpen={keypadVisible}
                onPressAmount={openCustomKeypad}
                onOpenAccountPicker={handleOpenAccountPicker}
              />
            )}
          </View>

          <View ref={detailsAnchorRef} collapsable={false}>
            <TransactionDetailsSection
              draft={form.draft}
              isTransfer={form.isTransfer}
              formattedDateLabel={form.formattedDateLabel}
              safeDate={form.safeDate}
              datePickerVisible={form.datePickerVisible}
              noteInputRef={noteInputRef}
              onOpenCategoryPicker={handleOpenCategoryPicker}
              onToggleDatePicker={handleToggleDatePicker}
              onDateChange={form.handleDateChange}
              onTimeChange={form.handleTimeChange}
              onOpenTagsPicker={handleOpenTagsPicker}
              onRecipientChange={form.setRecipient}
              onRecipientFocus={dismissCustomKeypad}
              onNoteChange={form.setNote}
              onNoteFocus={dismissCustomKeypad}
            />
          </View>

          <View ref={actionsAnchorRef} collapsable={false}>
            <TransactionActionsSection
              isSaving={form.isSaving}
              isDeleting={form.isDeleting}
              isPinned={form.isPinned}
              canModifyExisting={form.canModifyExisting}
              resolvedPhotoUri={form.resolvedPhotoUri}
              onDuplicate={form.handleDuplicate}
              onTogglePinned={form.togglePinned}
              onTakePhoto={form.handleTakePhoto}
              onPickPhoto={form.handlePickPhoto}
              onRemovePhoto={form.handleRemovePhoto}
              onDelete={form.handleDelete}
            />
          </View>

          <Animated.View style={bottomSpacerAnimatedStyle} />
        </Animated.ScrollView>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.topHeaderBlurOverlay,
            { height: topHeaderFeatherHeight },
            topHeaderBlurAnimatedStyle,
          ]}
        >
          {Platform.OS === 'ios'
            ? topHeaderBlurBands.map(band => (
                <BlurView
                  key={band.key}
                  intensity={band.intensity}
                  tint={topHeaderBlurTint}
                  pointerEvents="none"
                  style={[styles.topHeaderBlurFill, { height: band.height }]}
                />
              ))
            : null}
          <LinearGradient
            pointerEvents="none"
            colors={topHeaderVeilColors}
            locations={[0, 0.32, 0.50, 0.64, 0.76, 0.86, 0.94, 1]}
            style={[
              styles.topHeaderBlurFill,
              { height: topHeaderFeatherHeight },
            ]}
          />
        </Animated.View>

        <View
          pointerEvents={isSystemKeyboardVisible ? 'none' : 'box-none'}
          style={styles.bottomDock}
        >
          <Animated.View
            style={[
              styles.saveButtonWrap,
              saveButtonAnimatedStyle,
            ]}
          >
            <View
              pointerEvents="none"
              style={[
                styles.bottomBlurOverlay,
                { bottom: -closedBottomBarPadding },
              ]}
            >
              {Platform.OS === 'ios'
                ? bottomBlurBands.map(band => (
                    <BlurView
                      key={band.key}
                      intensity={band.intensity}
                      tint={topHeaderBlurTint}
                      pointerEvents="none"
                      style={[
                        styles.bottomBlurFill,
                        { height: band.height },
                      ]}
                    />
                  ))
                : null}
              <LinearGradient
                pointerEvents="none"
                colors={bottomBlurVeilColors}
                locations={[0, 0.06, 0.14, 0.24, 0.36, 0.5, 0.68, 1]}
                style={StyleSheet.absoluteFill}
              />
            </View>

            <View ref={saveButtonAnchorRef} collapsable={false}>
              <SaveOperationButton
                isSaving={form.isSaving}
                isDeleting={form.isDeleting}
                disabled={!form.hasUnsavedChanges}
                onSave={handleSavePress}
              />
            </View>
          </Animated.View>

          <Animated.View
            style={[
              styles.keypadSurface,
              { backgroundColor: modalBg },
              keypadSurfaceAnimatedStyle,
            ]}
          >
            <AmountKeypad
              visible={keypadVisible}
              onKeyPress={handleKeypadPress}
            />
          </Animated.View>
        </View>

        {txTourMeta ? (
          <SpotlightTourOverlay
            visible
            containerRef={tourContainerRef}
            targetRef={activeTxTourTargetRef}
            stepKey={txTourMeta.step}
            stepNumber={txTourProgress.current}
            totalSteps={txTourProgress.total}
            title={txTourMeta.title}
            body={txTourMeta.body}
            primaryLabel={txTourMeta.primaryLabel}
            sfSymbol={txTourMeta.sfSymbol}
            ionicon={txTourMeta.ionicon}
            borderRadius={txTourMeta.borderRadius}
            padding={txTourMeta.padding}
            preferredPlacement={txTourMeta.preferredPlacement}
            topInset={64}
            bottomInset={Math.max(insets.bottom, 16) + 12}
            onPrimaryPress={
              txTourMeta.step === 'tx-save' ? completeTour : advanceTourStep
            }
            onDismiss={dismissTour}
          />
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 80,
  },
  topHeaderBlurOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  topHeaderBlurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
  },
  saveButtonWrap: {
    position: 'relative',
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
  bottomBlurOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -38,
  },
  bottomBlurFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  keypadSurface: {
    width: '100%',
  },
  segmentWrap: {
    marginHorizontal: 20,
    paddingTop: 16,
    marginBottom: 14,
  },
  segmentedControl: {
    width: '100%',
    height: 36,
  },
  headerTitleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleMain: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 20,
    letterSpacing: -0.31,
  },
  headerBalanceText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 16,
    letterSpacing: -0.08,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  headerRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  headerRateText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
});

export default TransactionFormScreen;
