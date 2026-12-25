import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { probeServerReachability } from '@/core/offline';
import { useAccountsQuery } from '@/entities/account/queries';
import { useCategoriesQuery } from '@/entities/category/queries';
import {
  useConfirmStatementImportMutation,
  usePreviewStatementMutation,
} from '@/entities/statement/queries';
import { useMainCurrency } from '@/currency/CurrencyContext';
import {
  usePickerSessionStore,
  type PickedAccount,
  type PickedCategory,
} from '@/features/pickers';
import { getUserFacingErrorMessage } from '@/services/http/ApiError';
import type { AccountResponse, CategoryDto } from '@/types';
import type { StatementPreviewResponse, StatementUploadFile } from '@/types/statement';
import {
  applyPickedCategoryToItems,
  applyPickedRelatedAccountToItems,
  buildConfirmOperationsPayload,
  findMissingCategoryItem,
  formatMoney,
  mapPreviewToEditableItems,
} from '../domain/statementImportHelpers';
import {
  DEFAULT_MAIN_CURRENCY,
  SUPPORTED_MIME_TYPES,
  type EditableImportItem,
} from '../types';

export function useStatementImport() {
  const router = useRouter();
  const { mainCurrency } = useMainCurrency();
  const fallbackCurrency = (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase();

  const accountsQuery = useAccountsQuery();
  const categoriesQuery = useCategoriesQuery();
  const { refetch: refetchAccounts } = accountsQuery;
  const { refetch: refetchCategories } = categoriesQuery;
  const { mutateAsync: previewStatementAsync } = usePreviewStatementMutation();
  const { mutateAsync: confirmStatementImportAsync } = useConfirmStatementImportMutation();

  const registerAccountPicker = usePickerSessionStore(s => s.registerAccountPicker);
  const registerCategoryPicker = usePickerSessionStore(s => s.registerCategoryPicker);

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<StatementUploadFile | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [preview, setPreview] = useState<StatementPreviewResponse | null>(null);
  const [items, setItems] = useState<EditableImportItem[]>([]);

  const accounts = useMemo<AccountResponse[]>(
    () => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []),
    [accountsQuery.data],
  );

  const categories = useMemo<CategoryDto[]>(
    () => (Array.isArray(categoriesQuery.data) ? categoriesQuery.data : []),
    [categoriesQuery.data],
  );

  const loadingInit = accountsQuery.isLoading || categoriesQuery.isLoading;

  useEffect(() => {
    if (accounts.length > 0) {
      setSelectedAccountId(prev => prev ?? accounts[0].id);
    }
  }, [accounts]);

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

  const selectedCount = useMemo(
    () => items.reduce((acc, item) => acc + (item.selected ? 1 : 0), 0),
    [items],
  );

  const ensureAccountLoaded = useCallback(
    (picked: PickedAccount) => {
      if (!accountsById[picked.id]) {
        refetchAccounts().catch(() => undefined);
      }
    },
    [accountsById, refetchAccounts],
  );

  const ensureCategoryLoaded = useCallback(
    (picked: PickedCategory) => {
      if (!categoriesById[Number(picked.id)]) {
        refetchCategories().catch(() => undefined);
      }
    },
    [categoriesById, refetchCategories],
  );

  const openImportAccountPicker = useCallback(() => {
    const pickerSessionId = registerAccountPicker(picked => {
      if (!picked?.id) return;
      setSelectedAccountId(picked.id);
      ensureAccountLoaded(picked);
    });
    router.push({
      pathname: '/transactions/new/account',
      params: {
        pickerSessionId,
        selectedId: selectedAccountId !== null ? String(selectedAccountId) : '',
      },
    });
  }, [ensureAccountLoaded, registerAccountPicker, router, selectedAccountId]);

  const openCategoryPickerForItem = useCallback(
    (item: EditableImportItem) => {
      const targetIndex = item.index;
      const expectedType =
        item.type === 'INCOME' ||
        (item.type === 'TRANSFER' && item.transferDirection === 'INCOMING')
          ? 'income'
          : 'expense';

      const pickerSessionId = registerCategoryPicker(picked => {
        if (!picked?.id) return;
        setItems(prev => applyPickedCategoryToItems(prev, targetIndex, picked));
        ensureCategoryLoaded(picked);
      });

      router.push({
        pathname: '/transactions/new/category',
        params: {
          pickerSessionId,
          type: expectedType,
          selectedId: item.categoryId !== null ? String(item.categoryId) : '',
        },
      });
    },
    [ensureCategoryLoaded, registerCategoryPicker, router],
  );

  const openRelatedAccountPickerForItem = useCallback(
    (item: EditableImportItem) => {
      const targetIndex = item.index;
      const excludeId = preview?.accountId ?? selectedAccountId;

      const pickerSessionId = registerAccountPicker(picked => {
        if (!picked?.id) return;
        setItems(prev => applyPickedRelatedAccountToItems(prev, targetIndex, picked));
        ensureAccountLoaded(picked);
      });

      router.push({
        pathname: '/transactions/new/account',
        params: {
          pickerSessionId,
          selectedId: item.relatedAccountId !== null ? String(item.relatedAccountId) : '',
          excludeId: excludeId !== null ? String(excludeId) : '',
        },
      });
    },
    [ensureAccountLoaded, preview?.accountId, registerAccountPicker, router, selectedAccountId],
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
    } catch (err: unknown) {
      Alert.alert(
        'Ошибка выбора файла',
        getUserFacingErrorMessage(err, 'Не удалось открыть файловый менеджер'),
      );
    }
  }, []);

  const handleParseStatement = useCallback(async () => {
    if (!selectedAccountId) {
      Alert.alert('Выберите счёт', 'Укажите счёт, к которому относится банковская выписка.');
      return;
    }
    if (!selectedFile) {
      Alert.alert('Выберите файл', 'Прикрепите выписку в формате PDF, CSV, XLSX, PNG или JPG.');
      return;
    }

    try {
      setIsParsing(true);
      const reachable = await probeServerReachability(2500);
      if (!reachable) {
        Alert.alert(
          'Нет подключения к интернету',
          'Разбор банковских выписок доступен только при подключении к интернету.',
        );
        return;
      }
      const response = await previewStatementAsync({
        accountId: selectedAccountId,
        file: selectedFile,
      });
      setPreview(response);
      setItems(mapPreviewToEditableItems(response));
    } catch (err: unknown) {
      Alert.alert(
        'Не удалось разобрать выписку',
        getUserFacingErrorMessage(
          err,
          'Проверьте формат файла и попробуйте ещё раз чуть позже.',
        ),
      );
    } finally {
      setIsParsing(false);
    }
  }, [previewStatementAsync, selectedAccountId, selectedFile]);

  const toggleItemSelected = useCallback((index: number) => {
    setItems(prev =>
      prev.map(item => (item.index === index ? { ...item, selected: !item.selected } : item)),
    );
  }, []);

  const selectAllItems = useCallback(() => {
    setItems(prev => prev.map(item => ({ ...item, selected: true })));
  }, []);

  const clearSelection = useCallback(() => {
    setItems(prev => prev.map(item => ({ ...item, selected: false })));
  }, []);

  const selectWithoutDuplicates = useCallback(() => {
    setItems(prev =>
      prev.map(item => ({
        ...item,
        selected: item.duplicateStatus === 'NONE' && !item.isPending,
      })),
    );
  }, []);

  const handleConfirmImport = useCallback(async () => {
    if (!preview) return;
    const selectedItems = items.filter(item => item.selected);
    if (selectedItems.length === 0) {
      Alert.alert('Нет выбранных операций', 'Отметьте хотя бы одну операцию для импорта.');
      return;
    }

    const missingCategory = findMissingCategoryItem(selectedItems);
    if (missingCategory) {
      Alert.alert(
        'Укажите категорию',
        `У операции «${missingCategory.merchant || missingCategory.note || `#${missingCategory.index}`}» не выбрана категория. Нажмите на неё, чтобы выбрать.`,
      );
      return;
    }

    const operationsPayload = buildConfirmOperationsPayload(
      selectedItems,
      preview,
      accountsById,
    );

    try {
      setIsConfirming(true);
      const reachable = await probeServerReachability(2500);
      if (!reachable) {
        Alert.alert(
          'Нет подключения к интернету',
          'Импорт операций из выписки доступен только при подключении к интернету.',
        );
        return;
      }
      const res = await confirmStatementImportAsync({
        accountId: preview.accountId,
        operations: operationsPayload,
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
    } catch (err: unknown) {
      Alert.alert(
        'Ошибка импорта',
        getUserFacingErrorMessage(err, 'Не удалось сохранить операции'),
      );
    } finally {
      setIsConfirming(false);
    }
  }, [accountsById, confirmStatementImportAsync, items, preview, router]);

  const resetToUpload = useCallback(() => {
    setPreview(null);
    setItems([]);
  }, []);

  return {
    fallbackCurrency,
    loadingInit,
    accountsById,
    categoriesById,
    selectedAccountId,
    selectedAccount,
    selectedFile,
    isParsing,
    isConfirming,
    preview,
    items,
    selectedCount,
    openImportAccountPicker,
    handlePickDocument,
    handleParseStatement,
    toggleItemSelected,
    selectAllItems,
    clearSelection,
    selectWithoutDuplicates,
    handleOperationPress,
    handleConfirmImport,
    resetToUpload,
  };
}

