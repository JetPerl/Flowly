import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  DeviceEventEmitter,
  FlatList,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Path } from 'react-native-svg';
import {
  confirmStatementImport,
  getAccounts,
  getCategories,
  previewStatement,
} from './api';
import { SurfaceCard } from './components/SurfaceCard';
import { OperationRow } from './components/operations';
import CategoryIcon from './components/CategoryIcon';
import { useMainCurrency } from './currency/CurrencyContext';
import type { AccountResponse, CategoryDto } from './types';
import type {
  StatementConfirmItemRequest,
  StatementOperationType,
  StatementPreviewItemResponse,
  StatementPreviewResponse,
  StatementUploadFile,
} from './types/statement';
import type { HistoryItem } from './utils/operationHelpers';
import { getCurrencySymbol } from './utils/currency';
import { useThemeColors } from './theme/useThemeColors';

type EditableImportItem = StatementPreviewItemResponse & {
  selected: boolean;
  categoryId: number | null;
  categoryName: string | null;
  relatedAccountId: number | null;
  relatedAccountName: string | null;
};

type PickedAccountPayload = {
  id: number;
  name: string;
  currency?: string | null;
  icon?: string | null;
  color?: string | null;
  balance?: number | null;
};

type PickedCategoryPayload = {
  id: number;
  name: string;
  icon?: string | null;
  color?: string | null;
};

const DEFAULT_ACCENT_COLOR = '#2BAF8C';
const DEFAULT_MAIN_CURRENCY = 'BYN';

const PICK_IMPORT_ACCOUNT_EVENT = 'statement-import:account-picked';
const PICK_RELATED_ACCOUNT_EVENT = 'statement-import:related-account-picked';
const PICK_CATEGORY_EVENT = 'statement-import:category-picked';

const SUPPORTED_MIME_TYPES = [
  'application/pdf',
  'text/csv',
  'text/comma-separated-values',
  'application/vnd.ms-excel',
  'image/png',
  'image/jpeg',
];

const SUPPORTED_FORMAT_LABELS = ['PDF', 'CSV', 'PNG', 'JPG'];

const SHORT_MONTHS_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

function parseDateParts(raw?: string | null): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
    };
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
  };
}

function formatPeriodRange(from?: string | null, to?: string | null): string | null {
  if (!from && !to) return null;
  const f = parseDateParts(from);
  const t = parseDateParts(to);
  if (f && t) {
    const fMonth = SHORT_MONTHS_RU[f.month] ?? '';
    const tMonth = SHORT_MONTHS_RU[t.month] ?? '';
    if (f.year === t.year) {
      return `${f.day} ${fMonth} — ${t.day} ${tMonth} ${t.year}`;
    }
    return `${f.day} ${fMonth} ${f.year} — ${t.day} ${tMonth} ${t.year}`;
  }
  return `${from || '—'} — ${to || '—'}`;
}

function formatMoney(value: number | null | undefined, currency?: string | null): string {
  const safe = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const formatted = Math.abs(safe).toLocaleString('ru-RU', {
    minimumFractionDigits: Math.round(Math.abs(safe) * 100) % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const symbol = currency ? getCurrencySymbol(currency) : '';
  return symbol ? `${formatted} ${symbol}` : formatted;
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function getFileFormatLabel(file: StatementUploadFile): string {
  const extMatch = file.name?.match(/\.([a-zA-Z0-9]+)$/);
  if (extMatch) {
    return extMatch[1].toUpperCase();
  }
  const mime = (file.mimeType || '').toLowerCase();
  if (mime.includes('pdf')) return 'PDF';
  if (mime.includes('csv') || mime.includes('excel')) return 'CSV';
  if (mime.includes('png')) return 'PNG';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPG';
  return 'Файл';
}

const FORBIDDEN_NOTICE_SUBSTRINGS = [
  'чанк',
  'vision-пакет',
  'internalservererror',
  'ratelimiterror',
  'permissiondeniederror',
  'error code:',
  '503',
  '429',
  'llm',
  'tesseract',
  'детерминированн',
  'fallback',
  'amount == 0',
];

function sanitizeUserWarnings(warnings?: string[] | null): string[] {
  if (!Array.isArray(warnings)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of warnings) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const low = trimmed.toLowerCase();
    if (FORBIDDEN_NOTICE_SUBSTRINGS.some(tok => low.includes(tok))) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean;
}

function buildHistoryItem(
  item: EditableImportItem,
  preview: StatementPreviewResponse,
  accountsById: Record<number, AccountResponse>,
  categoriesById: Record<number, CategoryDto>,
  fallbackCurrency: string,
): HistoryItem {
  const currency = (
    item.currency ||
    preview.accountCurrency ||
    fallbackCurrency
  ).toUpperCase();
  const formatted = formatMoney(item.amount, currency);
  const parsedTs = new Date(item.dateTime).getTime();
  const timestamp = Number.isFinite(parsedTs) ? parsedTs : null;

  const importedAccount = accountsById[preview.accountId];
  const relatedAccount = item.relatedAccountId
    ? accountsById[item.relatedAccountId]
    : undefined;
  const catMeta = item.categoryId ? categoriesById[item.categoryId] : undefined;

  const isPairedTransfer = item.type === 'TRANSFER' && item.relatedAccountId !== null;
  const isIncoming =
    item.type === 'INCOME' ||
    (item.type === 'TRANSFER' && item.transferDirection === 'INCOMING');

  const originalSuffix =
    item.originalAmount !== null &&
    item.originalAmount !== undefined &&
    item.originalCurrency &&
    item.originalCurrency.toUpperCase() !== currency
      ? `исходно ${formatMoney(item.originalAmount, item.originalCurrency)}`
      : null;
  const effectiveNote = [item.note, originalSuffix].filter(Boolean).join(' · ') || undefined;

  if (isPairedTransfer) {
    const fromAcc = isIncoming ? relatedAccount : importedAccount;
    const toAcc = isIncoming ? importedAccount : relatedAccount;
    const sameCurrency =
      !fromAcc?.currency ||
      !toAcc?.currency ||
      fromAcc.currency.toUpperCase() === toAcc.currency.toUpperCase();

    return {
      id: `preview-${item.index}`,
      type: 'transfer',
      transferId: `preview-tr-${item.index}`,
      category: 'Перевод',
      merchant: item.merchant || '',
      amountLabel: `− ${formatted}`,
      amountValue: item.amount,
      currency,
      color: DEFAULT_ACCENT_COLOR,
      account: fromAcc?.name || preview.accountName || 'Счёт',
      accountId: fromAcc?.id ?? preview.accountId ?? null,
      accountIcon: fromAcc?.icon || 'wallet',
      accountColor: fromAcc?.color || null,
      relatedAccountId: toAcc?.id ?? null,
      transferFromAccountName: fromAcc?.name || preview.accountName || 'Счёт',
      transferToAccountName: toAcc?.name || item.relatedAccountName || 'Счёт',
      transferFromAccountIcon: fromAcc?.icon || 'wallet',
      transferToAccountIcon: toAcc?.icon || 'wallet',
      transferFromAccountColor: fromAcc?.color || null,
      transferToAccountColor: toAcc?.color || null,
      transferFromLabel: isIncoming && !sameCurrency ? `− ${fromAcc?.currency || ''}` : `− ${formatted}`,
      transferToLabel: !isIncoming && !sameCurrency ? `+ ${toAcc?.currency || ''}` : `+ ${formatted}`,
      dateTime: item.dateTime,
      timestamp,
      note: effectiveNote,
      place: item.city || undefined,
      recipient: item.merchant || undefined,
    };
  }

  const resolvedType: 'income' | 'expense' = isIncoming ? 'income' : 'expense';
  const fallbackCategoryTitle =
    item.type === 'TRANSFER'
      ? isIncoming
        ? 'Входящий перевод'
        : 'Исходящий перевод'
      : 'Без категории';

  const fallbackCategoryIcon =
    item.type === 'TRANSFER'
      ? isIncoming
        ? 'other-2'
        : 'other-1'
      : 'uncategorized';

  return {
    id: `preview-${item.index}`,
    type: resolvedType,
    category: item.categoryName || fallbackCategoryTitle,
    categoryId: item.categoryId,
    categoryIcon: catMeta?.icon || fallbackCategoryIcon,
    merchant: item.merchant || '',
    amountLabel: `${resolvedType === 'income' ? '+ ' : '− '}${formatted}`,
    amountValue: item.amount,
    currency,
    color: catMeta?.color || DEFAULT_ACCENT_COLOR,
    account: importedAccount?.name || preview.accountName || 'Счёт',
    accountId: preview.accountId ?? null,
    accountIcon: importedAccount?.icon || 'wallet',
    accountColor: importedAccount?.color || null,
    dateTime: item.dateTime,
    timestamp,
    note: effectiveNote,
    place: item.city || undefined,
    recipient: item.merchant || undefined,
  };
}

type ImportOperationRowProps = {
  item: EditableImportItem;
  isFirst: boolean;
  isLast: boolean;
  preview: StatementPreviewResponse;
  accountsById: Record<number, AccountResponse>;
  categoriesById: Record<number, CategoryDto>;
  fallbackCurrency: string;
  isDark: boolean;
  textMain: string;
  textSecondary: string;
  dividerColor: string;
  neutralPillBg: string;
  warningBg: string;
  warningText: string;
  onToggle: (index: number) => void;
  onPress: (item: EditableImportItem) => void;
};

const ImportOperationRow = memo<ImportOperationRowProps>(
  ({
    item,
    isFirst,
    isLast,
    preview,
    accountsById,
    categoriesById,
    fallbackCurrency,
    isDark,
    textMain,
    textSecondary,
    dividerColor,
    neutralPillBg,
    warningBg,
    warningText,
    onToggle,
    onPress,
  }) => {
    const historyItem = useMemo(
      () => buildHistoryItem(item, preview, accountsById, categoriesById, fallbackCurrency),
      [item, preview, accountsById, categoriesById, fallbackCurrency],
    );

    const isUnlinkedTransfer = item.type === 'TRANSFER' && item.relatedAccountId === null;
    // Option A: unlinked transfers import smoothly without blocking; only non-transfer rows prompt for category
    const needsCategory = item.selected && item.type !== 'TRANSFER' && !item.categoryId;
    const showOptionalLinkPill = item.selected && isUnlinkedTransfer && !item.categoryId;
    const hasBadges =
      item.duplicateStatus !== 'NONE' || item.isPending || needsCategory || showOptionalLinkPill;

    const handleToggle = useCallback(() => {
      onToggle(item.index);
    }, [item.index, onToggle]);

    const handlePress = useCallback(() => {
      onPress(item);
    }, [item, onPress]);

    return (
      <View
        style={[
          styles.cardRowBase,
          isDark ? styles.cardRowDark : styles.cardRowLight,
          isFirst && styles.cardRowFirst,
          isLast && styles.cardRowLast,
        ]}
      >
        <View style={!item.selected ? styles.unselectedRow : undefined}>
          <View style={styles.selectableRow}>
            <TouchableOpacity
              onPress={handleToggle}
              hitSlop={8}
              activeOpacity={0.7}
              style={styles.checkboxButton}
            >
              <View
                style={[
                  styles.checkboxBox,
                  item.selected
                    ? {
                      backgroundColor: isDark ? '#FFFFFF' : textMain,
                      borderColor: isDark ? '#FFFFFF' : textMain,
                    }
                    : {
                      backgroundColor: 'transparent',
                      borderColor: isDark
                        ? 'rgba(255, 255, 255, 0.32)'
                        : 'rgba(15, 23, 42, 0.28)',
                    },
                ]}
              >
                {item.selected ? (
                  <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
                    <Path
                      d="M2.8 7.3L5.6 10.1L11.2 4.2"
                      stroke={isDark ? '#121417' : '#FFFFFF'}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : null}
              </View>
            </TouchableOpacity>

            <View style={styles.operationRowContainer}>
              <OperationRow
                item={historyItem}
                accountsById={accountsById}
                onPress={handlePress}
                showDivider={!isLast && !hasBadges}
                dateDisplay={item.hasTime === false ? 'date' : 'full'}
              />
            </View>
          </View>

          {hasBadges ? (
            <>
              <View style={styles.inlineBadgesRow}>
                {item.duplicateStatus !== 'NONE' ? (
                  <View style={[styles.badge, { backgroundColor: warningBg }]}>
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      Возможный дубликат
                    </Text>
                  </View>
                ) : null}
                {item.isPending ? (
                  <View style={[styles.badge, { backgroundColor: warningBg }]}>
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      В обработке
                    </Text>
                  </View>
                ) : null}
                {needsCategory ? (
                  <TouchableOpacity
                    onPress={handlePress}
                    style={[styles.badge, { backgroundColor: warningBg }]}
                  >
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      Выбрать категорию
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {showOptionalLinkPill ? (
                  <TouchableOpacity
                    onPress={handlePress}
                    style={[styles.badge, { backgroundColor: neutralPillBg }]}
                  >
                    <Text style={[styles.badgeText, { color: textSecondary }]}>
                      Привязать счёт
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {!isLast ? (
                <View style={[styles.badgeDivider, { backgroundColor: dividerColor }]} />
              ) : null}
            </>
          ) : null}
        </View>
      </View>
    );
  },
);

export default function StatementImportScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { mainCurrency } = useMainCurrency();
  const fallbackCurrency = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<StatementUploadFile | null>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  const [preview, setPreview] = useState<StatementPreviewResponse | null>(null);
  const [items, setItems] = useState<EditableImportItem[]>([]);

  const editingItemIndexRef = useRef<number | null>(null);

  const primaryColor = colors.income || DEFAULT_ACCENT_COLOR;
  const warningBg = colors.isDark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.12)';
  const warningText = colors.isDark ? '#FBBF24' : '#B45309';
  const successBg = colors.isDark ? 'rgba(43, 175, 140, 0.16)' : 'rgba(43, 175, 140, 0.12)';
  const neutralPillBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const activePillBg = colors.isDark ? '#FFFFFF' : colors.textMain;
  const activePillText = colors.isDark ? '#121417' : '#FFFFFF';

  const accountsById = useMemo(() => {
    const map: Record<number, AccountResponse> = {};
    accounts.forEach(acc => {
      if (typeof acc.id === 'number') {
        map[acc.id] = acc;
      }
    });
    return map;
  }, [accounts]);

  const categoriesById = useMemo(() => {
    const map: Record<number, CategoryDto> = {};
    categories.forEach(cat => {
      if (cat.id !== undefined && cat.id !== null) {
        map[Number(cat.id)] = cat;
      }
    });
    return map;
  }, [categories]);

  const selectedAccount = useMemo(
    () => (selectedAccountId !== null ? accountsById[selectedAccountId] ?? null : null),
    [accountsById, selectedAccountId],
  );

  const loadInitialData = useCallback(async () => {
    try {
      setLoadingInit(true);
      const [accs, cats] = await Promise.all([
        getAccounts().catch(() => []),
        getCategories().catch(() => []),
      ]);
      const safeAccs = Array.isArray(accs) ? accs : [];
      const safeCats = Array.isArray(cats) ? cats : [];
      setAccounts(safeAccs);
      setCategories(safeCats);
      if (safeAccs.length > 0) {
        setSelectedAccountId(prev => prev ?? safeAccs[0].id);
      }
    } finally {
      setLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const importAccSub = DeviceEventEmitter.addListener(
      PICK_IMPORT_ACCOUNT_EVENT,
      (picked: PickedAccountPayload) => {
        if (!picked?.id) return;
        setSelectedAccountId(picked.id);
        setAccounts(prev => {
          if (prev.some(a => a.id === picked.id)) return prev;
          void getAccounts()
            .then(list => {
              if (Array.isArray(list)) setAccounts(list);
            })
            .catch(() => undefined);
          return prev;
        });
      },
    );

    const relatedAccSub = DeviceEventEmitter.addListener(
      PICK_RELATED_ACCOUNT_EVENT,
      (picked: PickedAccountPayload) => {
        const targetIndex = editingItemIndexRef.current;
        editingItemIndexRef.current = null;
        if (targetIndex === null || !picked?.id) return;

        setItems(prev =>
          prev.map(item =>
            item.index === targetIndex
              ? {
                ...item,
                relatedAccountId: picked.id,
                relatedAccountName: picked.name,
              }
              : item,
          ),
        );

        setAccounts(prev => {
          if (prev.some(a => a.id === picked.id)) return prev;
          void getAccounts()
            .then(list => {
              if (Array.isArray(list)) setAccounts(list);
            })
            .catch(() => undefined);
          return prev;
        });
      },
    );

    const categorySub = DeviceEventEmitter.addListener(
      PICK_CATEGORY_EVENT,
      (picked: PickedCategoryPayload) => {
        const targetIndex = editingItemIndexRef.current;
        editingItemIndexRef.current = null;
        if (targetIndex === null || !picked?.id) return;

        setItems(prev =>
          prev.map(item => {
            if (item.index !== targetIndex) return item;
            const nextType: StatementOperationType =
              item.type === 'TRANSFER'
                ? item.transferDirection === 'INCOMING'
                  ? 'INCOME'
                  : 'EXPENSE'
                : item.type;
            return {
              ...item,
              type: nextType,
              transferDirection: null,
              relatedAccountId: null,
              relatedAccountName: null,
              categoryId: Number(picked.id),
              categoryName: picked.name,
            };
          }),
        );

        setCategories(prev => {
          if (prev.some(c => Number(c.id) === Number(picked.id))) return prev;
          void getCategories()
            .then(list => {
              if (Array.isArray(list)) setCategories(list);
            })
            .catch(() => undefined);
          return prev;
        });
      },
    );

    return () => {
      importAccSub.remove();
      relatedAccSub.remove();
      categorySub.remove();
    };
  }, []);

  const openImportAccountPicker = useCallback(() => {
    router.push({
      pathname: '/transactions/new/account',
      params: {
        pickEvent: PICK_IMPORT_ACCOUNT_EVENT,
        selectedId: selectedAccountId !== null ? String(selectedAccountId) : '',
      },
    });
  }, [router, selectedAccountId]);

  const openCategoryPickerForItem = useCallback(
    (item: EditableImportItem) => {
      editingItemIndexRef.current = item.index;
      const expectedType =
        item.type === 'INCOME' ||
          (item.type === 'TRANSFER' && item.transferDirection === 'INCOMING')
          ? 'income'
          : 'expense';

      router.push({
        pathname: '/transactions/new/category',
        params: {
          pickEvent: PICK_CATEGORY_EVENT,
          type: expectedType,
          selectedId: item.categoryId !== null ? String(item.categoryId) : '',
        },
      });
    },
    [router],
  );

  const openRelatedAccountPickerForItem = useCallback(
    (item: EditableImportItem) => {
      editingItemIndexRef.current = item.index;
      const excludeId = preview?.accountId ?? selectedAccountId;

      router.push({
        pathname: '/transactions/new/account',
        params: {
          pickEvent: PICK_RELATED_ACCOUNT_EVENT,
          selectedId: item.relatedAccountId !== null ? String(item.relatedAccountId) : '',
          excludeId: excludeId !== null ? String(excludeId) : '',
        },
      });
    },
    [preview?.accountId, router, selectedAccountId],
  );

  const handleOperationPress = useCallback(
    (item: EditableImportItem) => {
      if (item.type !== 'TRANSFER') {
        openCategoryPickerForItem(item);
        return;
      }

      Alert.alert(
        item.merchant || 'Настройка перевода',
        'Выберите второй счёт для парного перевода или укажите категорию, чтобы импортировать как обычную операцию.',
        [
          {
            text: 'Выбрать второй счёт',
            onPress: () => openRelatedAccountPickerForItem(item),
          },
          {
            text: 'Выбрать категорию',
            onPress: () => openCategoryPickerForItem(item),
          },
          { text: 'Отмена', style: 'cancel' },
        ],
      );
    },
    [openCategoryPickerForItem, openRelatedAccountPickerForItem],
  );

  const handlePickDocument = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: SUPPORTED_MIME_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      setSelectedFile({
        uri: asset.uri,
        name: asset.name || 'statement.pdf',
        mimeType: asset.mimeType || 'application/octet-stream',
        size: asset.size ?? null,
      });
    } catch (err: any) {
      Alert.alert('Ошибка выбора файла', err?.message || 'Не удалось открыть файловый менеджер');
    }
  }, []);

  const handleParseStatement = useCallback(async () => {
    if (!selectedAccountId) {
      Alert.alert('Выберите счёт', 'Укажите счёт, к которому относится банковская выписка.');
      return;
    }
    if (!selectedFile) {
      Alert.alert('Выберите файл', 'Прикрепите выписку в формате PDF, CSV, PNG или JPG.');
      return;
    }

    try {
      setIsParsing(true);
      const response = await previewStatement(selectedAccountId, selectedFile);
      setPreview(response);

      const mapped: EditableImportItem[] = (response.operations || [])
        .map(op => ({
          ...op,
          selected: Boolean(op.selectedByDefault),
          categoryId: op.suggestedCategoryId ?? null,
          categoryName: op.suggestedCategoryName ?? null,
          relatedAccountId: op.suggestedRelatedAccountId ?? null,
          relatedAccountName: op.suggestedRelatedAccountName ?? null,
        }))
        .sort((a, b) => {
          const tsA = new Date(a.dateTime).getTime();
          const tsB = new Date(b.dateTime).getTime();
          return (Number.isFinite(tsB) ? tsB : 0) - (Number.isFinite(tsA) ? tsA : 0);
        });

      setItems(mapped);
    } catch (err: any) {
      Alert.alert(
        'Не удалось разобрать выписку',
        err?.message || 'Проверьте формат файла и попробуйте ещё раз чуть позже.',
      );
    } finally {
      setIsParsing(false);
    }
  }, [selectedAccountId, selectedFile]);

  const toggleItemSelected = useCallback((index: number) => {
    setItems(prev =>
      prev.map(item => (item.index === index ? { ...item, selected: !item.selected } : item)),
    );
  }, []);

  const selectAllItems = useCallback(() => {
    setItems(prev => prev.map(item => (item.selected ? item : { ...item, selected: true })));
  }, []);

  const selectWithoutDuplicates = useCallback(() => {
    setItems(prev =>
      prev.map(item => {
        const nextSelected = item.duplicateStatus === 'NONE' && !item.isPending;
        return item.selected === nextSelected ? item : { ...item, selected: nextSelected };
      }),
    );
  }, []);

  const clearSelection = useCallback(() => {
    setItems(prev => prev.map(item => (item.selected ? { ...item, selected: false } : item)));
  }, []);

  const selectedCount = useMemo(
    () => items.reduce((acc, item) => (item.selected ? acc + 1 : acc), 0),
    [items],
  );

  const handleConfirmImport = useCallback(async () => {
    if (!preview) return;
    const selectedItems = items.filter(i => i.selected);
    if (selectedItems.length === 0) {
      Alert.alert('Нет выбранных операций', 'Отметьте хотя бы одну операцию для импорта.');
      return;
    }

    const missingCategory = selectedItems.find(item => {
      // Option A: unlinked transfers import cleanly without blocking; only EXPENSE/INCOME rows require a category
      return item.type !== 'TRANSFER' && !item.categoryId;
    });

    if (missingCategory) {
      Alert.alert(
        'Укажите категорию',
        `У операции «${missingCategory.merchant || missingCategory.note || `#${missingCategory.index}`}» не выбрана категория. Нажмите на неё, чтобы выбрать.`,
      );
      return;
    }

    const operationsPayload: StatementConfirmItemRequest[] = selectedItems.map(item => {
      const effectiveType: StatementOperationType = item.type;
      const isPairedTransfer = effectiveType === 'TRANSFER' && item.relatedAccountId !== null;
      const relatedAccount =
        isPairedTransfer && item.relatedAccountId !== null
          ? accountsById[item.relatedAccountId]
          : undefined;
      const resolvedTargetAmount =
        isPairedTransfer &&
        item.originalAmount !== null &&
        item.originalAmount !== undefined &&
        item.originalAmount > 0 &&
        item.originalCurrency &&
        relatedAccount?.currency &&
        item.originalCurrency.toUpperCase() === relatedAccount.currency.toUpperCase()
          ? Number(item.originalAmount)
          : null;

      return {
        type: effectiveType,
        transferDirection:
          effectiveType === 'TRANSFER' ? item.transferDirection ?? 'OUTGOING' : null,
        amount: Number(item.amount),
        currency: item.currency || preview.accountCurrency,
        categoryId: isPairedTransfer ? null : item.categoryId,
        relatedAccountId: isPairedTransfer ? item.relatedAccountId : null,
        targetAmount: resolvedTargetAmount,
        dateTime: item.dateTime,
        merchant: item.merchant || null,
        place: item.city || null,
        recipient: item.merchant || null,
        note: item.note ? item.note.slice(0, 255) : null,
        tagIds: null,
      };
    });

    try {
      setIsConfirming(true);
      const res = await confirmStatementImport({
        accountId: preview.accountId,
        operations: operationsPayload,
      });

      DeviceEventEmitter.emit('operation:saved', {
        source: 'statement-import',
        accountId: res.accountId,
        importedCount: res.importedCount,
      });

      const details = [
        `Импортировано операций: ${res.importedCount}`,
        res.transfersCreatedCount > 0 ? `Парных переводов: ${res.transfersCreatedCount}` : null,
        `Баланс счёта: ${formatMoney(res.updatedAccountBalance, preview.accountCurrency)}`,
      ]
        .filter(Boolean)
        .join('\n');

      Alert.alert('Импорт завершён', details, [
        {
          text: 'Готово',
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      Alert.alert('Ошибка импорта', err?.message || 'Не удалось сохранить операции');
    } finally {
      setIsConfirming(false);
    }
  }, [accountsById, items, preview, router]);

  const resetToUpload = useCallback(() => {
    setPreview(null);
    setItems([]);
    editingItemIndexRef.current = null;
  }, []);

  const keyExtractor = useCallback((item: EditableImportItem) => String(item.index), []);

  const renderOperationItem = useCallback(
    ({ item, index }: ListRenderItemInfo<EditableImportItem>) => {
      if (!preview) return null;
      return (
        <ImportOperationRow
          item={item}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          preview={preview}
          accountsById={accountsById}
          categoriesById={categoriesById}
          fallbackCurrency={fallbackCurrency}
          isDark={colors.isDark}
          textMain={colors.textMain}
          textSecondary={colors.textSecondary}
          dividerColor={colors.divider}
          neutralPillBg={neutralPillBg}
          warningBg={warningBg}
          warningText={warningText}
          onToggle={toggleItemSelected}
          onPress={handleOperationPress}
        />
      );
    },
    [
      accountsById,
      categoriesById,
      colors.divider,
      colors.isDark,
      colors.textMain,
      colors.textSecondary,
      fallbackCurrency,
      handleOperationPress,
      items.length,
      neutralPillBg,
      preview,
      toggleItemSelected,
      warningBg,
      warningText,
    ],
  );

  const listHeader = useMemo(() => {
    if (!preview) return null;

    const importedAccount = accountsById[preview.accountId];
    const periodLabel = formatPeriodRange(preview.periodFrom, preview.periodTo);
    const isBalanceOk = Boolean(preview.summary?.isBalanceVerified);
    const hasDiscrepancy =
      preview.summary?.discrepancy !== null && preview.summary?.discrepancy !== undefined;
    const hasBalanceCheck = isBalanceOk || hasDiscrepancy;
    const hasOpeningOrClosing =
      (preview.summary?.openingBalance !== null && preview.summary?.openingBalance !== undefined) ||
      (preview.summary?.closingBalance !== null && preview.summary?.closingBalance !== undefined);
    const allSelected = items.length > 0 && selectedCount === items.length;
    const noneSelected = selectedCount === 0;
    const safeNotices = sanitizeUserWarnings(preview.warnings);
    const hasAttentionNotice = safeNotices.some(w =>
      w.toLowerCase().includes('валюта выписки') || w.toLowerCase().includes('нескольким счетам'),
    );

    return (
      <>
        <SurfaceCard style={styles.bentoBlockSpacing} contentStyle={styles.sourceCardContent}>
          <View style={styles.sourceTopRow}>
            <CategoryIcon
              name={importedAccount?.icon || 'wallet'}
              color={importedAccount?.color || colors.iconPrimary}
              backgroundColor={colors.iconSurface}
              size={40}
            />
            <View style={styles.sourceTextWrap}>
              <Text style={[styles.sourceBankTitle, { color: colors.textMain }]} numberOfLines={1}>
                {preview.bankName || 'Банковская выписка'}
              </Text>
              <Text
                style={[styles.sourceMetaText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {preview.accountName} ({preview.accountCurrency})
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={resetToUpload}
              hitSlop={6}
              style={[styles.replaceFilePill, { backgroundColor: neutralPillBg }]}
            >
              <Ionicons name="swap-horizontal" size={14} color={colors.textMain} />
              <Text style={[styles.replaceFilePillText, { color: colors.textMain }]}>
                Файл
              </Text>
            </TouchableOpacity>
          </View>

          {periodLabel || hasBalanceCheck ? (
            <View style={styles.sourceFooterRow}>
              {periodLabel ? (
                <View style={[styles.metaChip, { backgroundColor: neutralPillBg }]}>
                  <Ionicons name="calendar-outline" size={13} color={colors.textSecondary} />
                  <Text
                    style={[styles.metaChipText, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {periodLabel}
                  </Text>
                </View>
              ) : null}

              {hasBalanceCheck ? (
                <View
                  style={[
                    styles.metaChip,
                    { backgroundColor: isBalanceOk ? successBg : warningBg },
                  ]}
                >
                  <Ionicons
                    name={isBalanceOk ? 'checkmark-circle' : 'warning'}
                    size={14}
                    color={isBalanceOk ? primaryColor : warningText}
                  />
                  <Text
                    style={[
                      styles.metaChipText,
                      { color: isBalanceOk ? primaryColor : warningText },
                    ]}
                    numberOfLines={1}
                  >
                    {isBalanceOk
                      ? 'Баланс сошёлся'
                      : `Расхождение ${formatMoney(preview.summary?.discrepancy, preview.statementCurrency)}`}
                  </Text>
                </View>
              ) : (
                <View style={[styles.metaChip, { backgroundColor: neutralPillBg }]}>
                  <Ionicons name="information-circle-outline" size={14} color={colors.textSecondary} />
                  <Text style={[styles.metaChipText, { color: colors.textSecondary }]} numberOfLines={1}>
                    Остаток не указан
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          {hasOpeningOrClosing ? (
            <View style={styles.sourceFooterRow}>
              <Text style={[styles.metaChipText, { color: colors.textSecondary }]} numberOfLines={1}>
                {`Остаток: ${
                  preview.summary?.openingBalance !== null && preview.summary?.openingBalance !== undefined
                    ? formatMoney(preview.summary.openingBalance, preview.statementCurrency)
                    : '—'
                } → ${
                  preview.summary?.closingBalance !== null && preview.summary?.closingBalance !== undefined
                    ? formatMoney(preview.summary.closingBalance, preview.statementCurrency)
                    : '—'
                }`}
              </Text>
            </View>
          ) : null}
        </SurfaceCard>

        {preview.summary ? (
          <View style={[styles.bentoRow, styles.bentoBlockSpacing]}>
            <SurfaceCard style={styles.bentoHalfCard} contentStyle={styles.flowCardContent}>
              <View style={styles.flowHeaderRow}>
                <View style={[styles.flowIconBadge, { backgroundColor: successBg }]}>
                  <Ionicons name="arrow-down" size={13} color={primaryColor} />
                </View>
                <Text style={[styles.flowLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  Поступления
                </Text>
              </View>
              <Text
                style={[styles.flowAmount, { color: primaryColor }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                +{formatMoney(preview.summary.totalIncome, preview.statementCurrency)}
              </Text>
            </SurfaceCard>

            <SurfaceCard style={styles.bentoHalfCard} contentStyle={styles.flowCardContent}>
              <View style={styles.flowHeaderRow}>
                <View style={[styles.flowIconBadge, { backgroundColor: neutralPillBg }]}>
                  <Ionicons name="arrow-up" size={13} color={colors.textMain} />
                </View>
                <Text style={[styles.flowLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  Списания
                </Text>
              </View>
              <Text
                style={[styles.flowAmount, { color: colors.textMain }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                −{formatMoney(preview.summary.totalExpense, preview.statementCurrency)}
              </Text>
            </SurfaceCard>
          </View>
        ) : null}

        <SurfaceCard style={styles.bentoBlockSpacing} contentStyle={styles.metricsStripContent}>
          <View style={styles.metricCell}>
            <Text style={[styles.metricValue, { color: colors.textMain }]}>
              {preview.totalOperations}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Операций</Text>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

          <View style={styles.metricCell}>
            <Text style={[styles.metricValue, { color: colors.textMain }]}>
              {preview.transferCount}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Переводов</Text>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

          <View style={styles.metricCell}>
            <Text
              style={[
                styles.metricValue,
                { color: preview.duplicateCount > 0 ? warningText : colors.textMain },
              ]}
            >
              {preview.duplicateCount}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Дубликатов</Text>
          </View>
        </SurfaceCard>

        {safeNotices.length > 0 ? (
          <View
            style={[
              styles.warningsCard,
              { backgroundColor: hasAttentionNotice ? warningBg : neutralPillBg },
            ]}
          >
            <Ionicons
              name={hasAttentionNotice ? 'alert-circle-outline' : 'information-circle-outline'}
              size={18}
              color={hasAttentionNotice ? warningText : colors.textSecondary}
              style={styles.warningIcon}
            />
            <View style={styles.warningsList}>
              {safeNotices.map((w, idx) => (
                <Text
                  key={idx}
                  style={[
                    styles.warningLine,
                    { color: hasAttentionNotice ? warningText : colors.textSecondary },
                  ]}
                >
                  {w}
                </Text>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.selectionToolbar}>
          <Text style={[styles.selectionCounter, { color: colors.textSecondary }]}>
            Выбрано {selectedCount} из {items.length}
          </Text>
          <View style={styles.selectionActions}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={selectWithoutDuplicates}
              style={[styles.filterPill, { backgroundColor: neutralPillBg }]}
            >
              <Text style={[styles.filterPillText, { color: colors.textMain }]}>Новые</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={selectAllItems}
              style={[
                styles.filterPill,
                { backgroundColor: allSelected ? activePillBg : neutralPillBg },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: allSelected ? activePillText : colors.textMain },
                ]}
              >
                Все
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={clearSelection}
              style={[
                styles.filterPill,
                { backgroundColor: noneSelected ? activePillBg : neutralPillBg },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: noneSelected ? activePillText : colors.textSecondary },
                ]}
              >
                Снять
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </>
    );
  }, [
    accountsById,
    activePillBg,
    activePillText,
    clearSelection,
    colors.divider,
    colors.iconPrimary,
    colors.iconSurface,
    colors.textMain,
    colors.textSecondary,
    items.length,
    neutralPillBg,
    preview,
    primaryColor,
    resetToUpload,
    selectAllItems,
    selectWithoutDuplicates,
    selectedCount,
    successBg,
    warningBg,
    warningText,
  ]);

  const listEmpty = useMemo(
    () => (
      <SurfaceCard style={styles.cardSpacing} contentStyle={styles.historyCardContent}>
        <View style={styles.emptyRow}>
          <Ionicons name="calendar-outline" size={24} color={colors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: colors.textMain }]}>
            Операции отсутствуют
          </Text>
        </View>
      </SurfaceCard>
    ),
    [colors.textMain, colors.textSecondary],
  );

  const listFooter = useMemo(() => {
    const canConfirm = !isConfirming && selectedCount > 0;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={handleConfirmImport}
        disabled={!canConfirm}
        style={[
          styles.primaryButton,
          { backgroundColor: canConfirm ? activePillBg : neutralPillBg },
        ]}
      >
        {isConfirming ? (
          <ActivityIndicator color={colors.textSecondary} />
        ) : (
          <Ionicons
            name="checkmark-done"
            size={20}
            color={canConfirm ? activePillText : colors.textSecondary}
          />
        )}
        <Text
          style={[
            styles.primaryButtonText,
            { color: canConfirm ? activePillText : colors.textSecondary },
          ]}
        >
          {isConfirming ? 'Импортируем...' : `Импортировать (${selectedCount})`}
        </Text>
      </TouchableOpacity>
    );
  }, [
    activePillBg,
    activePillText,
    colors.textSecondary,
    handleConfirmImport,
    isConfirming,
    neutralPillBg,
    selectedCount,
  ]);

  if (loadingInit) {
    return (
      <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
        <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={primaryColor} />
        </View>
      </View>
    );
  }

  const canParse = !isParsing && Boolean(selectedAccountId) && Boolean(selectedFile);

  return (
    <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      {!preview ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === 'ios' ? 24 : insets.bottom + 24 },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.sectionCaption, { color: colors.textSecondary }]}>
            Счёт для импорта
          </Text>
          <SurfaceCard style={styles.uploadCardSpacing} contentStyle={styles.uploadAccountCard}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={openImportAccountPicker}
              disabled={isParsing}
              style={styles.uploadAccountRow}
            >
              <CategoryIcon
                name={selectedAccount?.icon || 'wallet'}
                color={selectedAccount?.color || colors.iconPrimary}
                backgroundColor={colors.iconSurface}
                size={40}
              />
              <View style={styles.uploadAccountTextWrap}>
                <Text
                  style={[styles.uploadAccountName, { color: colors.textMain }]}
                  numberOfLines={1}
                >
                  {selectedAccount ? selectedAccount.name : 'Выберите счёт'}
                </Text>
                <Text
                  style={[styles.uploadAccountMeta, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {selectedAccount
                    ? `${formatMoney(selectedAccount.balance, selectedAccount.currency)} · ${selectedAccount.currency}`
                    : 'Нажмите, чтобы выбрать или создать'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </SurfaceCard>
          <Text style={[styles.sectionHelperText, { color: colors.textSecondary }]}>
            Дубликаты и переводы между счетами проверятся автоматически
          </Text>

          <Text style={[styles.sectionCaption, { color: colors.textSecondary }]}>Выписка</Text>
          <SurfaceCard style={styles.uploadFileCardSpacing} contentStyle={styles.uploadFileCard}>
            {selectedFile ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handlePickDocument}
                disabled={isParsing}
                style={styles.selectedFileRow}
              >
                <View style={[styles.fileStatusBadge, { backgroundColor: successBg }]}>
                  <Ionicons name="document-text" size={20} color={primaryColor} />
                </View>
                <View style={styles.uploadAccountTextWrap}>
                  <Text
                    style={[styles.selectedFileName, { color: colors.textMain }]}
                    numberOfLines={1}
                  >
                    {selectedFile.name}
                  </Text>
                  <Text
                    style={[styles.selectedFileMeta, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {[getFileFormatLabel(selectedFile), formatFileSize(selectedFile.size)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <View style={[styles.replaceFilePill, { backgroundColor: neutralPillBg }]}>
                  <Text style={[styles.replaceFilePillText, { color: colors.textMain }]}>
                    Заменить
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handlePickDocument}
                disabled={isParsing}
                style={styles.emptyFileTrigger}
              >
                <View style={[styles.uploadIconCircle, { backgroundColor: neutralPillBg }]}>
                  <Ionicons name="cloud-upload-outline" size={24} color={colors.textMain} />
                </View>
                <Text style={[styles.uploadFileTitle, { color: colors.textMain }]}>
                  Выбрать файл выписки
                </Text>
                <Text style={[styles.uploadFileSubtitle, { color: colors.textSecondary }]}>
                  Документ из банка или скриншот операций
                </Text>
                <View style={styles.formatChipsRow}>
                  {SUPPORTED_FORMAT_LABELS.map(fmt => (
                    <View
                      key={fmt}
                      style={[styles.formatChip, { backgroundColor: neutralPillBg }]}
                    >
                      <Text style={[styles.formatChipText, { color: colors.textSecondary }]}>
                        {fmt}
                      </Text>
                    </View>
                  ))}
                </View>
              </TouchableOpacity>
            )}
          </SurfaceCard>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleParseStatement}
            disabled={!canParse}
            style={[
              styles.primaryButton,
              { backgroundColor: canParse ? activePillBg : neutralPillBg },
            ]}
          >
            {isParsing ? (
              <ActivityIndicator color={colors.textSecondary} />
            ) : (
              <MaterialCommunityIcons
                name="auto-fix"
                size={19}
                color={canParse ? activePillText : colors.textSecondary}
              />
            )}
            <Text
              style={[
                styles.primaryButtonText,
                { color: canParse ? activePillText : colors.textSecondary },
              ]}
            >
              {isParsing ? 'Разбираем выписку...' : 'Распознать выписку'}
            </Text>
          </TouchableOpacity>

          {isParsing ? (
            <Text style={[styles.parsingHint, { color: colors.textSecondary }]}>
              Извлекаем операции, подбираем категории и проверяем дубликаты. Это может занять до минуты.
            </Text>
          ) : null}
        </ScrollView>
      ) : (
        <FlatList
          style={styles.scroll}
          data={items}
          keyExtractor={keyExtractor}
          renderItem={renderOperationItem}
          ListHeaderComponent={listHeader ?? undefined}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === 'ios' ? 24 : insets.bottom + 24 },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={30}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  cardSpacing: {
    marginBottom: 14,
  },
  bentoBlockSpacing: {
    marginBottom: 10,
  },
  historyCardContent: {
    paddingVertical: 6,
  },
  // Revolut-style upload step
  sectionCaption: {
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
    marginBottom: 8,
  },
  sectionHelperText: {
    fontSize: 12,
    lineHeight: 16,
    marginLeft: 6,
    marginRight: 6,
    marginTop: 7,
    marginBottom: 18,
  },
  uploadCardSpacing: {
    marginBottom: 0,
  },
  uploadAccountCard: {
    padding: 0,
  },
  uploadAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  uploadAccountTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  uploadAccountName: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  uploadAccountMeta: {
    fontSize: 13,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  uploadFileCardSpacing: {
    marginBottom: 18,
  },
  uploadFileCard: {
    padding: 0,
  },
  emptyFileTrigger: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 26,
    paddingHorizontal: 16,
  },
  uploadIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  uploadFileTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  uploadFileSubtitle: {
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  formatChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  formatChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  formatChipText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  selectedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  fileStatusBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedFileName: {
    fontSize: 15,
    fontWeight: '600',
  },
  selectedFileMeta: {
    fontSize: 13,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  // Revolut-style preview source card
  sourceCardContent: {
    padding: 14,
  },
  sourceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sourceTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  sourceBankTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sourceMetaText: {
    fontSize: 13,
    marginTop: 2,
  },
  replaceFilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  replaceFilePillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sourceFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  metaChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  // 2-column Cashflow Bento
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoHalfCard: {
    flex: 1,
  },
  flowCardContent: {
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  flowHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 8,
  },
  flowIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowLabel: {
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  flowAmount: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  // 3-column Metrics Strip
  metricsStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  // Warnings card
  warningsCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  warningIcon: {
    marginTop: 1,
  },
  warningsList: {
    flex: 1,
    gap: 4,
  },
  warningLine: {
    fontSize: 13,
    lineHeight: 18,
  },
  // Selection toolbar
  selectionToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  selectionCounter: {
    fontSize: 14,
    fontWeight: '600',
  },
  selectionActions: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  // Virtualized operations card
  cardRowBase: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  cardRowDark: {
    backgroundColor: 'rgba(30, 34, 44, 0.78)',
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  cardRowLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  cardRowFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 6,
  },
  cardRowLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    paddingBottom: 6,
    marginBottom: 14,
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  // Revolut pill CTA button
  primaryButton: {
    marginTop: 4,
    marginBottom: 12,
    height: 54,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  parsingHint: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
  selectableRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  unselectedRow: {
    opacity: 0.45,
  },
  checkboxButton: {
    marginTop: 14,
    height: 44,
    paddingLeft: 16,
    paddingRight: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  operationRowContainer: {
    flex: 1,
    minWidth: 0,
    marginLeft: -6,
  },
  inlineBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingLeft: 106,
    paddingRight: 16,
    paddingBottom: 10,
    marginTop: -6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  badgeDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 106,
    marginRight: 16,
  },
});