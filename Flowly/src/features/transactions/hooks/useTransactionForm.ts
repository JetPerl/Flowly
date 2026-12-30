import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useQueryClient } from '@tanstack/react-query';
import { useAccountsQuery } from '@/entities/account/queries';
import { getCategories } from '@/entities/category/api';
import { useCategoriesQuery } from '@/entities/category/queries';
import { queryKeys } from '@/core/query/queryKeys';
import {
  useCreateOperationMutation,
  useDeleteOperationMutation,
  useOperationQuery,
  usePatchOperationMutation,
} from '@/entities/operation/queries';
import {
  cacheRemoteMedia,
  getIsOnline,
  isLocalFileUri,
  resolveMediaUriSync,
} from '@/core/offline';
import { getRates } from '@/entities/rates/api';
import { useRatesQuery } from '@/entities/rates/queries';
import { API_BASE_URL, getUserFacingErrorMessage } from '@/services/http';
import { pickAndPrepareReceiptPhoto } from '@/services/media/imageService';
import { useFirstOperationTourStore } from '@/features/onboarding/store/firstOperationTourStore';
import { useToast } from '@/shared/ui';
import { DEFAULT_MAIN_CURRENCY, getCurrencySymbol } from '@/utils/currency';
import { sanitizeNumericInput } from '@/utils/formatters';
import {
  buildRegularOperationPayload,
  buildTransactionFormSnapshot,
  buildTransferCreatePayload,
  buildTransferPatchPayload,
  computeTransferRate,
  convertAmountByRates,
  formatConvertedPreviewLabel,
  formatTransferRateLabel,
  hasTransactionFormChanges,
  normalizeAmountText,
  OPERATION_TYPES,
  parseHydratedOperationParam,
  validateTransactionDraft,
  type TransactionFormSnapshot,
} from '../domain/transactionFormHelpers';

function formatEditableNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export interface UseTransactionFormOptions {
  hasPendingExpression?: boolean;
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

export function useTransactionForm(options?: UseTransactionFormOptions) {
  const hasPendingExpression = Boolean(options?.hasPendingExpression);
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const { showToast } = useToast();
  const { mainCurrency } = useMainCurrency();

  const {
    draft,
    setAmount,
    setType,
    setCategory,
    setAccount,
    setTargetAccount,
    setNote,
    setRecipient,
    setPlace,
    setTags,
    setDate,
    amountCurrencySymbol,
    formattedDateLabel,
    resetDraft,
    saveDraft,
  } = useTransactionDraft();

  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [existingOperationId, setExistingOperationId] = useState<number | null>(null);
  const [existingTransferOperationIds, setExistingTransferOperationIds] = useState<string[]>([]);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const [activeTransferField, setActiveTransferField] = useState<'source' | 'target'>('source');
  const [customTargetAmount, setCustomTargetAmount] = useState('');
  const [isDuplicated, setIsDuplicated] = useState(() => params?.duplicate === '1');
  const [hydratedBaseline, setHydratedBaseline] = useState<TransactionFormSnapshot | null>(null);
  const [allowCloseWithoutPrompt, setAllowCloseWithoutPrompt] = useState(false);
  const [isNativeDismissing, setIsNativeDismissing] = useState(false);

  const initialDateRef = useRef<Date>(draft.date);
  const prevOperationParam = useRef<string | null>(null);
  const hydratedOperationIdRef = useRef<string | null>(null);
  const discardAlertOpenRef = useRef(false);
  const initialDefaultAccountIdRef = useRef<number | null>(null);
  const initialDefaultTargetAccountIdRef = useRef<number | null>(null);
  const initialDefaultCategoryIdRef = useRef<number | null>(null);
  const initialAccountAppliedRef = useRef(false);
  const shouldPreventCloseRef = useRef(false);

  const isTransfer = draft.type === 'transfer';
  const isEditingRoute = Boolean(params?.operation || params?.operationId);
  const isDuplicateRoute = params?.duplicate === '1';
  const mainCurrencyCode = useMemo(
    () => (mainCurrency || DEFAULT_MAIN_CURRENCY).toUpperCase(),
    [mainCurrency],
  );

  const paramOperationId = params?.operationId ? String(params.operationId) : null;
  const catType = draft.type === 'income' ? 'INCOME' : 'EXPENSE';

  const accountsQuery = useAccountsQuery();
  const categoriesQuery = useCategoriesQuery(catType, !isTransfer);
  const ratesQuery = useRatesQuery();
  const operationByIdQuery = useOperationQuery(paramOperationId, Boolean(paramOperationId));
  const queryClient = useQueryClient();

  // Warm both category trees so opening the Category modal & switching tabs is instant
  useEffect(() => {
    if (!getIsOnline()) return;
    const types = ['EXPENSE', 'INCOME'] as const;
    types.forEach(type => {
      queryClient.prefetchQuery({
        queryKey: queryKeys.categories.list({
          type,
          includeHidden: false,
          asTree: true,
        }),
        queryFn: ({ signal }) =>
          getCategories(type, signal, { includeHidden: false, asTree: true }),
        staleTime: 5 * 60_000,
      });
    });
  }, [queryClient]);

  const { mutateAsync: createOperationAsync } = useCreateOperationMutation();
  const { mutateAsync: patchOperationAsync } = usePatchOperationMutation();
  const { mutateAsync: deleteOperationAsync } = useDeleteOperationMutation();

  const ratesMap = ratesQuery.data ?? null;

  const initialTypeFromParams = useMemo(() => {
    const raw = params?.type;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value === 'income' || value === 'expense' || value === 'transfer') {
      return value;
    }
    return null;
  }, [params?.type]);
  const [initialTypeApplied, setInitialTypeApplied] = useState(
    () => !initialTypeFromParams || isEditingRoute,
  );

  const initialAccountIdFromParams = useMemo(() => {
    const raw = params?.accountId;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value) return null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return parsed;
  }, [params?.accountId]);

  const skipDefaultAccountFromParams = useMemo(() => {
    const raw = params?.skipDefaultAccount;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return value === '1';
  }, [params?.skipDefaultAccount]);

  const skipDefaultTargetAccountFromParams = useMemo(() => {
    const raw = params?.skipDefaultTargetAccount;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return value === '1';
  }, [params?.skipDefaultTargetAccount]);

  const selectedSegmentIndex = useMemo(() => {
    const idx = OPERATION_TYPES.indexOf(draft.type);
    return idx !== -1 ? idx : 0;
  }, [draft.type]);

  const handleAmountChange = useCallback(
    (text: string) => {
      setActiveTransferField('source');
      setCustomTargetAmount('');
      setAmount(normalizeAmountText(text));
    },
    [setAmount],
  );

  const sourceCurrencyCode = useMemo(
    () =>
      (
        draft.account?.currency ||
        draft.currency ||
        mainCurrencyCode
      ).toUpperCase(),
    [draft.account?.currency, draft.currency, mainCurrencyCode],
  );

  const targetCurrencyCode = useMemo(
    () =>
      (
        draft.targetAccount?.currency ||
        sourceCurrencyCode
      ).toUpperCase(),
    [draft.targetAccount?.currency, sourceCurrencyCode],
  );

  const transferRate = useMemo(
    () =>
      computeTransferRate(
        sourceCurrencyCode,
        targetCurrencyCode,
        ratesMap,
        mainCurrencyCode,
      ),
    [mainCurrencyCode, ratesMap, sourceCurrencyCode, targetCurrencyCode],
  );

  const transferRateLabel = useMemo(
    () =>
      formatTransferRateLabel(
        sourceCurrencyCode,
        targetCurrencyCode,
        transferRate,
      ),
    [sourceCurrencyCode, targetCurrencyCode, transferRate],
  );

  const operationRateToMain = useMemo(
    () =>
      computeTransferRate(
        sourceCurrencyCode,
        mainCurrencyCode,
        ratesMap,
        mainCurrencyCode,
      ),
    [mainCurrencyCode, ratesMap, sourceCurrencyCode],
  );

  const headerRateLabel = useMemo(() => {
    if (isTransfer) {
      return transferRateLabel;
    }
    return formatTransferRateLabel(
      sourceCurrencyCode,
      mainCurrencyCode,
      operationRateToMain,
    );
  }, [
    isTransfer,
    mainCurrencyCode,
    operationRateToMain,
    sourceCurrencyCode,
    transferRateLabel,
  ]);

  const handleTargetAmountChange = useCallback(
    (text: string) => {
      const normalized = normalizeAmountText(text);
      setActiveTransferField('target');
      setCustomTargetAmount(normalized);

      const numericTarget = Number(sanitizeNumericInput(normalized));
      if (!normalized || !Number.isFinite(numericTarget) || numericTarget <= 0) {
        setAmount('');
        return;
      }
      const convertedSource = convertAmountByRates(
        numericTarget,
        targetCurrencyCode,
        sourceCurrencyCode,
        ratesMap,
        mainCurrencyCode,
      );
      setAmount(formatEditableNumber(convertedSource));
    },
    [mainCurrencyCode, ratesMap, setAmount, sourceCurrencyCode, targetCurrencyCode],
  );

  const handleSwapTransferAccounts = useCallback(() => {
    if (!draft.account && !draft.targetAccount) return;
    const prevFrom = draft.account;
    const prevTo = draft.targetAccount;
    setActiveTransferField('source');
    setCustomTargetAmount('');
    setAccount(prevTo);
    setTargetAccount(prevFrom);
  }, [draft.account, draft.targetAccount, setAccount, setTargetAccount]);

  const handleSegmentChange = useCallback(
    (selectedIndex: number) => {
      const nextType = OPERATION_TYPES[selectedIndex];
      if (nextType && nextType !== draft.type) {
        setType(nextType);
        if (nextType !== 'transfer') {
          setCategory(undefined);
        }
      }
    },
    [draft.type, setCategory, setType],
  );

  const toggleDatePicker = useCallback(() => {
    setDatePickerVisible(prev => !prev);
  }, []);

  const togglePinned = useCallback(() => {
    setIsPinned(prev => !prev);
  }, []);

  useEffect(() => {
    if (isTransfer) {
      setCategory(undefined);
    }
  }, [isTransfer, setCategory]);

  useEffect(() => {
    if (!initialTypeFromParams || params?.operation || params?.operationId) {
      setInitialTypeApplied(true);
      return;
    }
    initialDefaultCategoryIdRef.current = null;
    setType(initialTypeFromParams);
    setCategory(undefined);
    setInitialTypeApplied(true);
  }, [initialTypeFromParams, params?.operation, params?.operationId, setCategory, setType]);

  // Preselect default account, target account (on transfer), and category from TanStack Query cache
  useEffect(() => {
    if (isEditingRoute && !hydratedBaseline) return;
    if (!isEditingRoute && initialAccountAppliedRef.current) return;
    if (
      !isEditingRoute &&
      skipDefaultAccountFromParams &&
      initialAccountIdFromParams === null
    ) {
      initialAccountAppliedRef.current = true;
      return;
    }
    if (!Array.isArray(accountsQuery.data) || accountsQuery.data.length === 0) return;
    if (!draft.account) {
      const target =
        !isEditingRoute && initialAccountIdFromParams !== null
          ? (accountsQuery.data.find(a => a.id === initialAccountIdFromParams) ??
            (skipDefaultAccountFromParams ? undefined : accountsQuery.data[0]))
          : accountsQuery.data[0];
      if (!isEditingRoute) {
        initialAccountAppliedRef.current = true;
      }
      if (!target) return;
      if (!isEditingRoute && initialDefaultAccountIdRef.current === null) {
        initialDefaultAccountIdRef.current = target.id;
      }
      setAccount({
        id: target.id,
        name: target.name || 'Счёт',
        currency: target.currency,
        icon: target.icon || undefined,
        color: target.color || undefined,
        balance:
          typeof target.balance === 'number'
            ? target.balance
            : Number(target.balance) || null,
      });
    }
  }, [
    accountsQuery.data,
    draft.account,
    hydratedBaseline,
    initialAccountIdFromParams,
    isEditingRoute,
    setAccount,
    skipDefaultAccountFromParams,
  ]);

  useEffect(() => {
    if (isEditingRoute && !hydratedBaseline) return;
    if (!isEditingRoute && skipDefaultTargetAccountFromParams) return;
    if (!isTransfer || draft.targetAccount) return;
    if (!Array.isArray(accountsQuery.data) || accountsQuery.data.length < 2) return;
    const candidate =
      accountsQuery.data.find(a => a.id !== draft.account?.id) ?? accountsQuery.data[1];
    if (!candidate) return;
    if (!isEditingRoute && initialDefaultTargetAccountIdRef.current === null) {
      initialDefaultTargetAccountIdRef.current = candidate.id;
    }
    setTargetAccount({
      id: candidate.id,
      name: candidate.name || 'Счёт',
      currency: candidate.currency,
      icon: candidate.icon || undefined,
      color: candidate.color || undefined,
      balance:
        typeof candidate.balance === 'number'
          ? candidate.balance
          : Number(candidate.balance) || null,
    });
  }, [
    accountsQuery.data,
    draft.account?.id,
    draft.targetAccount,
    hydratedBaseline,
    isEditingRoute,
    isTransfer,
    setTargetAccount,
    skipDefaultTargetAccountFromParams,
  ]);

  useEffect(() => {
    if (isEditingRoute && !hydratedBaseline) return;
    if (!isEditingRoute && !initialTypeApplied) {
      return;
    }
    if (
      !draft.category &&
      !isTransfer &&
      Array.isArray(categoriesQuery.data) &&
      categoriesQuery.data.length > 0
    ) {
      const first = categoriesQuery.data[0];
      if (!isEditingRoute && initialDefaultCategoryIdRef.current === null) {
        initialDefaultCategoryIdRef.current = first.id;
      }
      setCategory({
        id: first.id,
        name: first.name,
        icon: first.icon || undefined,
        color: first.color || undefined,
        parentName: null,
      });
    }
  }, [
    categoriesQuery.data,
    draft.category,
    draft.type,
    hydratedBaseline,
    initialTypeApplied,
    isEditingRoute,
    isTransfer,
    setCategory,
  ]);

  // Hydrate from serialized `operation` route param
  useEffect(() => {
    const raw = params?.operation;
    const opParam = typeof raw === 'string' ? raw : null;
    if (prevOperationParam.current === opParam) {
      return;
    }
    prevOperationParam.current = opParam;

    if (!opParam) {
      if (params?.operationId) return;
      setExistingOperationId(null);
      setExistingTransferOperationIds([]);
      setPhotoUri(null);
      setIsPinned(false);
      setHydratedBaseline(null);
      return;
    }

    resetDraft();
    setExistingOperationId(null);
    setExistingTransferOperationIds([]);

    const hydrated = parseHydratedOperationParam(opParam);
    if (!hydrated) return;

    const effectiveDate = isDuplicateRoute
      ? new Date()
      : (hydrated.date ?? initialDateRef.current);
    const effectivePinned = isDuplicateRoute
      ? false
      : (hydrated.isPinned ?? false);

    setExistingOperationId(
      isDuplicateRoute ? null : hydrated.existingOperationId,
    );
    setExistingTransferOperationIds(
      isDuplicateRoute ? [] : hydrated.existingTransferOperationIds,
    );
    if (hydrated.type) setType(hydrated.type);
    if (hydrated.amount !== undefined) setAmount(hydrated.amount);
    if (hydrated.category) setCategory(hydrated.category);
    if (hydrated.account) setAccount(hydrated.account);
    if (hydrated.targetAccount) setTargetAccount(hydrated.targetAccount);
    setDate(effectiveDate);
    if (hydrated.recipient) setRecipient(hydrated.recipient);
    if (hydrated.place) setPlace(hydrated.place);
    if (hydrated.note) setNote(hydrated.note);
    setIsPinned(effectivePinned);
    if (hydrated.photoUri) setPhotoUri(hydrated.photoUri);
    if (hydrated.tags) setTags(hydrated.tags);
    setHydratedBaseline(
      buildTransactionFormSnapshot({
        type: hydrated.type ?? 'expense',
        amount: hydrated.amount ?? '',
        accountId: hydrated.account?.id ?? null,
        targetAccountId: hydrated.targetAccount?.id ?? null,
        categoryId: hydrated.category?.id ?? null,
        date: effectiveDate,
        tags: hydrated.tags,
        recipient: hydrated.recipient ?? '',
        place: hydrated.place ?? '',
        note: hydrated.note ?? '',
        isPinned: effectivePinned,
        photoUri: hydrated.photoUri ?? null,
      }),
    );
  }, [
    isDuplicateRoute,
    params?.operation,
    params?.operationId,
    resetDraft,
    setAccount,
    setAmount,
    setCategory,
    setDate,
    setNote,
    setPlace,
    setRecipient,
    setTags,
    setTargetAccount,
    setType,
  ]);

  // Hydrate from `operationId` query result
  useEffect(() => {
    if (!paramOperationId || !operationByIdQuery.data) return;
    if (hydratedOperationIdRef.current === paramOperationId) return;
    hydratedOperationIdRef.current = paramOperationId;

    const data = operationByIdQuery.data;
    setExistingOperationId(isDuplicateRoute ? null : Number(paramOperationId));

    const lowerType = String(data.type || '').toLowerCase();
    const resolvedType: 'expense' | 'income' | 'transfer' =
      lowerType === 'income' || lowerType === 'expense' || lowerType === 'transfer'
        ? lowerType
        : 'expense';
    if (lowerType === 'income' || lowerType === 'expense' || lowerType === 'transfer') {
      setType(lowerType);
    }
    const sanitizedAmount =
      data.amount !== undefined ? sanitizeNumericInput(String(data.amount)) : '';
    if (data.amount !== undefined) {
      setAmount(sanitizedAmount);
    }
    if (data.categoryId) {
      setCategory({
        id: data.categoryId,
        name: data.category || 'Категория',
        icon: data.categoryIcon ?? null,
        color: data.categoryColor ?? null,
        parentName: null,
      });
    }
    if (data.accountId) {
      setAccount({
        id: data.accountId,
        name: data.account || 'Счёт',
        currency: data.currency,
        icon: data.accountIcon ?? null,
        color: data.accountColor ?? null,
      });
    }
    let parsedDate: Date | null = null;
    if (data.dateTime) {
      const d = new Date(data.dateTime);
      if (!Number.isNaN(d.getTime())) {
        parsedDate = d;
      }
    }
    const effectiveDate = isDuplicateRoute
      ? new Date()
      : (parsedDate ?? initialDateRef.current);
    const effectivePinned = isDuplicateRoute ? false : Boolean(data.isPinned);

    if (isDuplicateRoute || parsedDate) {
      setDate(effectiveDate);
    }
    if (data.recipient !== undefined) setRecipient(data.recipient || '');
    if (data.place !== undefined) setPlace(data.place || '');
    if (data.note !== undefined) setNote(data.note || '');
    setIsPinned(effectivePinned);
    if (data.photoUrl) setPhotoUri(data.photoUrl);

    setHydratedBaseline(
      buildTransactionFormSnapshot({
        type: resolvedType,
        amount: sanitizedAmount,
        accountId: data.accountId ?? null,
        targetAccountId: data.relatedAccountId ?? null,
        categoryId: data.categoryId ?? null,
        date: effectiveDate,
        tags: [],
        recipient: data.recipient ?? '',
        place: data.place ?? '',
        note: data.note ?? '',
        isPinned: effectivePinned,
        photoUri: data.photoUrl ?? null,
      }),
    );
  }, [
    isDuplicateRoute,
    operationByIdQuery.data,
    paramOperationId,
    setAccount,
    setAmount,
    setCategory,
    setDate,
    setNote,
    setPlace,
    setRecipient,
    setType,
  ]);

  useEffect(() => {
    if (params?.duplicate === '1') {
      setExistingOperationId(null);
      setExistingTransferOperationIds([]);
      setIsPinned(false);
      setIsDuplicated(true);
      setDate(new Date());
    }
  }, [params?.duplicate, setDate]);

  const defaultAccountId = useMemo(() => {
    if (
      !isEditingRoute &&
      skipDefaultAccountFromParams &&
      initialAccountIdFromParams === null
    ) {
      return null;
    }
    if (!Array.isArray(accountsQuery.data) || accountsQuery.data.length === 0) {
      return null;
    }
    if (!isEditingRoute && initialAccountIdFromParams !== null) {
      const matched = accountsQuery.data.find(a => a.id === initialAccountIdFromParams);
      if (matched) return matched.id;
      if (skipDefaultAccountFromParams) return null;
    }
    return accountsQuery.data[0].id;
  }, [
    accountsQuery.data,
    initialAccountIdFromParams,
    isEditingRoute,
    skipDefaultAccountFromParams,
  ]);

  const defaultTargetAccountId = useMemo(() => {
    if (!isEditingRoute && skipDefaultTargetAccountFromParams) {
      return null;
    }
    if (!Array.isArray(accountsQuery.data) || accountsQuery.data.length < 2) {
      return null;
    }
    const candidate =
      accountsQuery.data.find(a => a.id !== defaultAccountId) ?? accountsQuery.data[1];
    return candidate?.id ?? null;
  }, [accountsQuery.data, defaultAccountId, isEditingRoute, skipDefaultTargetAccountFromParams]);

  const defaultCategoryId = useMemo(
    () =>
      Array.isArray(categoriesQuery.data) && categoriesQuery.data.length > 0
        ? categoriesQuery.data[0].id
        : null,
    [categoriesQuery.data],
  );

  const baselineSnapshot = useMemo<TransactionFormSnapshot | null>(() => {
    if (isEditingRoute) {
      if (!hydratedBaseline) return null;
      return {
        ...hydratedBaseline,
        accountId: hydratedBaseline.accountId ?? defaultAccountId,
        targetAccountId:
          hydratedBaseline.type === 'transfer'
            ? (hydratedBaseline.targetAccountId ?? defaultTargetAccountId)
            : null,
        categoryId:
          hydratedBaseline.type === 'transfer'
            ? null
            : (hydratedBaseline.categoryId ?? defaultCategoryId),
      };
    }

    const defaultType = initialTypeFromParams ?? 'expense';
    const resolvedAccountId = initialDefaultAccountIdRef.current ?? defaultAccountId;
    const resolvedTargetAccountId =
      defaultType === 'transfer'
        ? (initialDefaultTargetAccountIdRef.current ?? defaultTargetAccountId)
        : null;
    const resolvedCategoryId =
      defaultType === 'transfer'
        ? null
        : (initialDefaultCategoryIdRef.current ?? defaultCategoryId);

    return buildTransactionFormSnapshot({
      type: defaultType,
      amount: '',
      accountId: resolvedAccountId,
      targetAccountId: resolvedTargetAccountId,
      categoryId: resolvedCategoryId,
      date: initialDateRef.current,
      tags: [],
      recipient: '',
      place: '',
      note: '',
      isPinned: false,
      photoUri: null,
    });
  }, [
    defaultAccountId,
    defaultCategoryId,
    defaultTargetAccountId,
    hydratedBaseline,
    initialTypeFromParams,
    isEditingRoute,
  ]);

  const currentSnapshot = useMemo<TransactionFormSnapshot>(
    () =>
      buildTransactionFormSnapshot({
        type: draft.type,
        amount: draft.amount,
        customTargetAmount:
          draft.type === 'transfer' && activeTransferField === 'target'
            ? customTargetAmount
            : null,
        accountId: draft.account?.id ?? defaultAccountId,
        targetAccountId:
          draft.type === 'transfer'
            ? (draft.targetAccount?.id ?? defaultTargetAccountId)
            : null,
        categoryId:
          draft.type === 'transfer'
            ? null
            : (draft.category?.id ?? defaultCategoryId),
        date: draft.date,
        tags: draft.tags,
        recipient: draft.recipient,
        place: draft.place,
        note: draft.note,
        isPinned,
        photoUri,
      }),
    [
      activeTransferField,
      customTargetAmount,
      defaultAccountId,
      defaultCategoryId,
      defaultTargetAccountId,
      draft.account?.id,
      draft.amount,
      draft.category?.id,
      draft.date,
      draft.note,
      draft.place,
      draft.recipient,
      draft.tags,
      draft.targetAccount?.id,
      draft.type,
      isPinned,
      photoUri,
    ],
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!baselineSnapshot) return false;
    if (!isEditingRoute && !initialTypeApplied) {
      return false;
    }
    return hasTransactionFormChanges(currentSnapshot, baselineSnapshot, {
      hasPendingExpression,
      isDuplicated,
    });
  }, [
    baselineSnapshot,
    currentSnapshot,
    hasPendingExpression,
    initialTypeApplied,
    isDuplicated,
    isEditingRoute,
  ]);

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

  const saveOperationToServer = useCallback(
    async (amountValue: number): Promise<boolean> => {
      const amountSafe = Number.isNaN(amountValue) ? 0 : amountValue;
      const currencyCode = (
        draft.currency ||
        draft.account?.currency ||
        DEFAULT_MAIN_CURRENCY
      ).toUpperCase();

      if (isTransfer) {
        if (!draft.account?.id || !draft.targetAccount?.id) {
          Alert.alert('Выберите оба счета', 'Нужен счёт списания и счёт зачисления');
          return false;
        }

        const fromCurrency = (draft.account.currency || currencyCode).toUpperCase();
        const toCurrency = (draft.targetAccount.currency || DEFAULT_MAIN_CURRENCY).toUpperCase();
        const freshRates = ratesMap ?? (await getRates().catch(() => null));
        const customTargetNum =
          activeTransferField === 'target'
            ? Number(sanitizeNumericInput(customTargetAmount))
            : Number.NaN;
        const incomingAmountRaw =
          Number.isFinite(customTargetNum) && customTargetNum > 0
            ? customTargetNum
            : convertAmountByRates(
                amountSafe,
                fromCurrency,
                toCurrency,
                freshRates,
                mainCurrencyCode,
              );
        const incomingAmount = Number(incomingAmountRaw.toFixed(2));

        const editOperationId =
          existingTransferOperationIds.length > 0
            ? Number(existingTransferOperationIds[0])
            : existingOperationId;
        const isEditingTransfer = editOperationId !== null && !Number.isNaN(editOperationId);

        try {
          if (isEditingTransfer) {
            const patchPayload = buildTransferPatchPayload(
              draft,
              amountSafe,
              fromCurrency,
              photoUri,
              isPinned,
            );
            await patchOperationAsync({ id: editOperationId, payload: patchPayload });
          } else {
            const transferPayload = buildTransferCreatePayload(
              draft,
              amountSafe,
              fromCurrency,
              incomingAmount,
              photoUri,
              isPinned,
            );
            await createOperationAsync(transferPayload);
          }
          return true;
        } catch (err: unknown) {
          Alert.alert(
            'Ошибка сохранения перевода',
            getUserFacingErrorMessage(err, 'Неизвестная ошибка сети'),
          );
          return false;
        }
      }

      if (!draft.account?.id || !draft.category?.id) {
        Alert.alert('Заполните данные', 'Необходимо выбрать счёт и категорию');
        return false;
      }

      const numericId =
        existingOperationId && !Number.isNaN(existingOperationId)
          ? Number(existingOperationId)
          : null;
      const isEditing = numericId !== null;
      const payload = buildRegularOperationPayload(
        draft,
        amountSafe,
        currencyCode,
        photoUri,
        isPinned,
      );

      try {
        const data = isEditing
          ? await patchOperationAsync({ id: numericId, payload })
          : await createOperationAsync(payload);

        const persistedId = data?.id ?? numericId ?? null;
        if (persistedId && !existingOperationId) {
          setExistingOperationId(persistedId);
        }
        return true;
      } catch (err: unknown) {
        Alert.alert('Не удалось сохранить', getUserFacingErrorMessage(err, 'Неизвестная ошибка'));
        return false;
      }
    },
    [
      activeTransferField,
      createOperationAsync,
      customTargetAmount,
      draft,
      existingOperationId,
      existingTransferOperationIds,
      isPinned,
      isTransfer,
      mainCurrencyCode,
      patchOperationAsync,
      photoUri,
      ratesMap,
    ],
  );

  const handleSave = useCallback(async () => {
    if (isSaving) return;
    const amountValue = Number(sanitizeNumericInput(draft.amount));
    const issue = validateTransactionDraft(draft, amountValue);
    if (issue) {
      Alert.alert(issue.title, issue.message);
      return;
    }

    try {
      setIsSaving(true);
      const saved = await saveOperationToServer(amountValue);
      if (saved) {
        await saveDraft();
        useFirstOperationTourStore.getState().completeTour();
        setAllowCloseWithoutPrompt(true);
        disableClosePrevention();
        router.back();
      }
    } finally {
      setIsSaving(false);
    }
  }, [disableClosePrevention, draft, isSaving, router, saveDraft, saveOperationToServer]);

  const deleteOperations = useCallback(
    async (idToDelete: string | number) => {
      try {
        setIsDeleting(true);
        await deleteOperationAsync(idToDelete);
        setAllowCloseWithoutPrompt(true);
        disableClosePrevention();
        router.back();
      } catch (err: unknown) {
        Alert.alert('Ошибка удаления', getUserFacingErrorMessage(err, 'Неизвестная ошибка'));
      } finally {
        setIsDeleting(false);
      }
    },
    [deleteOperationAsync, disableClosePrevention, router],
  );

  const handleDelete = useCallback(() => {
    const targetId =
      isTransfer && existingTransferOperationIds.length > 0
        ? existingTransferOperationIds[0]
        : existingOperationId;

    if (!targetId) {
      Alert.alert('Нельзя удалить', 'Эта операция ещё не сохранена.');
      return;
    }

    Alert.alert('Удалить операцию?', 'Действие нельзя отменить.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => deleteOperations(targetId),
      },
    ]);
  }, [deleteOperations, existingOperationId, existingTransferOperationIds, isTransfer]);

  const handleDuplicate = useCallback(() => {
    setExistingOperationId(null);
    setExistingTransferOperationIds([]);
    setIsDuplicated(true);
    setDate(new Date());
    showToast({
      message: 'Дубликат операции готов — проверьте и сохраните',
      tone: 'info',
    });
  }, [setDate, showToast]);

  const handleAttachPhoto = useCallback(async (source: 'library' | 'camera') => {
    try {
      const result = await pickAndPrepareReceiptPhoto(localUri => {
        setPhotoUri(localUri);
      }, source);
      if (result.status === 'denied') {
        Alert.alert(
          'Нет доступа',
          source === 'camera'
            ? 'Разрешите доступ к камере, чтобы сделать снимок.'
            : 'Разрешите доступ к фото, чтобы прикрепить изображение.',
        );
        return;
      }
      if (result.status === 'uploaded' && result.remoteUrl) {
        setPhotoUri(result.remoteUrl);
      } else if (result.status === 'local') {
        setPhotoUri(result.localUri);
      }
    } catch (err: unknown) {
      console.warn('Ошибка загрузки фото на сервер:', err);
      Alert.alert('Не удалось загрузить фото', getUserFacingErrorMessage(err, 'Ошибка сети'));
    }
  }, []);

  const handlePickPhoto = useCallback(() => {
    handleAttachPhoto('library');
  }, [handleAttachPhoto]);

  const handleTakePhoto = useCallback(() => {
    handleAttachPhoto('camera');
  }, [handleAttachPhoto]);

  const handleRemovePhoto = useCallback(() => {
    setPhotoUri(null);
  }, []);

  const handleDateChange = useCallback(
    (eventOrDate: unknown, maybeDate?: Date) => {
      const nextDate = eventOrDate instanceof Date ? eventOrDate : maybeDate;
      if (!nextDate) return;
      const merged = new Date(
        nextDate.getFullYear(),
        nextDate.getMonth(),
        nextDate.getDate(),
        draft.date.getHours(),
        draft.date.getMinutes(),
      );
      setDate(merged);
    },
    [draft.date, setDate],
  );

  const handleTimeChange = useCallback(
    (eventOrTime: unknown, maybeTime?: Date) => {
      const nextTime = eventOrTime instanceof Date ? eventOrTime : maybeTime;
      if (!nextTime) return;
      const next = new Date(
        draft.date.getFullYear(),
        draft.date.getMonth(),
        draft.date.getDate(),
        nextTime.getHours(),
        nextTime.getMinutes(),
      );
      setDate(next);
    },
    [draft.date, setDate],
  );

  const convertedAmountLabel = useMemo(
    () =>
      formatConvertedPreviewLabel(
        draft.amount,
        draft.type,
        draft.currency || DEFAULT_MAIN_CURRENCY,
        mainCurrencyCode,
        ratesMap,
      ),
    [draft.amount, draft.currency, draft.type, mainCurrencyCode, ratesMap],
  );

  const safeDate = useMemo(
    () =>
      draft.date instanceof Date && !Number.isNaN(draft.date.getTime())
        ? draft.date
        : new Date(),
    [draft.date],
  );

  const [cachedPhotoUri, setCachedPhotoUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!photoUri || isLocalFileUri(photoUri)) {
      setCachedPhotoUri(null);
      return;
    }
    const localSync = resolveMediaUriSync(photoUri, API_BASE_URL);
    if (localSync && isLocalFileUri(localSync)) {
      setCachedPhotoUri(localSync);
      return;
    }
    setCachedPhotoUri(null);
    if (!getIsOnline()) return;
    void cacheRemoteMedia(photoUri, API_BASE_URL).then(downloaded => {
      if (active && downloaded) {
        setCachedPhotoUri(downloaded);
      }
    });
    return () => {
      active = false;
    };
  }, [photoUri]);

  const resolvedPhotoUri = useMemo(
    () => cachedPhotoUri ?? resolveMediaUriSync(photoUri, API_BASE_URL),
    [cachedPhotoUri, photoUri],
  );

  const canModifyExisting = Boolean(existingOperationId || existingTransferOperationIds.length > 0);

  const transferTargetAmount = useMemo(() => {
    if (activeTransferField === 'target') {
      return customTargetAmount;
    }
    const sourceNum = Number(sanitizeNumericInput(draft.amount));
    if (!draft.amount || !Number.isFinite(sourceNum) || sourceNum <= 0) {
      return '';
    }
    const converted = convertAmountByRates(
      sourceNum,
      sourceCurrencyCode,
      targetCurrencyCode,
      ratesMap,
      mainCurrencyCode,
    );
    return formatEditableNumber(converted);
  }, [
    activeTransferField,
    customTargetAmount,
    draft.amount,
    mainCurrencyCode,
    ratesMap,
    sourceCurrencyCode,
    targetCurrencyCode,
  ]);

  const sourceAccountBalance = useMemo(() => {
    if (!draft.account?.id) return null;
    const match = Array.isArray(accountsQuery.data)
      ? accountsQuery.data.find(a => a.id === draft.account?.id)
      : undefined;
    if (match && typeof match.balance === 'number' && Number.isFinite(match.balance)) {
      return match.balance;
    }
    return typeof draft.account.balance === 'number' && Number.isFinite(draft.account.balance)
      ? draft.account.balance
      : null;
  }, [accountsQuery.data, draft.account]);

  const targetAccountBalance = useMemo(() => {
    if (!draft.targetAccount?.id) return null;
    const match = Array.isArray(accountsQuery.data)
      ? accountsQuery.data.find(a => a.id === draft.targetAccount?.id)
      : undefined;
    if (match && typeof match.balance === 'number' && Number.isFinite(match.balance)) {
      return match.balance;
    }
    return typeof draft.targetAccount.balance === 'number' &&
      Number.isFinite(draft.targetAccount.balance)
      ? draft.targetAccount.balance
      : null;
  }, [accountsQuery.data, draft.targetAccount]);

  const sourceCurrencySymbol = useMemo(
    () => getCurrencySymbol(sourceCurrencyCode),
    [sourceCurrencyCode],
  );
  const targetCurrencySymbol = useMemo(
    () => getCurrencySymbol(targetCurrencyCode),
    [targetCurrencyCode],
  );

  const hasMultipleAccounts =
    Array.isArray(accountsQuery.data) && accountsQuery.data.length >= 2;

  const openAccountPicker = useCallback(() => {
    if (isTransfer && hasMultipleAccounts && draft.targetAccount?.id) {
      router.push({
        pathname: '/transactions/new/account',
        params: { excludeId: String(draft.targetAccount.id) },
      });
      return;
    }
    router.push('/transactions/new/account');
  }, [draft.targetAccount?.id, hasMultipleAccounts, isTransfer, router]);

  const openTargetAccountPicker = useCallback(() => {
    if (isTransfer && hasMultipleAccounts && draft.account?.id) {
      router.push({
        pathname: '/transactions/new/account',
        params: { target: '1', excludeId: String(draft.account.id) },
      });
      return;
    }
    router.push('/transactions/new/account?target=1');
  }, [draft.account?.id, hasMultipleAccounts, isTransfer, router]);

  const isForeignCurrency = sourceCurrencyCode !== mainCurrencyCode;

  return {
    draft,
    isTransfer,
    isForeignCurrency,
    selectedSegmentIndex,
    amountCurrencySymbol,
    sourceCurrencySymbol,
    targetCurrencySymbol,
    sourceAccountBalance,
    targetAccountBalance,
    transferTargetAmount,
    activeTransferField,
    transferRate,
    transferRateLabel,
    headerRateLabel,
    convertedAmountLabel,
    formattedDateLabel,
    safeDate,
    datePickerVisible,
    isSaving,
    isDeleting,
    isPinned,
    resolvedPhotoUri,
    canModifyExisting,
    hasUnsavedChanges,
    handleAmountChange,
    handleTargetAmountChange,
    setActiveTransferField,
    handleSwapTransferAccounts,
    handleSegmentChange,
    toggleDatePicker,
    togglePinned,
    handleDateChange,
    handleTimeChange,
    setRecipient,
    setNote,
    handleSave,
    handleDelete,
    handleDuplicate,
    handlePickPhoto,
    handleTakePhoto,
    handleRemovePhoto,
    openCategoryPicker: () => router.push('/transactions/new/category'),
    openAccountPicker,
    openTargetAccountPicker,
    openTagsPicker: () => router.push('/transactions/new/tags'),
    closeModal: () => router.back(),
  };
}

