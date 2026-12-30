import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Sortable, {
  type SortableGridDragEndCallback,
  type SortableGridRenderItem,
} from 'react-native-sortables';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { ACCOUNT_TYPE_LABELS } from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import {
  useAccountsQuery,
  useDeleteAccountMutation,
  useReorderAccountsMutation,
} from '@/entities/account/queries';
import { usePickerSessionStore } from '@/features/pickers';
import {
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
  type ThemeColors,
} from '@/shared/theme';
import {
  createModalHeaderButtons,
  getModalSaveAccentColor,
  PickerListSkeleton,
  SearchEmptyStateCard,
  SelectableIconCircle,
  useToast,
} from '@/shared/ui';
import type { AccountResponse } from '@/types/account';
import { getCurrencySymbol } from '@/utils/currency';

const DEFAULT_ACCENT = '#2BAF8C';
const EDIT_TRANSITION_MS = 220;
const EDIT_EASING = Easing.out(Easing.cubic);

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

interface AccountRowProps {
  account: AccountResponse;
  isSelected: boolean;
  isEditing: boolean;
  isSortable: boolean;
  editProgress: SharedValue<number>;
  colors: ThemeColors;
  onPress: (account: AccountResponse) => void;
  onLongPress: (account: AccountResponse) => void;
  onDelete: (account: AccountResponse) => void;
}

const AccountRow = memo(({
  account,
  isSelected,
  isEditing,
  isSortable,
  editProgress,
  colors,
  onPress,
  onLongPress,
  onDelete,
}: AccountRowProps) => {
  const rowModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
  const selectedRowBg = rowModalPalette.selectedRow;

  const label = account.name || 'Счёт';
  const balance = formatBalance(account.balance, account.currency);
  const balanceColor =
    typeof balance.value === 'number' && balance.value < 0
      ? colors.danger
      : colors.textMain;
  const subtitle = account.type ? ACCOUNT_TYPE_LABELS[account.type] : null;
  const iconCircleBg = getAccountCircleBg(
    account.color,
    colors.isDark,
    colors.iconSurface,
  );

  const deleteSlotStyle = useAnimatedStyle(() => {
    const p = editProgress.value;
    return {
      opacity: p,
      width: 32 * p,
      overflow: 'hidden',
    };
  });

  const handleWrapStyle = useAnimatedStyle(() => {
    const p = editProgress.value;
    return {
      opacity: p,
      width: 32 * p,
      overflow: 'hidden',
    };
  });

  const handlePress = useCallback(() => {
    onPress(account);
  }, [account, onPress]);

  const handleLongPress = useCallback(() => {
    if (isEditing) return;
    onLongPress(account);
  }, [account, isEditing, onLongPress]);

  const handleDeletePress = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onDelete(account);
  }, [account, onDelete]);

  return (
    <TouchableOpacity
      style={[
        styles.accountRow,
        isSelected && !isEditing && { backgroundColor: selectedRowBg },
      ]}
      activeOpacity={0.7}
      onPress={handlePress}
      onLongPress={handleLongPress}
    >
      <View style={styles.rowLeft}>
        <Animated.View
          pointerEvents={isEditing ? 'auto' : 'none'}
          style={[styles.deleteSlot, deleteSlotStyle]}
        >
          <TouchableOpacity
            onPress={handleDeletePress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Удалить ${label}`}
            style={styles.deleteButton}
          >
            <Ionicons name="remove-circle" size={22} color={colors.danger} />
          </TouchableOpacity>
        </Animated.View>

        <SelectableIconCircle
          size={44}
          circleBackgroundColor={iconCircleBg}
          selected={isSelected && !isEditing}
          style={styles.iconBadgeHost}
        >
          <CategoryIcon
            name={account.icon || 'wallet'}
            color={account.color || colors.iconPrimary}
            backgroundColor="transparent"
            size={32}
          />
        </SelectableIconCircle>
        <View style={styles.rowTextWrap}>
          <Text
            style={[styles.rowTitle, { color: rowModalPalette.textPrimary }]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.rowSubtitle, { color: rowModalPalette.textSecondary }]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.rowRight}>
        {isEditing ? (
          isSortable ? (
            <Animated.View
              style={[styles.handleWrap, handleWrapStyle]}
              pointerEvents="auto"
            >
              <Sortable.Handle>
                <View style={styles.dragHandle}>
                  <Ionicons
                    name="reorder-three-outline"
                    size={24}
                    color={rowModalPalette.textSecondary}
                  />
                </View>
              </Sortable.Handle>
            </Animated.View>
          ) : null
        ) : (
          <Text
            style={[styles.rowBalance, { color: balanceColor }]}
            numberOfLines={1}
          >
            {balance.label}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

export default function TransactionAccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const { showToast } = useToast();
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
  const deleteAccountMutation = useDeleteAccountMutation();
  const reorderAccountsMutation = useReorderAccountsMutation();
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const editProgress = useSharedValue(0);
  const reorderChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    editProgress.value = withTiming(isEditing ? 1 : 0, {
      duration: EDIT_TRANSITION_MS,
      easing: EDIT_EASING,
    });
  }, [editProgress, isEditing]);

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
  const loading = accountsQuery.isLoading && accounts.length === 0;

  useEffect(() => {
    if (accounts.length === 0 && isEditing) {
      setIsEditing(false);
    }
  }, [accounts.length, isEditing]);

  const accentColor = colors.income || DEFAULT_ACCENT;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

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

  const confirmDeleteAccount = useCallback(
    (account: AccountResponse) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const name = account.name?.trim() || 'без названия';
      Alert.alert(
        'Удалить счёт?',
        `Счёт «${name}» будет удалён без возможности восстановления.`,
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: () => {
              void deleteAccountMutation
                .mutateAsync(account.id)
                .then(() => {
                  if (draft.account?.id === account.id) {
                    setAccount(undefined);
                  }
                  if (draft.targetAccount?.id === account.id) {
                    setTargetAccount(undefined);
                  }
                })
                .catch((e: unknown) => {
                  const msg =
                    e instanceof Error ? e.message : 'Не удалось удалить счёт';
                  showToast({ message: msg, tone: 'error' });
                });
            },
          },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    },
    [
      colors.isDark,
      deleteAccountMutation,
      draft.account?.id,
      draft.targetAccount?.id,
      setAccount,
      setTargetAccount,
      showToast,
    ],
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

  const handleReorder = useCallback<SortableGridDragEndCallback<AccountResponse>>(
    ({ data, fromIndex, toIndex }) => {
      if (fromIndex === toIndex || data.length === 0) return;

      const items = data.map((acc, index) => ({
        id: acc.id,
        sortOrder: index + 1,
      }));

      reorderChainRef.current = reorderChainRef.current
        .then(async () => {
          await reorderAccountsMutation.mutateAsync(items);
        })
        .catch((e: unknown) => {
          const msg =
            e instanceof Error ? e.message : 'Не удалось сохранить порядок счетов';
          showToast({ message: msg, tone: 'error' });
        });
    },
    [reorderAccountsMutation, showToast],
  );

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onAdd: isEditing ? undefined : handleOpenCreate,
        onEdit: accounts.length > 0 ? () => setIsEditing(prev => !prev) : undefined,
        isEditing,
        saveAccentColor,
      }),
    [accounts.length, colors.textMain, handleOpenCreate, isEditing, router, saveAccentColor],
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

  const keyExtractor = useCallback((item: AccountResponse) => String(item.id), []);

  const renderSortableItem = useCallback<SortableGridRenderItem<AccountResponse>>(
    ({ item }) => (
      <AccountRow
        account={item}
        isSelected={false}
        isEditing={isEditing}
        isSortable
        editProgress={editProgress}
        colors={colors}
        onPress={handleSelectAccount}
        onLongPress={confirmDeleteAccount}
        onDelete={confirmDeleteAccount}
      />
    ),
    [colors, confirmDeleteAccount, editProgress, handleSelectAccount, isEditing],
  );

  const useSortable = isEditing && !isSearching && visibleAccounts.length > 0;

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
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <PickerListSkeleton rows={5} showSubtitle showTrailing />
        </ScrollView>
      ) : accountsQuery.isError && accounts.length === 0 ? (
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
        <Animated.ScrollView
          ref={scrollableRef}
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          indicatorStyle={colors.isDark ? 'white' : 'black'}
        >
          {visibleAccounts.length === 0 ? (
            normalizedQuery ? (
              <SearchEmptyStateCard query={searchQuery} variant="modal" />
            ) : (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                  Счета отсутствуют. Нажмите «+», чтобы создать новый.
                </Text>
              </View>
            )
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
              {useSortable ? (
                <Sortable.Grid
                  columns={1}
                  data={visibleAccounts}
                  keyExtractor={keyExtractor}
                  renderItem={renderSortableItem}
                  scrollableRef={scrollableRef}
                  customHandle
                  sortEnabled
                  itemEntering={null}
                  itemExiting={null}
                  dragActivationDelay={0}
                  activeItemScale={1.01}
                  activeItemOpacity={0.96}
                  hapticsEnabled
                  onDragEnd={handleReorder}
                />
              ) : (
                visibleAccounts.map(acc => {
                  const isSelected = !isEditing
                    ? pickerSessionId
                      ? paramSelectedId === acc.id
                      : isTarget
                        ? draft.targetAccount?.id === acc.id
                        : draft.account?.id === acc.id
                    : false;

                  return (
                    <AccountRow
                      key={acc.id}
                      account={acc}
                      isSelected={isSelected}
                      isEditing={isEditing}
                      isSortable={false}
                      editProgress={editProgress}
                      colors={colors}
                      onPress={handleSelectAccount}
                      onLongPress={confirmDeleteAccount}
                      onDelete={confirmDeleteAccount}
                    />
                  );
                })
              )}
            </View>
          )}
        </Animated.ScrollView>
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
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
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
    minWidth: 0,
    marginRight: 12,
  },
  iconBadgeHost: {
    marginRight: 16,
  },
  deleteSlot: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  deleteButton: {
    width: 24,
    height: 24,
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
  handleWrap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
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
