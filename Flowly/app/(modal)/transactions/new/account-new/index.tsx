import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  CrudColorDot,
  CrudGroupedCard,
  CrudHelperText,
  CrudPreviewSlot,
  CrudRow,
  CrudSectionHeader,
} from '@/components/crud/CrudFormParts';
import {
  ACCOUNT_TYPE_OPTIONS,
  ENTITY_COLORS,
  validateEntityName,
} from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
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
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import { createModalHeaderButtons, useToast } from '@/shared/ui';
import type { AccountResponse, AccountType } from '@/types/account';
import { DEFAULT_MAIN_CURRENCY, getCurrencySymbol } from '@/utils/currency';

function parseBalanceInput(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return 0;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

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

export default function AccountFormModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { mainCurrency } = useMainCurrency();
  const { draft, setAccount, setTargetAccount } = useTransactionDraft();
  const { showToast } = useToast();

  const registerAppearancePicker = usePickerSessionStore(s => s.registerAppearancePicker);
  const registerCurrencyPicker = usePickerSessionStore(s => s.registerCurrencyPicker);

  const editId =
    typeof params.id === 'string' && params.id.trim()
      ? Number(params.id)
      : null;
  const isEdit = editId !== null && Number.isFinite(editId) && editId > 0;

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
      ? cachedAccount.balance
      : 0;

  const [loading, setLoading] = useState(isEdit && !cachedAccount);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState(cachedAccount?.name || '');
  const [type, setType] = useState<AccountType>(cachedAccount?.type || 'CARD');
  const [currency, setCurrency] = useState<string>(
    (cachedAccount?.currency || defaultCurrency).toUpperCase(),
  );
  const [balanceText, setBalanceText] = useState(String(initialBalanceNum));
  const [icon, setIcon] = useState<string>(cachedAccount?.icon || 'wallet');
  const [color, setColor] = useState<string>(cachedAccount?.color || ENTITY_COLORS[5]);
  const [initialSnapshot, setInitialSnapshot] = useState<AccountFormSnapshot>({
    name: cachedAccount?.name || '',
    type: cachedAccount?.type || 'CARD',
    currency: (cachedAccount?.currency || defaultCurrency).toUpperCase(),
    balance: initialBalanceNum,
    icon: cachedAccount?.icon || 'wallet',
    color: cachedAccount?.color || ENTITY_COLORS[5],
  });
  const [errorText, setErrorText] = useState<string | null>(null);
  const userPickedIconRef = useRef(Boolean(cachedAccount));
  const dirtyFieldsRef = useRef<DirtyFields>({
    name: false,
    type: false,
    currency: false,
    balance: false,
    icon: false,
    color: false,
  });

  useEffect(() => {
    if (!isEdit || !editId) return;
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
            ? account.balance
            : 0;
        const nextIcon = account.icon || 'wallet';
        const nextColor = account.color || ENTITY_COLORS[5];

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
        if (!dirty.balance) setBalanceText(String(nextBalance));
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
      dirtyFieldsRef.current.type = true;
      setType(nextType);
      if (!isEdit && !userPickedIconRef.current) {
        const match = ACCOUNT_TYPE_OPTIONS.find(opt => opt.value === nextType);
        if (match) {
          setIcon(match.defaultIcon);
        }
      }
    },
    [isEdit],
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
      pathname: '/transactions/new/appearance-picker',
      params: {
        sessionId,
        mode: 'color',
        entity: 'account',
        selectedIcon: icon,
        selectedColor: color,
      },
    });
  }, [color, icon, registerAppearancePicker, router]);

  const handleOpenCurrencyPicker = useCallback(() => {
    const sessionId = registerCurrencyPicker(pickedCode => {
      dirtyFieldsRef.current.currency = true;
      setCurrency(pickedCode.toUpperCase());
    });
    router.push({
      pathname: '/transactions/new/currency-picker',
      params: {
        sessionId,
        selected: currency,
      },
    });
  }, [currency, registerCurrencyPicker, router]);

  const handleSave = useCallback(async () => {
    const nameError = validateEntityName(name, 'Название счёта', 2, 50);
    if (nameError) {
      setErrorText(nameError);
      return;
    }

    const parsedBalance = parseBalanceInput(balanceText);
    if (parsedBalance === null) {
      setErrorText('Введите корректную сумму остатка (до 2 знаков после запятой)');
      return;
    }
    if (!isEdit && parsedBalance < 0) {
      setErrorText('Начальный остаток не может быть отрицательным');
      return;
    }
    if (type === 'CASH' && parsedBalance < 0) {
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
            balance: parsedBalance,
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
          balance: parsedBalance,
          currency: normalizedCurrency,
          type,
          color,
          icon,
        });
        showToast({ message: 'Счёт создан', tone: 'success' });
      }
      router.back();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Не удалось сохранить счёт';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    balanceText,
    color,
    createAccountMutation,
    currency,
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

  const accentColor = colors.income;
  const currencySymbol = getCurrencySymbol(currency);
  const parsedCurrentBalance = parseBalanceInput(balanceText);
  const hasChanges =
    !isEdit ||
    name.trim() !== initialSnapshot.name.trim() ||
    type !== initialSnapshot.type ||
    currency.trim().toUpperCase() !== initialSnapshot.currency.toUpperCase() ||
    parsedCurrentBalance !== initialSnapshot.balance ||
    icon !== initialSnapshot.icon ||
    color.toUpperCase() !== initialSnapshot.color.toUpperCase();
  const canSave = !loading && !saving && !deleting && name.trim().length > 0 && hasChanges;

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onSave: () => {
          handleSave();
        },
        saveDisabled: !canSave,
        saveLoading: saving,
        saveAccentColor: accentColor,
      }),
    [accentColor, canSave, colors.textMain, handleSave, router, saving],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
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

      {isEdit && !loading && Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="bottom">
          <Stack.Toolbar.Button
            icon="trash"
            accessibilityLabel="Удалить счёт"
            tintColor={colors.textMain}
            disabled={saving || deleting}
            onPress={handleDelete}
          />
          <Stack.Toolbar.Spacer />
        </Stack.Toolbar>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={modalPalette.textSecondary} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.content,
              isEdit && Platform.OS !== 'ios' && { paddingBottom: 88 + insets.bottom },
            ]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <CrudSectionHeader title="Название" />
            <CrudGroupedCard>
              <TextInput
                value={name}
                onChangeText={val => {
                  dirtyFieldsRef.current.name = true;
                  setName(val);
                  if (errorText) setErrorText(null);
                }}
                placeholder="Название"
                placeholderTextColor={modalPalette.textSecondary}
                maxLength={50}
                returnKeyType="done"
                editable={!saving && !deleting}
                style={[
                  styles.nameInput,
                  {
                    color: modalPalette.textPrimary,
                    borderBottomColor: colors.divider,
                  },
                ]}
              />
              <CrudRow
                label="Иконка"
                showDivider
                disabled={saving || deleting}
                onPress={handleOpenIconPicker}
                right={
                  <CrudPreviewSlot>
                    <CategoryIcon
                      name={icon}
                      color={color}
                      backgroundColor="transparent"
                      size={34}
                    />
                  </CrudPreviewSlot>
                }
              />
              <CrudRow
                label="Цвет"
                disabled={saving || deleting}
                onPress={handleOpenColorPicker}
                right={
                  <CrudPreviewSlot>
                    <CrudColorDot color={color} size={20} />
                  </CrudPreviewSlot>
                }
              />
            </CrudGroupedCard>
            <CrudHelperText text="Например, «Наличные» или «Карта»." />

            <CrudSectionHeader title="Баланс и валюта" />
            <CrudGroupedCard>
              <CrudRow
                label="Валюта"
                showDivider
                disabled={saving || deleting}
                onPress={handleOpenCurrencyPicker}
                right={
                  <View style={styles.valueRow}>
                    <Text style={[styles.valueText, { color: modalPalette.textPrimary }]}>
                      {currency}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={modalPalette.textSecondary}
                    />
                  </View>
                }
              />
              <View style={styles.balanceRow}>
                <Text style={[styles.balanceLabel, { color: modalPalette.textPrimary }]}>
                  {isEdit ? 'Текущий остаток' : 'Начальный остаток'}
                </Text>
                <View style={styles.balanceInputWrap}>
                  <TextInput
                    value={balanceText}
                    onChangeText={val => {
                      dirtyFieldsRef.current.balance = true;
                      setBalanceText(val);
                      if (errorText) setErrorText(null);
                    }}
                    placeholder="0"
                    placeholderTextColor={modalPalette.textSecondary}
                    keyboardType={
                      Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'
                    }
                    editable={!saving && !deleting}
                    style={[styles.balanceInput, { color: modalPalette.textPrimary }]}
                  />
                  <Text style={[styles.balanceSymbol, { color: modalPalette.textSecondary }]}>
                    {currencySymbol}
                  </Text>
                </View>
              </View>
            </CrudGroupedCard>

            <CrudSectionHeader title="Тип счёта" />
            <CrudGroupedCard style={styles.typeCard}>
              <View style={styles.typeGrid}>
                {ACCOUNT_TYPE_OPTIONS.map(opt => {
                  const selected = opt.value === type;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      activeOpacity={0.75}
                      disabled={saving || deleting}
                      onPress={() => handleSelectType(opt.value)}
                      style={[
                        styles.typeChip,
                        selected
                          ? { backgroundColor: colors.primarySoft, borderColor: accentColor }
                          : { backgroundColor: colors.inputSurface },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeChipText,
                          { color: selected ? accentColor : colors.textMain },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </CrudGroupedCard>

            {errorText ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {errorText}
              </Text>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {isEdit && !loading && Platform.OS !== 'ios' ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.androidBottomBar,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <Pressable
            onPress={handleDelete}
            disabled={saving || deleting}
            accessibilityRole="button"
            accessibilityLabel="Удалить счёт"
            style={[
              styles.bottomActionCircle,
              {
                backgroundColor: colors.cardSurface,
                borderColor: colors.border,
              },
              (saving || deleting) && styles.bottomActionDisabled,
            ]}
          >
            <Ionicons name="trash-outline" size={22} color={colors.textMain} />
          </Pressable>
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 36,
  },
  nameInput: {
    minHeight: 50,
    paddingHorizontal: 16,
    ...MODAL_TYPOGRAPHY.rowTitle,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  valueText: {
    ...MODAL_TYPOGRAPHY.rowTitle,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  balanceLabel: {
    ...MODAL_TYPOGRAPHY.rowTitle,
    marginRight: 12,
  },
  balanceInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  balanceInput: {
    minWidth: 72,
    flexShrink: 1,
    textAlign: 'right',
    ...MODAL_TYPOGRAPHY.rowTitle,
    paddingVertical: 4,
  },
  balanceSymbol: {
    ...MODAL_TYPOGRAPHY.rowTitle,
  },
  typeCard: {
    padding: 14,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  typeChipText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
  },
  errorText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  androidBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  bottomActionCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  bottomActionDisabled: {
    opacity: 0.4,
  },
});
