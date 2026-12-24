import React, { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Animated as RNAnimated,
  Keyboard,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { AccountHeroBackdrop } from '@/components/crud/AccountHeroBackdrop';
import {
  ACCOUNT_TYPE_OPTIONS,
  validateEntityName,
} from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline, isTempId } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { getAccountById } from '@/entities/account/api';
import {
  findFreshestCachedAccount,
  useCreateAccountMutation,
  useDeleteAccountMutation,
  useUpdateAccountMutation,
} from '@/entities/account/queries';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  HERO_CONTROL_SURFACE,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  createModalHeaderButtons,
  ModalPrimaryButton,
  useToast,
} from '@/shared/ui';
import type { AccountResponse, AccountType } from '@/types/account';
import {
  DEFAULT_MAIN_CURRENCY,
  getCurrencyFlag,
  getCurrencyName,
  getCurrencySymbol,
} from '@/utils/currency';

const DEFAULT_ACCOUNT_COLOR = '#1AB78D';
const HERO_BACKDROP_HEIGHT = 680;
const NAV_ROW_HEIGHT = 44;
const LIST_TOP_GAP = 16;
const LARGE_TITLE_FADE_START = 18;
const LARGE_TITLE_FADE_END = 52;
const COMPACT_HEADER_START = 28;
const COMPACT_HEADER_END = 62;
const ACTION_PRESS_IN_SPRING = { damping: 16, stiffness: 360, mass: 0.55 };
const ACTION_PRESS_OUT_SPRING = { damping: 15, stiffness: 280, mass: 0.6 };
const HERO_CIRCLE_PRESS_IN_SPRING = { damping: 15, stiffness: 340, mass: 0.52 };
const HERO_CIRCLE_PRESS_OUT_SPRING = { damping: 16, stiffness: 260, mass: 0.58 };

const HeroCircleActionButton = memo(function HeroCircleActionButtonInner({
  onPress,
  accessibilityLabel,
  backgroundColor,
  children,
}: {
  onPress: () => void;
  accessibilityLabel: string;
  backgroundColor: string;
  children: React.ReactNode;
}) {
  const press = useSharedValue(0);

  const handlePressIn = useCallback(() => {
    press.value = withSpring(1, HERO_CIRCLE_PRESS_IN_SPRING);
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, HERO_CIRCLE_PRESS_OUT_SPRING);
  }, [press]);

  const circleAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.1]) }],
    opacity: interpolate(press.value, [0, 1], [1, 0.72]),
  }));

  const iconAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [1, 0.42]),
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View
        style={[
          styles.heroCircleButton,
          { backgroundColor },
          circleAnimatedStyle,
        ]}
      >
        <Animated.View style={iconAnimatedStyle}>{children}</Animated.View>
      </Animated.View>
    </Pressable>
  );
});

function formatBalanceDisplay(value: number, currency: string): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const isNegative = safeVal < 0;
  const absVal = Math.abs(safeVal);
  const hasFraction = Math.round(absVal * 100) % 100 !== 0;
  const formatted = absVal.toLocaleString('ru-RU', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const symbol = getCurrencySymbol(currency);
  return `${isNegative ? '− ' : ''}${formatted} ${symbol}`;
}

function renderAccountTypeIcon(type: AccountType, color: string) {
  switch (type) {
    case 'CARD':
      return <Ionicons name="card" size={18} color={color} />;
    case 'REGULAR':
      return <Ionicons name="wallet" size={18} color={color} />;
    case 'CASH':
      return <Ionicons name="cash" size={18} color={color} />;
    case 'SAVINGS':
      return <FontAwesome6 name="piggy-bank" size={16} color={color} />;
    case 'CRYPTO':
      return <FontAwesome6 name="bitcoin-sign" size={16} color={color} />;
    case 'INVESTMENT':
      return <Ionicons name="trending-up" size={18} color={color} />;
  }
}

const AccountTypePillButton = memo(function AccountTypePillButtonInner({
  label,
  icon,
  textColor,
  backgroundColor,
  pressShadeBg,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  textColor: string;
  backgroundColor: string;
  pressShadeBg: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const press = useSharedValue(0);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    press.value = withSpring(1, ACTION_PRESS_IN_SPRING);
  }, [disabled, press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, ACTION_PRESS_OUT_SPRING);
  }, [press]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.04]) }],
  }));

  const shadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: press.value,
  }));

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={styles.typePillOuter}
    >
      <Animated.View
        style={[
          styles.typeActionPill,
          { backgroundColor },
          pillAnimatedStyle,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.actionPillShade,
            { backgroundColor: pressShadeBg },
            shadeAnimatedStyle,
          ]}
        />
        <View style={styles.typeActionIcon}>{icon}</View>
        <Text
          style={[styles.typeActionText, { color: textColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

interface AccountFormSnapshot {
  name: string;
  type: AccountType;
  currency: string;
  balance: number;
  icon: string;
  color: string;
}

interface DirtyFields {
  name: boolean;
  type: boolean;
  currency: boolean;
  balance: boolean;
  icon: boolean;
  color: boolean;
}

type NavigationTransitionEvent = {
  data?: {
    closing?: boolean;
  };
};

type TransitionAwareNavigator = {
  addListener?: (
    eventName: string,
    listener: (event: NavigationTransitionEvent) => void,
  ) => () => void;
  getParent?: () => TransitionAwareNavigator | undefined;
};

export default function AccountFormModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const scrollY = useRef(new RNAnimated.Value(0)).current;
  const { mainCurrency } = useMainCurrency();
  const { draft, setAccount, setTargetAccount } = useTransactionDraft();
  const { showToast } = useToast();

  const registerAppearancePicker = usePickerSessionStore(s => s.registerAppearancePicker);
  const registerCurrencyPicker = usePickerSessionStore(s => s.registerCurrencyPicker);
  const registerBalancePicker = usePickerSessionStore(s => s.registerBalancePicker);

  const editId =
    typeof params.id === 'string' && params.id.trim()
      ? Number(params.id)
      : null;
  const isEdit = editId !== null && Number.isFinite(editId) && editId !== 0;

  const createAccountMutation = useCreateAccountMutation();
  const updateAccountMutation = useUpdateAccountMutation();
  const deleteAccountMutation = useDeleteAccountMutation();

  const defaultCurrency = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();

  const cachedAccount = useMemo<AccountResponse | null>(() => {
    if (!isEdit || !editId) return null;
    return findFreshestCachedAccount(queryClient, editId);
  }, [editId, isEdit, queryClient]);

  const initialBalanceNum =
    typeof cachedAccount?.balance === 'number' && Number.isFinite(cachedAccount.balance)
      ? Math.round(cachedAccount.balance * 100) / 100
      : 0;

  const [loading, setLoading] = useState(isEdit && !cachedAccount);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isNameFocused, setIsNameFocused] = useState(false);
  const [isSystemKeyboardVisible, setIsSystemKeyboardVisible] = useState(false);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);
  const systemKeyboardProgress = useSharedValue(0);
  const nameInputRef = useRef<ComponentRef<typeof TextInput>>(null);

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

  const [name, setName] = useState(cachedAccount?.name || '');
  const [type, setType] = useState<AccountType>(cachedAccount?.type || 'CARD');
  const [currency, setCurrency] = useState<string>(
    (cachedAccount?.currency || defaultCurrency).toUpperCase(),
  );
  const [balanceValue, setBalanceValue] = useState<number>(initialBalanceNum);
  const [icon, setIcon] = useState<string>(cachedAccount?.icon || 'wallet');
  const [color, setColor] = useState<string>(
    cachedAccount?.color || DEFAULT_ACCOUNT_COLOR,
  );
  const [initialSnapshot, setInitialSnapshot] = useState<AccountFormSnapshot>({
    name: cachedAccount?.name || '',
    type: cachedAccount?.type || 'CARD',
    currency: (cachedAccount?.currency || defaultCurrency).toUpperCase(),
    balance: initialBalanceNum,
    icon: cachedAccount?.icon || 'wallet',
    color: cachedAccount?.color || DEFAULT_ACCOUNT_COLOR,
  });
  const [errorText, setErrorText] = useState<string | null>(null);
  const [allowCloseWithoutPrompt, setAllowCloseWithoutPrompt] = useState(false);
  const [isNativeDismissing, setIsNativeDismissing] = useState(false);
  const userPickedIconRef = useRef(Boolean(cachedAccount));
  const discardAlertOpenRef = useRef(false);
  const shouldPreventCloseRef = useRef(false);
  const dirtyFieldsRef = useRef<DirtyFields>({
    name: false,
    type: false,
    currency: false,
    balance: false,
    icon: false,
    color: false,
  });

  useEffect(() => {
    if (!isEdit || !editId || isTempId(editId) || !getIsOnline()) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const account = await getAccountById(editId);
        if (!active) return;
        queryClient.setQueryData(queryKeys.accounts.detail(editId), account);

        const nextName = account.name || '';
        const nextType: AccountType = account.type || 'CARD';
        const nextCurrency = (account.currency || defaultCurrency).toUpperCase();
        const nextBalance =
          typeof account.balance === 'number' && Number.isFinite(account.balance)
            ? Math.round(account.balance * 100) / 100
            : 0;
        const nextIcon = account.icon || 'wallet';
        const nextColor = account.color || DEFAULT_ACCOUNT_COLOR;

        setInitialSnapshot({
          name: nextName,
          type: nextType,
          currency: nextCurrency,
          balance: nextBalance,
          icon: nextIcon,
          color: nextColor,
        });

        const dirty = dirtyFieldsRef.current;
        if (!dirty.name) setName(nextName);
        if (!dirty.type) setType(nextType);
        if (!dirty.currency) setCurrency(nextCurrency);
        if (!dirty.balance) setBalanceValue(nextBalance);
        if (!dirty.icon) {
          setIcon(nextIcon);
          userPickedIconRef.current = true;
        }
        if (!dirty.color) setColor(nextColor);
      } catch (e: unknown) {
        if (!active) return;
        if (!cachedAccount) {
          const msg = e instanceof Error ? e.message : 'Не удалось загрузить счёт.';
          Alert.alert('Ошибка', msg);
          router.back();
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [cachedAccount, defaultCurrency, editId, isEdit, queryClient, router]);

  const handleSelectType = useCallback(
    (nextType: AccountType) => {
      Haptics.selectionAsync().catch(() => {});
      dirtyFieldsRef.current.type = true;
      setType(nextType);
      if (!isEdit && !userPickedIconRef.current) {
        const match = ACCOUNT_TYPE_OPTIONS.find(opt => opt.value === nextType);
        if (match) {
          setIcon(match.defaultIcon);
        }
      }
      if (errorText) setErrorText(null);
    },
    [errorText, isEdit],
  );

  const handleOpenIconPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        userPickedIconRef.current = true;
        setIcon(picked.icon);
      }
      if (picked.color) {
        dirtyFieldsRef.current.color = true;
        setColor(picked.color);
      }
    });
    router.push({
      pathname: '/transactions/new/appearance-picker',
      params: {
        sessionId,
        mode: 'icon',
        entity: 'account',
        selectedIcon: icon,
        selectedColor: color,
      },
    });
  }, [color, icon, registerAppearancePicker, router]);

  const handleOpenColorPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.color) {
        dirtyFieldsRef.current.color = true;
        setColor(picked.color);
      }
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        userPickedIconRef.current = true;
        setIcon(picked.icon);
      }
    });
    router.push({
      pathname: '/transactions/new/color-picker',
      params: {
        sessionId,
        entity: 'account',
        selectedColor: color,
      },
    });
  }, [color, registerAppearancePicker, router]);

  const handleOpenCurrencyPicker = useCallback(() => {
    const sessionId = registerCurrencyPicker(pickedCode => {
      dirtyFieldsRef.current.currency = true;
      setCurrency(pickedCode.toUpperCase());
      if (errorText) setErrorText(null);
    });
    router.push({
      pathname: '/transactions/new/currency-picker',
      params: {
        sessionId,
        selected: currency,
      },
    });
  }, [currency, errorText, registerCurrencyPicker, router]);

  const handleOpenBalanceInput = useCallback(() => {
    const allowNegative = isEdit && type !== 'CASH';
    const sessionId = registerBalancePicker(amount => {
      dirtyFieldsRef.current.balance = true;
      setBalanceValue(Math.round(amount * 100) / 100);
      if (errorText) setErrorText(null);
    });
    router.push({
      pathname: '/transactions/new/balance-input',
      params: {
        sessionId,
        initialAmount: String(balanceValue),
        currency,
        allowNegative: allowNegative ? '1' : '0',
        title: isEdit ? 'Текущий баланс' : 'Начальный баланс',
      },
    });
  }, [balanceValue, currency, errorText, isEdit, registerBalancePicker, router, type]);

  const hasFormDiff =
    name.trim() !== initialSnapshot.name.trim() ||
    type !== initialSnapshot.type ||
    currency.trim().toUpperCase() !== initialSnapshot.currency.toUpperCase() ||
    balanceValue !== initialSnapshot.balance ||
    icon !== initialSnapshot.icon ||
    color.toUpperCase() !== initialSnapshot.color.toUpperCase();
  const hasChanges = !isEdit || hasFormDiff;
  const hasUnsavedChanges = !loading && hasFormDiff;

  const shouldPreventClose =
    hasUnsavedChanges && !allowCloseWithoutPrompt && !isNativeDismissing;
  shouldPreventCloseRef.current = shouldPreventClose;

  // Never enable `usePreventRemove` after UIKit has already started dismissing the modal sheet,
  // otherwise the route unmounts natively while remaining stuck in JS navigation state.
  useEffect(() => {
    const navs: TransitionAwareNavigator[] = [];
    const current = navigation as unknown as TransitionAwareNavigator | undefined;
    if (current) navs.push(current);
    const parent = current?.getParent?.();
    if (parent) navs.push(parent);
    const grandParent = parent?.getParent?.();
    if (grandParent) navs.push(grandParent);
    const greatGrandParent = grandParent?.getParent?.();
    if (greatGrandParent) navs.push(greatGrandParent);

    const unsubscribers: Array<() => void> = [];
    for (const nav of navs) {
      if (typeof nav.addListener !== 'function') continue;
      unsubscribers.push(
        nav.addListener('transitionStart', event => {
          if (event?.data?.closing && !shouldPreventCloseRef.current) {
            setIsNativeDismissing(true);
          }
        }),
      );
      unsubscribers.push(
        nav.addListener('transitionEnd', event => {
          if (event?.data?.closing === false) {
            setIsNativeDismissing(false);
          }
        }),
      );
      unsubscribers.push(
        nav.addListener('gestureCancel', () => {
          setIsNativeDismissing(false);
        }),
      );
    }

    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, [navigation]);

  const disableClosePrevention = usePreventRemove(
    shouldPreventClose,
    ({ repeat }) => {
      if (discardAlertOpenRef.current) return;
      discardAlertOpenRef.current = true;
      Alert.alert(
        'Закрыть без изменений?',
        'Внесённые изменения не будут сохранены.',
        [
          {
            text: 'Остаться',
            style: 'cancel',
            onPress: () => {
              discardAlertOpenRef.current = false;
            },
          },
          {
            text: 'Закрыть',
            style: 'destructive',
            onPress: () => {
              discardAlertOpenRef.current = false;
              setAllowCloseWithoutPrompt(true);
              repeat();
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            discardAlertOpenRef.current = false;
          },
        },
      );
    },
  );

  const handleSave = useCallback(async () => {
    const nameError = validateEntityName(name, 'Название счёта', 2, 50);
    if (nameError) {
      setErrorText(nameError);
      return;
    }

    if (!Number.isFinite(balanceValue)) {
      setErrorText('Введите корректную сумму баланса');
      return;
    }
    if (!isEdit && balanceValue < 0) {
      setErrorText('Начальный баланс не может быть отрицательным');
      return;
    }
    if (type === 'CASH' && balanceValue < 0) {
      setErrorText('Баланс наличного счёта не может быть отрицательным');
      return;
    }

    const normalizedCurrency = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      setErrorText('Выберите корректный код валюты');
      return;
    }

    setErrorText(null);
    setSaving(true);
    try {
      if (isEdit && editId) {
        const updated = await updateAccountMutation.mutateAsync({
          id: editId,
          payload: {
            name: name.trim(),
            balance: balanceValue,
            currency: normalizedCurrency,
            type,
            color,
            icon,
          },
        });
        const draftSync = {
          id: updated.id,
          name: updated.name,
          currency: updated.currency,
          icon: updated.icon ?? undefined,
          color: updated.color ?? undefined,
          balance: updated.balance,
        };
        if (draft.account?.id === updated.id) {
          setAccount(draftSync);
        }
        if (draft.targetAccount?.id === updated.id) {
          setTargetAccount(draftSync);
        }
        showToast({ message: 'Счёт обновлён', tone: 'success' });
      } else {
        await createAccountMutation.mutateAsync({
          name: name.trim(),
          balance: balanceValue,
          currency: normalizedCurrency,
          type,
          color,
          icon,
        });
        showToast({ message: 'Счёт создан', tone: 'success' });
      }
      setAllowCloseWithoutPrompt(true);
      disableClosePrevention();
      router.back();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Не удалось сохранить счёт';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    balanceValue,
    color,
    createAccountMutation,
    currency,
    disableClosePrevention,
    draft.account?.id,
    draft.targetAccount?.id,
    editId,
    icon,
    isEdit,
    name,
    router,
    setAccount,
    setTargetAccount,
    showToast,
    type,
    updateAccountMutation,
  ]);

  const handleDelete = useCallback(() => {
    if (!isEdit || !editId) return;
    Alert.alert(
      'Удалить счёт?',
      `Счёт «${name.trim() || 'без названия'}» будет удалён без возможности восстановления.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            setErrorText(null);
            try {
              await deleteAccountMutation.mutateAsync(editId);
              if (draft.account?.id === editId) {
                setAccount(undefined);
              }
              if (draft.targetAccount?.id === editId) {
                setTargetAccount(undefined);
              }
              showToast({ message: 'Счёт удалён', tone: 'success' });
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : 'Не удалось удалить счёт';
              Alert.alert('Ошибка удаления', msg);
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [
    deleteAccountMutation,
    disableClosePrevention,
    draft.account?.id,
    draft.targetAccount?.id,
    editId,
    isEdit,
    name,
    router,
    setAccount,
    setTargetAccount,
    showToast,
  ]);

  const currencySymbol = getCurrencySymbol(currency);
  const currencyName = getCurrencyName(currency);
  const currencyFlag = getCurrencyFlag(currency);
  const busy = saving || deleting;

  const canSave = !loading && !busy && name.trim().length > 0 && hasChanges;

  const screenTitle = isEdit ? 'Настройка счёта' : 'Настройте счёт';
  const topHeaderOffset =
    Platform.OS === 'ios' ? 16 : Math.max(insets.top, 8);
  const headerHeight = topHeaderOffset + NAV_ROW_HEIGHT;
  const heroTitlePaddingTop = headerHeight + LIST_TOP_GAP;
  const heroHeight = heroTitlePaddingTop + 41 + 10 + 44 + 14;
  const headerFeatherHeight = headerHeight + 36;
  const bodyScrollThreshold = Math.max(COMPACT_HEADER_END, heroHeight - headerHeight);
  const headerBackdropStart = Math.max(COMPACT_HEADER_START, bodyScrollThreshold - 28);
  const headerBackdropEnd = bodyScrollThreshold + 8;
  const bottomBarPaddingBottom = Math.max(insets.bottom + 14, 28);

  const [headerOverBody, setHeaderOverBody] = useState(false);
  const headerOverBodyRef = useRef(false);

  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      const next = value >= bodyScrollThreshold;
      if (next !== headerOverBodyRef.current) {
        headerOverBodyRef.current = next;
        setHeaderOverBody(next);
      }
    });
    return () => {
      scrollY.removeListener(id);
    };
  }, [bodyScrollThreshold, scrollY]);

  const activeHeaderTintColor =
    !modalPalette.isDark && headerOverBody ? modalPalette.textPrimary : '#FFFFFF';

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: activeHeaderTintColor,
        onClose: () => router.back(),
      }),
    [activeHeaderTintColor, router],
  );

  const rightDeleteHeader = useMemo(() => {
    if (Platform.OS === 'ios') {
      return {
        unstable_headerRightItems: () => [
          {
            type: 'button' as const,
            label: 'Удалить',
            icon: {
              type: 'sfSymbol' as const,
              name: 'trash' as const,
            },
            disabled: busy,
            onPress: handleDelete,
          },
        ],
      };
    }
    return {
      headerRight: () => (
        <Pressable
          onPress={handleDelete}
          disabled={busy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Удалить счёт"
          style={[styles.headerIconBtn, busy && styles.buttonBusy]}
        >
          <Ionicons name="trash-outline" size={22} color={activeHeaderTintColor} />
        </Pressable>
      ),
    };
  }, [activeHeaderTintColor, busy, handleDelete]);

  const heroTitleOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [1, 0],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const heroTitleScale = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [1, 0.94],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const heroTitleTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [0, -6],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const compactHeaderOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [COMPACT_HEADER_START, COMPACT_HEADER_END],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const compactHeaderTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [COMPACT_HEADER_START, COMPACT_HEADER_END],
        outputRange: [-10, 0],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const topBackdropOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [headerBackdropStart, headerBackdropEnd],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [headerBackdropEnd, headerBackdropStart, scrollY],
  );

  const compactTitleLightOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [headerBackdropStart, headerBackdropEnd],
        outputRange: [1, 0],
        extrapolate: 'clamp',
      }),
    [headerBackdropEnd, headerBackdropStart, scrollY],
  );

  const compactTitleDarkOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [headerBackdropStart, headerBackdropEnd],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [headerBackdropEnd, headerBackdropStart, scrollY],
  );

  const topHeaderBlurTint = modalPalette.isDark ? 'dark' : 'light';
  const topHeaderBlurBands = useMemo(
    () => [
      { key: 'hb1', height: Math.max(0, headerHeight - 24), intensity: 18 },
      { key: 'hb2', height: Math.max(0, headerHeight - 14), intensity: 15 },
      { key: 'hb3', height: Math.max(0, headerHeight - 5), intensity: 12 },
      { key: 'hb4', height: headerHeight + 2, intensity: 9 },
      { key: 'hb5', height: headerHeight + 9, intensity: 6 },
      { key: 'hb6', height: headerHeight + 15, intensity: 4 },
      { key: 'hb7', height: headerHeight + 20, intensity: 2 },
      { key: 'hb8', height: headerHeight + 24, intensity: 1 },
    ],
    [headerHeight],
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
  const androidHeaderVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      modalPalette.isDark
        ? [
            'rgba(28, 28, 30, 0.98)',
            'rgba(28, 28, 30, 0.94)',
            'rgba(28, 28, 30, 0.72)',
            'rgba(28, 28, 30, 0.34)',
            'rgba(28, 28, 30, 0.08)',
            'rgba(28, 28, 30, 0)',
          ]
        : [
            'rgba(247, 247, 247, 0.98)',
            'rgba(247, 247, 247, 0.94)',
            'rgba(247, 247, 247, 0.72)',
            'rgba(247, 247, 247, 0.34)',
            'rgba(247, 247, 247, 0.08)',
            'rgba(247, 247, 247, 0)',
          ],
    [modalPalette.isDark],
  );

  const heroActionBg = colors.isDark
    ? HERO_CONTROL_SURFACE.backgroundDark
    : HERO_CONTROL_SURFACE.backgroundLight;

  const isNameLabelFloated = isNameFocused || name.length > 0;
  const nameLabelProgress = useSharedValue(isNameLabelFloated ? 1 : 0);

  useEffect(() => {
    nameLabelProgress.value = withTiming(isNameLabelFloated ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [isNameLabelFloated, nameLabelProgress]);

  const nameLabelAnimatedStyle = useAnimatedStyle(() => ({
    top: interpolate(nameLabelProgress.value, [0, 1], [19, 9]),
    fontSize: interpolate(nameLabelProgress.value, [0, 1], [16, 12]),
    lineHeight: interpolate(nameLabelProgress.value, [0, 1], [22, 16]),
  }));

  const nameInputSurfaceBg = modalPalette.isDark
    ? modalPalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = modalPalette.isDark ? '#1C1C1E' : '#FFFFFF';

  const unselectedPillBg = modalPalette.isDark
    ? modalPalette.blockElevated
    : '#E6E6E6';
  const selectedPillBg = modalPalette.isDark ? '#FFFFFF' : '#1C1C1E';
  const unselectedPillText = modalPalette.textPrimary;
  const selectedPillText = modalPalette.isDark ? '#121417' : '#FFFFFF';
  const pressShadeBg = modalPalette.isDark
    ? 'rgba(0, 0, 0, 0.22)'
    : 'rgba(0, 0, 0, 0.10)';

  const ctaLabel = isEdit
    ? saving
      ? 'Сохраняем...'
      : deleting
        ? 'Удаляем...'
        : 'Сохранить'
    : saving
      ? 'Создаём...'
      : 'Создать счёт';
  const dockClearance = 60 + bottomBarPaddingBottom;
  const bottomBlurHeight = 38 + 12 + 54 + bottomBarPaddingBottom;
  const bottomSpacerAnimatedStyle = useAnimatedStyle(() => ({
    height: (1 - systemKeyboardProgress.value) * dockClearance,
  }));

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle="light-content" />
      <Stack.Screen
        options={{
          title: '',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: activeHeaderTintColor,
          ...headerButtons,
          ...(isEdit ? rightDeleteHeader : {}),
        }}
      />

      <AccountHeroBackdrop
        scrollY={scrollY}
        color={color}
        height={HERO_BACKDROP_HEIGHT}
        fadeDistance={420}
        minOpacity={0.22}
        animateShimmer
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={modalPalette.textSecondary} />
        </View>
      ) : (
        <View style={styles.flex}>
          <RNAnimated.ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustKeyboardInsets
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            indicatorStyle={modalPalette.isDark ? 'white' : 'black'}
            scrollIndicatorInsets={{ top: headerHeight, bottom: dockClearance }}
            alwaysBounceVertical
            bounces
            scrollEventThrottle={16}
            onScroll={RNAnimated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              { useNativeDriver: true },
            )}
          >
            {/* Hero gradient header */}
            <View style={[styles.heroContainer, { height: heroHeight }]}>

              <RNAnimated.View
                style={[
                  styles.heroTitleWrap,
                  {
                    paddingTop: heroTitlePaddingTop,
                    opacity: heroTitleOpacity,
                    transform: [
                      { scale: heroTitleScale },
                      { translateY: heroTitleTranslateY },
                    ],
                  },
                ]}
              >
                <Text
                  style={styles.heroTitle}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {screenTitle}
                </Text>
              </RNAnimated.View>

              <View style={styles.paletteAnchor}>
                <HeroCircleActionButton
                  onPress={handleOpenIconPicker}
                  accessibilityLabel="Выбрать иконку счёта"
                  backgroundColor={heroActionBg}
                >
                  <CategoryIcon
                    name={icon}
                    color={HERO_CONTROL_SURFACE.foreground}
                    backgroundColor="transparent"
                    fallbackColor="transparent"
                    size={34}
                  />
                </HeroCircleActionButton>

                <HeroCircleActionButton
                  onPress={handleOpenColorPicker}
                  accessibilityLabel="Выбрать цвет счёта"
                  backgroundColor={heroActionBg}
                >
                  <Ionicons
                    name="color-palette"
                    size={20}
                    color={HERO_CONTROL_SURFACE.foreground}
                  />
                </HeroCircleActionButton>
              </View>
            </View>

            {/* Form body */}
            <View
              style={[
                styles.bodySection,
                {
                  backgroundColor: modalPalette.background,
                  paddingBottom: 16 + androidKeyboardHeight,
                },
              ]}
            >
              {/* Name input card */}
              <Pressable
                onPress={() => {
                  if (!busy) nameInputRef.current?.focus();
                }}
                style={[
                  styles.nameCard,
                  { backgroundColor: nameInputSurfaceBg },
                ]}
              >
                <View style={styles.nameFieldCol}>
                  <Animated.Text
                    pointerEvents="none"
                    numberOfLines={1}
                    style={[
                      styles.nameFloatingLabel,
                      { color: modalPalette.textSecondary },
                      nameLabelAnimatedStyle,
                    ]}
                  >
                    Название счёта
                  </Animated.Text>
                  <TextInput
                    ref={nameInputRef}
                    value={name}
                    onChangeText={val => {
                      dirtyFieldsRef.current.name = true;
                      setName(val);
                      if (errorText) setErrorText(null);
                    }}
                    onFocus={() => setIsNameFocused(true)}
                    onBlur={() => setIsNameFocused(false)}
                    maxLength={50}
                    returnKeyType="done"
                    editable={!busy}
                    accessibilityLabel="Название счёта"
                    style={[
                      styles.nameInput,
                      { color: modalPalette.textPrimary },
                    ]}
                  />
                </View>

                {name.length > 0 && !busy ? (
                  <Pressable
                    onPress={() => {
                      dirtyFieldsRef.current.name = true;
                      setName('');
                      if (errorText) setErrorText(null);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Очистить название"
                    style={[
                      styles.clearBtn,
                      { backgroundColor: clearBtnBg },
                    ]}
                  >
                    <Ionicons name="close" size={14} color={clearIconColor} />
                  </Pressable>
                ) : null}
              </Pressable>

              {/* Currency section */}
              <Text
                style={[
                  styles.sectionTitle,
                  { color: modalPalette.textPrimary },
                ]}
              >
                Валюта
              </Text>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={handleOpenCurrencyPicker}
                accessibilityRole="button"
                accessibilityLabel={`Валюта: ${currency}, ${currencyName}. Нажмите, чтобы изменить`}
                style={[
                  styles.infoCard,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.infoIconCircle,
                    { backgroundColor: colors.iconSurface },
                  ]}
                >
                  {currencyFlag ? (
                    <Text style={styles.currencyFlagEmoji}>{currencyFlag}</Text>
                  ) : (
                    <Text
                      style={[
                        styles.currencyFallbackSymbol,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      {currencySymbol}
                    </Text>
                  )}
                </View>

                <View style={styles.infoTextCol}>
                  <Text
                    style={[
                      styles.infoTitle,
                      { color: modalPalette.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {currency}
                  </Text>
                  <Text
                    style={[
                      styles.infoSubtitle,
                      { color: modalPalette.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {currencyName}
                  </Text>
                </View>

                <View
                  style={[
                    styles.changePill,
                    { backgroundColor: unselectedPillBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.changePillText,
                      { color: modalPalette.textPrimary },
                    ]}
                  >
                    Изменить
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Balance section */}
              <Text
                style={[
                  styles.sectionTitle,
                  styles.sectionTitleSpacing,
                  { color: modalPalette.textPrimary },
                ]}
              >
                {isEdit ? 'Текущий баланс' : 'Начальный баланс'}
              </Text>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={handleOpenBalanceInput}
                accessibilityRole="button"
                accessibilityLabel={`${isEdit ? 'Текущий баланс' : 'Начальный баланс'}: ${formatBalanceDisplay(balanceValue, currency)}. Нажмите, чтобы изменить`}
                style={[
                  styles.infoCard,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.infoIconCircle,
                    { backgroundColor: colors.iconSurface },
                  ]}
                >
                  <Ionicons
                    name="wallet-outline"
                    size={20}
                    color={modalPalette.textPrimary}
                  />
                </View>

                <View style={styles.infoTextCol}>
                  <Text
                    style={[
                      styles.infoBalanceValue,
                      { color: modalPalette.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {formatBalanceDisplay(balanceValue, currency)}
                  </Text>
                  <Text
                    style={[
                      styles.infoSubtitle,
                      { color: modalPalette.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {isEdit
                      ? 'Текущий остаток на счёте'
                      : 'Стартовая сумма на счёте'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.changePill,
                    { backgroundColor: unselectedPillBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.changePillText,
                      { color: modalPalette.textPrimary },
                    ]}
                  >
                    Изменить
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Account type section */}
              <Text
                style={[
                  styles.sectionTitle,
                  styles.sectionTitleSpacing,
                  { color: modalPalette.textPrimary },
                ]}
              >
                Тип счёта
              </Text>
              <View style={styles.typeActionsGrid}>
                {ACCOUNT_TYPE_OPTIONS.map(opt => {
                  const selected = opt.value === type;
                  const pillBg = selected ? selectedPillBg : unselectedPillBg;
                  const pillTextColor = selected
                    ? selectedPillText
                    : unselectedPillText;
                  return (
                    <AccountTypePillButton
                      key={opt.value}
                      label={opt.label}
                      icon={renderAccountTypeIcon(opt.value, pillTextColor)}
                      textColor={pillTextColor}
                      backgroundColor={pillBg}
                      pressShadeBg={pressShadeBg}
                      selected={selected}
                      disabled={busy}
                      onPress={() => handleSelectType(opt.value)}
                    />
                  );
                })}
              </View>

              {errorText ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {errorText}
                </Text>
              ) : null}

              <Animated.View style={bottomSpacerAnimatedStyle} />
            </View>
          </RNAnimated.ScrollView>

          {/* Progressive frosted top header backdrop */}
          <RNAnimated.View
            pointerEvents="none"
            style={[
              styles.topHeaderOverlay,
              {
                height: headerFeatherHeight,
                opacity: topBackdropOpacity,
              },
            ]}
          >
            {Platform.OS === 'ios' ? (
              <>
                {topHeaderBlurBands.map(band => (
                  <BlurView
                    key={band.key}
                    intensity={band.intensity}
                    tint={topHeaderBlurTint}
                    pointerEvents="none"
                    style={[styles.topHeaderBlurFill, { height: band.height }]}
                  />
                ))}
                <LinearGradient
                  pointerEvents="none"
                  colors={topHeaderVeilColors}
                  locations={[0, 0.32, 0.50, 0.64, 0.76, 0.86, 0.94, 1]}
                  style={[styles.topHeaderBlurFill, { height: headerFeatherHeight }]}
                />
              </>
            ) : (
              <LinearGradient
                pointerEvents="none"
                colors={androidHeaderVeilColors}
                locations={[0, 0.45, 0.66, 0.80, 0.91, 1]}
                style={[styles.topHeaderBlurFill, { height: headerFeatherHeight }]}
              />
            )}
          </RNAnimated.View>

          {/* Compact centered header title revealed on scroll */}
          <RNAnimated.View
            pointerEvents="none"
            style={[
              styles.compactHeaderOverlay,
              {
                paddingTop: topHeaderOffset,
                height: headerHeight,
                opacity: compactHeaderOpacity,
                transform: [{ translateY: compactHeaderTranslateY }],
              },
            ]}
          >
            {modalPalette.isDark ? (
              <Text
                style={[styles.compactTitle, { color: '#FFFFFF' }]}
                numberOfLines={1}
              >
                {screenTitle}
              </Text>
            ) : (
              <View style={styles.compactTitleStack}>
                <RNAnimated.Text
                  style={[
                    styles.compactTitle,
                    { color: '#FFFFFF', opacity: compactTitleLightOpacity },
                  ]}
                  numberOfLines={1}
                >
                  {screenTitle}
                </RNAnimated.Text>
                <RNAnimated.Text
                  style={[
                    styles.compactTitle,
                    styles.compactTitleDarkLayer,
                    {
                      color: modalPalette.textPrimary,
                      opacity: compactTitleDarkOpacity,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {screenTitle}
                </RNAnimated.Text>
              </View>
            )}
          </RNAnimated.View>

          {/* Bottom pinned CTA */}
          <View
            pointerEvents={isSystemKeyboardVisible ? 'none' : 'box-none'}
            style={[
              styles.bottomDock,
              { paddingBottom: bottomBarPaddingBottom },
            ]}
          >
            <BottomFeatheredBlur height={bottomBlurHeight} />
            <ModalPrimaryButton
              label={ctaLabel}
              onPress={handleSave}
              disabled={!canSave}
              accessibilityLabel={ctaLabel}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroContainer: {
    width: '100%',
    paddingHorizontal: 16,
    position: 'relative',
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  heroTitleWrap: {
    transformOrigin: 'left center',
  },
  heroTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
    color: '#FFFFFF',
  },
  topHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topHeaderBlurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compactHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 11,
    paddingHorizontal: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitleStack: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  compactTitleDarkLayer: {
    position: 'absolute',
  },
  paletteAnchor: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroCircleButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bodySection: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  nameCard: {
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  nameFieldCol: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  nameFloatingLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontFamily: APP_FONT_FAMILY,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  nameInput: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    height: 60,
    paddingTop: 22,
    paddingBottom: 6,
    margin: 0,
  },
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  typeActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  typePillOuter: {
    width: '48.8%',
    marginBottom: 10,
    borderRadius: 22,
  },
  typeActionPill: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  actionPillShade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 22,
  },
  typeActionIcon: {
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  typeActionText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    letterSpacing: -0.2,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.35,
    marginBottom: 10,
  },
  sectionTitleSpacing: {
    marginTop: 18,
  },
  infoCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  currencyFlagEmoji: {
    fontSize: 22,
    lineHeight: 26,
  },
  currencyFallbackSymbol: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600',
  },
  infoTextCol: {
    flex: 1,
    minWidth: 0,
    marginRight: 10,
  },
  infoTitle: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  infoBalanceValue: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
    fontVariant: ['tabular-nums'],
  },
  infoSubtitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginTop: 2,
  },
  changePill: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePillText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    letterSpacing: -0.2,
  },
  errorText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  buttonBusy: {
    opacity: 0.6,
  },
  pressedFallback: {
    opacity: 0.78,
  },
});
