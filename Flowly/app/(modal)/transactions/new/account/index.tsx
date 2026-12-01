import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  DeviceEventEmitter,
  FlatList,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import CategoryIcon from '../../../../../src/components/CategoryIcon';
import { useTransactionDraft } from '../../../../../src/context/_TransactionDraftContext';
import { apiRequest } from '../../../../../src/api/client';
import { useThemeColors } from '../../../../../src/theme/useThemeColors';

type Account = {
  id: number;
  name?: string;
  full_name?: string;
  short_name?: string;
  currency?: string;
  balance?: number | string | null;
  icon?: string | null;
  color?: string | null;
};

const DEFAULT_ACCENT = '#2BAF8C';

let cachedAccounts: Account[] | null = null;

const formatBalance = (value: number | string | null | undefined, currency?: string) => {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return { label: '—', value: null as number | null };
  }
  const absFormatted = Math.abs(num).toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const code = currency ? currency.toUpperCase() : '';
  const sign = num < 0 ? '− ' : '';
  const label = code ? `${sign}${absFormatted} ${code}` : `${sign}${absFormatted}`;
  return { label, value: num as number };
};

export default function TransactionAccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const isTarget = params?.target === '1';
  const pickEvent = typeof params.pickEvent === 'string' ? params.pickEvent : undefined;
  const paramSelectedId =
    typeof params.selectedId === 'string' && params.selectedId
      ? Number(params.selectedId)
      : null;
  const excludeAccountId =
    typeof params.excludeId === 'string' && params.excludeId
      ? Number(params.excludeId)
      : null;

  const { draft, setAccount, setTargetAccount } = useTransactionDraft();
  const [accounts, setAccounts] = useState<Account[]>(() => cachedAccounts ?? []);
  const [loading, setLoading] = useState(!cachedAccounts);

  const accentColor = colors.income || DEFAULT_ACCENT;
  const selectedRowBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : '#F2F4F6';

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await apiRequest<Account[]>('/accounts');
        if (active && Array.isArray(data)) {
          cachedAccounts = data;
          setAccounts(data);
        }
      } catch (e) {
        console.warn('Load accounts error', e);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const visibleAccounts = useMemo(
    () =>
      excludeAccountId !== null
        ? accounts.filter(acc => acc.id !== excludeAccountId)
        : accounts,
    [accounts, excludeAccountId],
  );

  const handleSelectAccount = useCallback(
    (acc: Account) => {
      const label = acc.name || acc.full_name || acc.short_name || 'Счёт';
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
      if (pickEvent) {
        router.back();
        requestAnimationFrame(() => {
          DeviceEventEmitter.emit(pickEvent, next);
        });
        return;
      }
      if (isTarget) {
        setTargetAccount(next);
      } else {
        setAccount(next);
      }
      router.back();
    },
    [isTarget, pickEvent, router, setAccount, setTargetAccount],
  );

  const keyExtractor = useCallback((item: Account) => String(item.id), []);

  const renderItem = useCallback(
    ({ item: acc }: ListRenderItemInfo<Account>) => {
      const label = acc.name || acc.full_name || acc.short_name || 'Счёт';
      const isSelected = pickEvent
        ? paramSelectedId === acc.id
        : isTarget
          ? draft.targetAccount?.id === acc.id
          : draft.account?.id === acc.id;
      const balance = formatBalance(acc.balance, acc.currency);
      const balanceColor =
        typeof balance.value === 'number' && balance.value < 0
          ? colors.expense || colors.textMain
          : accentColor;

      return (
        <TouchableOpacity
          style={[
            styles.row,
            {
              backgroundColor: isSelected ? selectedRowBg : colors.baseSurface,
              borderBottomColor: colors.divider,
            },
            isSelected && styles.rowSelected,
          ]}
          activeOpacity={0.7}
          onPress={() => handleSelectAccount(acc)}
        >
          <CategoryIcon
            name={acc.icon || 'wallet'}
            color={acc.color || colors.iconPrimary}
            backgroundColor="transparent"
            size={28}
          />
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: colors.textMain }]}>{label}</Text>
            {acc.currency ? (
              <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                {acc.currency}
              </Text>
            ) : null}
          </View>
          <View style={styles.rowRight}>
            <Text style={[styles.rowBalance, { color: balanceColor }]}>
              {balance.label}
            </Text>
          </View>
        </TouchableOpacity>
      );
    },
    [
      accentColor,
      colors.baseSurface,
      colors.divider,
      colors.expense,
      colors.iconPrimary,
      colors.textMain,
      colors.textSecondary,
      draft.account?.id,
      draft.targetAccount?.id,
      handleSelectAccount,
      isTarget,
      paramSelectedId,
      pickEvent,
      selectedRowBg,
    ],
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Счёт',
          headerTintColor: colors.textMain,
          headerTitleStyle: { color: colors.textMain },
        }}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={accentColor} />
        </View>
      ) : (
        <FlatList
          data={visibleAccounts}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        />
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
  },
  list: {
    paddingBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowSelected: {
    marginHorizontal: 10,
    paddingHorizontal: 10,
  },
  rowTextWrap: {
    flex: 1,
    marginLeft: 12,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '500',
  },
  rowSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowBalance: {
    fontSize: 15,
    fontWeight: '600',
  },
});