import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import CategoryIcon from '@/components/CategoryIcon';
import { ACCOUNT_TYPE_LABELS } from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { useAccountsQuery } from '@/entities/account/queries';
import { usePickerSessionStore } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';
import type { AccountResponse } from '@/types/account';
import { getCurrencySymbol } from '@/utils/currency';

const DEFAULT_ACCENT = '#2BAF8C';

function getAccountCircleBg(
  accountColor: string | null | undefined,
  isDark: boolean,
  fallbackBg: string,
): string {
  const trimmed = accountColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `${trimmed}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

const formatBalance = (value: number | string | null | undefined, currency?: string) => {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return { label: '—', value: null as number | null };
  }
  const absFormatted = Math.abs(num).toLocaleString('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const symbol = currency ? getCurrencySymbol(currency) : '';
  const sign = num < 0 ? '− ' : '';
  const label = symbol ? `${sign}${absFormatted} ${symbol}` : `${sign}${absFormatted}`;
  return { label, value: num };
};

export default function TransactionAccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const isTarget = params?.target === '1';
  const pickerSessionId =
    typeof params.pickerSessionId === 'string' ? params.pickerSessionId : undefined;
  const paramSelectedId =
    typeof params.selectedId === 'string' && params.selectedId
      ? Number(params.selectedId)
      : null;
  const excludeAccountId =
    typeof params.excludeId === 'string' && params.excludeId
      ? Number(params.excludeId)
      : null;

  const { draft, setAccount, setTargetAccount } = useTransactionDraft();
  const resolveAccountPicker = usePickerSessionStore(s => s.resolveAccountPicker);
  const cancelAccountPicker = usePickerSessionStore(s => s.cancelAccountPicker);
  const accountsQuery = useAccountsQuery();
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!pickerSessionId) return;
    return () => {
      cancelAccountPicker(pickerSessionId);
    };
  }, [cancelAccountPicker, pickerSessionId]);

  const accounts = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );
  const loading = accountsQuery.isLoading;

  const accentColor = colors.income || DEFAULT_ACCENT;
  const selectedRowBg = modalPalette.selectedRow;
  const badgeBg = modalPalette.textPrimary;
  const badgeCheckColor = modalPalette.block;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleAccounts = useMemo(() => {
    const base =
      !isEditing && excludeAccountId !== null
        ? accounts.filter(acc => acc.id !== excludeAccountId)
        : accounts;
    if (!normalizedQuery) return base;
    return base.filter(acc => {
      const name = (acc.name || '').toLowerCase();
      const currency = (acc.currency || '').toLowerCase();
      const typeLabel = acc.type ? (ACCOUNT_TYPE_LABELS[acc.type] || '').toLowerCase() : '';
      return (
        name.includes(normalizedQuery) ||
        currency.includes(normalizedQuery) ||
        typeLabel.includes(normalizedQuery)
      );
    });
  }, [accounts, excludeAccountId, isEditing, normalizedQuery]);

  const handleOpenCreate = useCallback(() => {
    router.push('/transactions/new/account-new');
  }, [router]);

  const handleOpenEdit = useCallback(
    (acc: AccountResponse) => {
      router.push({
        pathname: '/transactions/new/account-new',
        params: { id: String(acc.id) },
      });
    },
    [router],
  );

  const handleSelectAccount = useCallback(
    (acc: AccountResponse) => {
      if (isEditing) {
        handleOpenEdit(acc);
        return;
      }
      const label = acc.name || 'Счёт';
      const next = {
        id: acc.id,
        name: label,
        currency: acc.currency,
        icon: acc.icon || undefined,
        color: acc.color || undefined,
        balance:
          typeof acc.balance === 'number'
            ? acc.balance
            : Number(acc.balance) || null,
      };
      if (pickerSessionId) {
        resolveAccountPicker(pickerSessionId, next);
        router.back();
        return;
      }
      if (isTarget) {
        setTargetAccount(next);
      } else {
        setAccount(next);
      }
      router.back();
    },
    [
      handleOpenEdit,
      isEditing,
      isTarget,
      pickerSessionId,
      resolveAccountPicker,
      router,
      setAccount,
      setTargetAccount,
    ],
  );

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onAdd: handleOpenCreate,
        onEdit: () => setIsEditing(prev => !prev),
        isEditing,
        saveAccentColor: accentColor,
      }),
    [accentColor, colors.textMain, handleOpenCreate, isEditing, router],
  );

  const searchBarOptions = useMemo(
    () => ({
      placeholder: 'Поиск',
      placement: 'stacked' as const,
      hideWhenScrolling: false,
      textColor: modalPalette.textPrimary,
      headerIconColor: modalPalette.textSecondary,
      hintTextColor: modalPalette.textSecondary,
      onChangeText: (event: { nativeEvent: { text: string } }) => {
        setSearchQuery(event.nativeEvent.text ?? '');
      },
      onCancelButtonPress: () => {
        setSearchQuery('');
      },
    }),
    [modalPalette.textPrimary, modalPalette.textSecondary],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Счёт',
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          headerSearchBarOptions: searchBarOptions,
          ...headerButtons,
        }}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={modalPalette.textSecondary} />
        </View>
      ) : accountsQuery.isError ? (
        <View style={styles.center}>
          <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
            Не удалось загрузить счета
          </Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primarySoft }]}
            onPress={() => {
              accountsQuery.refetch();
            }}
          >
            <Text style={[styles.retryText, { color: accentColor }]}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {visibleAccounts.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                {normalizedQuery
                  ? 'Ничего не найдено'
                  : 'Счета отсутствуют. Нажмите «+», чтобы создать новый.'}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.cardBlock,
                {
                  backgroundColor: modalPalette.block,
                  borderColor: modalPalette.blockBorder,
                },
              ]}
            >
              {visibleAccounts.map(acc => {
                const label = acc.name || 'Счёт';
                const isSelected = !isEditing
                  ? pickerSessionId
                    ? paramSelectedId === acc.id
                    : isTarget
                      ? draft.targetAccount?.id === acc.id
                      : draft.account?.id === acc.id
                  : false;
                const balance = formatBalance(acc.balance, acc.currency);
                const balanceColor =
                  typeof balance.value === 'number' && balance.value < 0
                    ? colors.danger
                    : colors.textMain;
                const subtitleParts = [
                  acc.type ? ACCOUNT_TYPE_LABELS[acc.type] : null,
                  acc.currency ? acc.currency.toUpperCase() : null,
                ].filter(Boolean);
                const iconCircleBg = getAccountCircleBg(
                  acc.color,
                  colors.isDark,
                  colors.iconSurface,
                );

                return (
                  <TouchableOpacity
                    key={acc.id}
                    style={[
                      styles.accountRow,
                      isSelected && { backgroundColor: selectedRowBg },
                    ]}
                    activeOpacity={0.7}
                    onPress={() => handleSelectAccount(acc)}
                  >
                    <View style={styles.rowLeft}>
                      <View style={styles.iconBadgeHost}>
                        <View
                          style={[
                            styles.iconCircle,
                            { backgroundColor: iconCircleBg },
                          ]}
                        >
                          <CategoryIcon
                            name={acc.icon || 'wallet'}
                            color={acc.color || colors.iconPrimary}
                            backgroundColor="transparent"
                            size={28}
                          />
                        </View>
                        {isSelected ? (
                          <View
                            style={[
                              styles.selectedBadgeRing,
                              { backgroundColor: modalPalette.block },
                            ]}
                          >
                            <View
                              style={[
                                styles.selectedBadgeInner,
                                { backgroundColor: badgeBg },
                              ]}
                            >
                              <FontAwesome6
                                name="check"
                                size={8}
                                color={badgeCheckColor}
                              />
                            </View>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.rowTextWrap}>
                        <Text
                          style={[styles.rowTitle, { color: modalPalette.textPrimary }]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                        {subtitleParts.length > 0 ? (
                          <Text
                            style={[styles.rowSubtitle, { color: modalPalette.textSecondary }]}
                            numberOfLines={1}
                          >
                            {subtitleParts.join(' · ')}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <View style={styles.rowRight}>
                      <Text
                        style={[styles.rowBalance, { color: balanceColor }]}
                        numberOfLines={1}
                      >
                        {balance.label}
                      </Text>
                      {isEditing ? (
                        <Ionicons
                          name="chevron-forward"
                          size={17}
                          color={modalPalette.textSecondary}
                        />
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
  },
  cardBlock: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 18,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
    marginRight: 12,
  },
  iconBadgeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeRing: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 17,
    height: 17,
    borderRadius: 8.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
    lineHeight: 20,
  },
  rowSubtitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    lineHeight: 18,
    marginTop: 0,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: '45%',
  },
  rowBalance: {
    ...MODAL_TYPOGRAPHY.amount,
    textAlign: 'right',
  },
  emptyWrap: {
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    ...MODAL_TYPOGRAPHY.secondary,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
  },
});
