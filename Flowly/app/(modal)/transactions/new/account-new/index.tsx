import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button as SwiftUIButton,
  Capsule,
  HStack,
  Host,
  Image as SwiftUIImage,
  Menu,
  Text as SwiftUIText,
  Toggle,
} from '@expo/ui/swift-ui';
import {
  contentShape,
  font,
  foregroundStyle,
  frame,
  opacity,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'sf-symbols-typescript';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPE_OPTIONS,
  getCategoryColorLabel,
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
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  createModalHeaderButtons,
  CrudFormSkeleton,
  ModalPrimaryButton,
} from '@/shared/ui';
import type { AccountResponse, AccountType } from '@/types/account';
import {
  DEFAULT_MAIN_CURRENCY,
  getCurrencyName,
  getCurrencySymbol,
} from '@/utils/currency';

const DEFAULT_ACCOUNT_COLOR = '#22252A';

const ACCOUNT_TYPE_SF_SYMBOLS: Record<AccountType, SFSymbol> = {
  CARD: 'creditcard',
  REGULAR: 'wallet.pass',
  CASH: 'banknote',
  SAVINGS: 'building.columns',
  CRYPTO: 'bitcoinsign.circle',
  INVESTMENT: 'chart.line.uptrend.xyaxis',
};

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
      return <Ionicons name="card" size={20} color={color} />;
    case 'REGULAR':
      return <Ionicons name="wallet" size={20} color={color} />;
    case 'CASH':
      return <Ionicons name="cash" size={20} color={color} />;
    case 'SAVINGS':
      return <FontAwesome6 name="piggy-bank" size={17} color={color} />;
    case 'CRYPTO':
      return <FontAwesome6 name="bitcoin-sign" size={17} color={color} />;
    case 'INVESTMENT':
      return <Ionicons name="trending-up" size={20} color={color} />;
  }
}

function resolveAccountHeroColors(
  rawColor: string,
  isDark: boolean,
  fallbackIconColor: string,
): { circleBg: string; iconColor: string } {
  const normalized = rawColor.trim().toUpperCase();
  if (normalized === DEFAULT_ACCOUNT_COLOR && isDark) {
    return {
      circleBg: 'rgba(255, 255, 255, 0.12)',
      iconColor: fallbackIconColor,
    };
  }
  if (/^#[0-9A-F]{6}$/.test(normalized)) {
    return {
      circleBg: `${normalized}${isDark ? '26' : '1C'}`,
      iconColor: normalized,
    };
  }
  return {
    circleBg: isDark ? 'rgba(255, 255, 255, 0.10)' : '#EAECEF',
    iconColor: fallbackIconColor,
  };
}

interface FloatingTextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  editable?: boolean;
  maxLength?: number;
  surfaceBg: string;
  textColor: string;
  labelColor: string;
  clearBtnBg: string;
  clearIconColor: string;
  isDark: boolean;
}

const FloatingTextField = memo(function FloatingTextFieldInner({
  label,
  value,
  onChangeText,
  editable = true,
  maxLength,
  surfaceBg,
  textColor,
  labelColor,
  clearBtnBg,
  clearIconColor,
  isDark,
}: FloatingTextFieldProps) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);

  const isFloated = !editable || focused || value.length > 0;
  const labelProgress = useSharedValue(isFloated ? 1 : 0);

  useEffect(() => {
    labelProgress.value = withTiming(isFloated ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [isFloated, labelProgress]);

  const labelAnimatedStyle = useAnimatedStyle(() => ({
    top: interpolate(labelProgress.value, [0, 1], [19, 9]),
    fontSize: interpolate(labelProgress.value, [0, 1], [16, 12]),
    lineHeight: interpolate(labelProgress.value, [0, 1], [22, 16]),
  }));

  return (
    <Pressable
      onPress={() => {
        if (editable) inputRef.current?.focus();
      }}
      style={[styles.fieldCard, { backgroundColor: surfaceBg }]}
    >
      <View style={styles.fieldCol}>
        <Animated.Text
          pointerEvents="none"
          numberOfLines={1}
          style={[
            styles.floatingLabel,
            { color: labelColor },
            labelAnimatedStyle,
          ]}
        >
          {label}
        </Animated.Text>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={editable}
          maxLength={maxLength}
          returnKeyType="done"
          autoCapitalize="sentences"
          autoCorrect={false}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          accessibilityLabel={label}
          style={[styles.fieldInput, { color: textColor }]}
        />
      </View>

      {editable && value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Очистить ${label.toLowerCase()}`}
          style={[styles.clearBtn, { backgroundColor: clearBtnBg }]}
        >
          <Ionicons name="close" size={14} color={clearIconColor} />
        </Pressable>
      ) : null}
    </Pressable>
  );
});

export default function AccountFormModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { mainCurrency } = useMainCurrency();
  const { draft, setAccount, setTargetAccount } = useTransactionDraft();

  const registerAppearancePicker = usePickerSessionStore(
    s => s.registerAppearancePicker,
  );
  const registerCurrencyPicker = usePickerSessionStore(
    s => s.registerCurrencyPicker,
  );
  const registerBalancePicker = usePickerSessionStore(
    s => s.registerBalancePicker,
  );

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
    typeof cachedAccount?.balance === 'number' &&
    Number.isFinite(cachedAccount.balance)
      ? Math.round(cachedAccount.balance * 100) / 100
      : 0;

  const [loading, setLoading] = useState(isEdit && !cachedAccount);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
          const msg =
            e instanceof Error ? e.message : 'Не удалось загрузить счёт.';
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
      void Haptics.selectionAsync().catch(() => {});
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

  const handleAndroidTypePress = useCallback(() => {
    Alert.alert(
      'Тип счёта',
      undefined,
      [
        ...ACCOUNT_TYPE_OPTIONS.map(opt => ({
          text: opt.value === type ? `✓ ${opt.label}` : opt.label,
          onPress: () => handleSelectType(opt.value),
        })),
        { text: 'Отмена', style: 'cancel' as const },
      ],
      {
        cancelable: true,
        userInterfaceStyle: modalPalette.isDark ? 'dark' : 'light',
      },
    );
  }, [handleSelectType, modalPalette.isDark, type]);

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

  const handleResetToDefaultColor = useCallback(() => {
    dirtyFieldsRef.current.color = true;
    setColor(DEFAULT_ACCOUNT_COLOR);
  }, []);

  const handleAndroidHeroPress = useCallback(() => {
    const buttons: Array<{
      text: string;
      style?: 'default' | 'cancel' | 'destructive';
      onPress?: () => void;
    }> = [
      { text: 'Выбрать иконку', onPress: handleOpenIconPicker },
      { text: 'Выбрать цвет', onPress: handleOpenColorPicker },
    ];
    if (color.trim().toUpperCase() !== DEFAULT_ACCOUNT_COLOR) {
      buttons.push({
        text: 'Стандартный цвет',
        onPress: handleResetToDefaultColor,
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });

    Alert.alert('Оформление счёта', undefined, buttons, {
      cancelable: true,
      userInterfaceStyle: modalPalette.isDark ? 'dark' : 'light',
    });
  }, [
    color,
    handleOpenColorPicker,
    handleOpenIconPicker,
    handleResetToDefaultColor,
    modalPalette.isDark,
  ]);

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
  }, [
    balanceValue,
    currency,
    errorText,
    isEdit,
    registerBalancePicker,
    router,
    type,
  ]);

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
      } else {
        await createAccountMutation.mutateAsync({
          name: name.trim(),
          balance: balanceValue,
          currency: normalizedCurrency,
          type,
          color,
          icon,
        });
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
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось удалить счёт';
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
  ]);

  const currencySymbol = getCurrencySymbol(currency);
  const currencyName = getCurrencyName(currency);
  const busy = saving || deleting;
  const canSave = !loading && !busy && name.trim().length > 0 && hasChanges;

  const { circleBg: heroCircleBg, iconColor: resolvedIconColor } =
    resolveAccountHeroColors(color, modalPalette.isDark, colors.iconPrimary);

  const inputSurfaceBg = modalPalette.isDark
    ? modalPalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = modalPalette.isDark ? '#1C1C1E' : '#FFFFFF';
  const colorDotBorder = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(15, 23, 42, 0.16)';
  const underlineDefaultColor = colors.isDark
    ? 'rgba(255, 255, 255, 0.42)'
    : 'rgba(15, 23, 42, 0.45)';

  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(54 + bottomBarPaddingBottom - insets.bottom + 14, 72)
      : 54 + bottomBarPaddingBottom + 14;
  const ctaLabel = isEdit
    ? saving
      ? 'Сохраняем...'
      : deleting
        ? 'Удаляем...'
        : 'Сохранить счёт'
    : saving
      ? 'Создаём...'
      : 'Создать счёт';

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: () => router.back(),
      }),
    [modalPalette.textPrimary, router],
  );

  return (
    <View
      style={[styles.container, { backgroundColor: modalPalette.background }]}
    >
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: isEdit ? 'Счёт' : 'Новый счёт',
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

      {loading ? (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
              paddingBottom: Math.max(insets.bottom + 24, 36),
            },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <CrudFormSkeleton variant="category" />
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.content,
              {
                paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
                paddingBottom: scrollBottomPadding,
              },
            ]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode={
              Platform.OS === 'ios' ? 'interactive' : 'on-drag'
            }
            keyboardShouldPersistTaps="handled"
            indicatorStyle={colors.isDark ? 'white' : 'black'}
          >
            {/* Hero account emblem */}
            <View style={styles.heroSection}>
              <View style={styles.heroHost}>
                <View
                  style={[
                    styles.heroCircle,
                    { backgroundColor: heroCircleBg },
                  ]}
                >
                  <CategoryIcon
                    name={icon}
                    color={resolvedIconColor}
                    backgroundColor="transparent"
                    fallbackColor="transparent"
                    size={56}
                  />
                </View>

                <View
                  pointerEvents="none"
                  style={[
                    styles.heroBadge,
                    {
                      backgroundColor: modalPalette.isDark
                        ? '#FFFFFF'
                        : '#1C1C1E',
                      borderColor: modalPalette.background,
                    },
                  ]}
                >
                  <Ionicons
                    name="pencil"
                    size={14}
                    color={modalPalette.isDark ? '#1C1C1E' : '#FFFFFF'}
                  />
                </View>

                {Platform.OS === 'ios' ? (
                  <Host
                    colorScheme={colors.isDark ? 'dark' : 'light'}
                    ignoreSafeArea="all"
                    style={StyleSheet.absoluteFill}
                  >
                    <Menu
                      label={
                        <Capsule
                          modifiers={[
                            frame({ maxWidth: Infinity, maxHeight: Infinity }),
                            opacity(0.01),
                            contentShape(shapes.capsule()),
                          ]}
                        />
                      }
                    >
                      <SwiftUIButton
                        label="Выбрать иконку"
                        systemImage="square.grid.2x2"
                        onPress={handleOpenIconPicker}
                      />
                      <SwiftUIButton
                        label="Выбрать цвет"
                        systemImage="paintpalette"
                        onPress={handleOpenColorPicker}
                      />
                      {color.trim().toUpperCase() !== DEFAULT_ACCOUNT_COLOR ? (
                        <SwiftUIButton
                          label="Стандартный цвет"
                          systemImage="arrow.counterclockwise"
                          onPress={handleResetToDefaultColor}
                        />
                      ) : null}
                    </Menu>
                  </Host>
                ) : (
                  <Pressable
                    onPress={handleAndroidHeroPress}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Изменить оформление счёта"
                    style={StyleSheet.absoluteFill}
                  />
                )}
              </View>
            </View>

            <View style={styles.formStack}>
              {/* Floating label name input */}
              <View style={styles.fieldBlock}>
                <FloatingTextField
                  label="Название счёта"
                  value={name}
                  onChangeText={val => {
                    dirtyFieldsRef.current.name = true;
                    setName(val);
                    if (errorText) setErrorText(null);
                  }}
                  editable={!busy}
                  maxLength={50}
                  surfaceBg={inputSurfaceBg}
                  textColor={modalPalette.textPrimary}
                  labelColor={modalPalette.textSecondary}
                  clearBtnBg={clearBtnBg}
                  clearIconColor={clearIconColor}
                  isDark={colors.isDark}
                />
                {errorText ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {errorText}
                  </Text>
                ) : null}
              </View>

              {/* Card 1: Balance (standalone) */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                <Pressable
                  onPress={handleOpenBalanceInput}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${isEdit ? 'Текущий баланс' : 'Начальный баланс'}: ${formatBalanceDisplay(balanceValue, currency)}`}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="wallet-outline"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      {isEdit ? 'Текущий баланс' : 'Начальный баланс'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      {isEdit
                        ? 'Текущий остаток на счёте'
                        : 'Стартовая сумма на счёте'}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <View
                      style={[
                        styles.valueUnderlineWrap,
                        { borderBottomColor: underlineDefaultColor },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.65}
                        style={[
                          styles.balanceValue,
                          { color: modalPalette.textPrimary },
                        ]}
                      >
                        {formatBalanceDisplay(balanceValue, currency)}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </View>

              {/* Card 2: Currency & Account type */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                {/* Row 1: Currency */}
                <Pressable
                  onPress={handleOpenCurrencyPicker}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Валюта: ${currency}, ${currencyName}`}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="globe-outline"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Валюта
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      {`${currency} · ${currencyName}`}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <CountryFlagIcon
                      currencyCode={currency}
                      size={34}
                      backgroundColor={colors.iconSurface}
                      fallbackText={currencySymbol}
                      fallbackTextStyle={[
                        styles.currencyFallbackSymbol,
                        { color: modalPalette.textPrimary },
                      ]}
                    />
                  </View>
                </Pressable>

                {/* Row 2: Account type */}
                <View style={styles.row}>
                  <View style={styles.rowIconSlot}>
                    {renderAccountTypeIcon(type, modalPalette.textPrimary)}
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Тип счёта
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      Категория учёта счёта
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    {Platform.OS === 'ios' ? (
                      <Host
                        matchContents
                        alignment="trailing"
                        colorScheme={colors.isDark ? 'dark' : 'light'}
                        ignoreSafeArea="all"
                      >
                        <Menu
                          label={
                            <HStack spacing={4} alignment="center">
                              <SwiftUIText
                                modifiers={[
                                  font({ size: 16, weight: 'medium' }),
                                  foregroundStyle(modalPalette.textPrimary),
                                ]}
                              >
                                {ACCOUNT_TYPE_LABELS[type]}
                              </SwiftUIText>
                              <SwiftUIImage
                                systemName="chevron.up.chevron.down"
                                size={12}
                                color={modalPalette.textPrimary}
                              />
                            </HStack>
                          }
                        >
                          {ACCOUNT_TYPE_OPTIONS.map(opt => (
                            <Toggle
                              key={opt.value}
                              label={opt.label}
                              systemImage={ACCOUNT_TYPE_SF_SYMBOLS[opt.value]}
                              isOn={opt.value === type}
                              onIsOnChange={() => handleSelectType(opt.value)}
                            />
                          ))}
                        </Menu>
                      </Host>
                    ) : (
                      <Pressable
                        onPress={handleAndroidTypePress}
                        disabled={busy}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Тип счёта: ${ACCOUNT_TYPE_LABELS[type]}`}
                        style={({ pressed }) => [
                          styles.typeValueWrap,
                          pressed && styles.rowPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.typeValueText,
                            { color: modalPalette.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {ACCOUNT_TYPE_LABELS[type]}
                        </Text>
                        <Ionicons
                          name="chevron-expand"
                          size={16}
                          color={modalPalette.textPrimary}
                        />
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>

              {/* Card 3: Appearance */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                <Pressable
                  onPress={handleOpenIconPicker}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Иконка"
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="shapes"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Иконка
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      Настроить значок счёта
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <View
                      style={[
                        styles.iconPreviewCircle,
                        { backgroundColor: heroCircleBg },
                      ]}
                    >
                      <CategoryIcon
                        name={icon}
                        color={resolvedIconColor}
                        backgroundColor="transparent"
                        fallbackColor="transparent"
                        size={28}
                      />
                    </View>
                  </View>
                </Pressable>

                <Pressable
                  onPress={handleOpenColorPicker}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Цвет"
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="color-palette"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Цвет
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      {getCategoryColorLabel(color)}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <View
                      style={[
                        styles.colorPreviewDot,
                        {
                          backgroundColor: color,
                          borderColor: colorDotBorder,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              </View>

              {/* Card 3: Delete action (edit mode) */}
              {isEdit ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: modalPalette.block,
                      borderColor: modalPalette.blockBorder,
                    },
                  ]}
                >
                  <Pressable
                    onPress={handleDelete}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Удалить счёт"
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.rowPressed,
                      busy && styles.rowDisabled,
                    ]}
                  >
                    <View style={styles.rowIconSlot}>
                      <Ionicons
                        name="trash-outline"
                        size={20}
                        color={colors.danger}
                      />
                    </View>
                    <View style={styles.rowTextCol}>
                      <Text
                        style={[styles.rowTitle, { color: colors.danger }]}
                      >
                        Удалить счёт
                      </Text>
                      <Text
                        style={[
                          styles.rowSubtitle,
                          { color: modalPalette.textSecondary },
                        ]}
                      >
                        Счёт будет удалён без возможности восстановления
                      </Text>
                    </View>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {!loading ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.bottomBar,
            { paddingBottom: bottomBarPaddingBottom },
          ]}
        >
          <BottomFeatheredBlur
            height={bottomBlurHeight}
            bottomOffset={-bottomBarPaddingBottom}
          />
          <ModalPrimaryButton
            label={ctaLabel}
            onPress={() => {
              void handleSave();
            }}
            disabled={!canSave}
            loading={saving}
            accessibilityLabel={ctaLabel}
          />
        </View>
      ) : null}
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
  content: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  heroSection: {
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 22,
  },
  heroHost: {
    width: 100,
    height: 100,
    position: 'relative',
  },
  heroCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formStack: {
    gap: 14,
  },
  fieldBlock: {
    gap: 6,
  },
  errorText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    paddingHorizontal: 16,
  },
  fieldCard: {
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  fieldCol: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  floatingLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontFamily: APP_FONT_FAMILY,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  fieldInput: {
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
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
    position: 'relative',
  },
  rowPressed: {
    opacity: 0.78,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    flexShrink: 0,
  },
  typeValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingLeft: 8,
  },
  typeValueText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  currencyFallbackSymbol: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
  },
  valueUnderlineWrap: {
    maxWidth: 148,
    paddingBottom: 2,
    borderBottomWidth: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  balanceValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  iconPreviewCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorPreviewDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
});
