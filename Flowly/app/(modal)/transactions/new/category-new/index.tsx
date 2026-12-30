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
  Switch,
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
import { useQueryClient } from '@tanstack/react-query';
import { Button as SwiftUIButton, Capsule, Host, Menu } from '@expo/ui/swift-ui';
import { contentShape, frame, opacity, shapes } from '@expo/ui/swift-ui/modifiers';
import Ionicons from '@expo/vector-icons/Ionicons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import CategoryIcon from '@/components/CategoryIcon';
import {
  DEFAULT_CATEGORY_COLOR,
  getCategoryColorLabel,
  normalizeCategoryColor,
  validateEntityName,
} from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline, isTempId } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { getCategoryById } from '@/entities/category/api';
import {
  findFreshestCachedCategory,
  useCategoriesListQuery,
  useCreateCategoryMutation,
  useDeleteCategoryMutation,
  useResetCategoryMutation,
  useUpdateCategoryMutation,
} from '@/entities/category/queries';
import {
  usePickerSessionStore,
  type PickedParentCategory,
} from '@/features/pickers';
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
import type {
  CategoryDto,
  CategoryUpdateRequest,
  EditableCategoryType,
} from '@/types/category';

const CATEGORY_SEGMENT_LABELS = ['Расход', 'Доход'];

const ANDROID_SWITCH_TRACK_DARK = {
  false: 'rgba(255, 255, 255, 0.2)',
  true: '#30D158',
};
const ANDROID_SWITCH_TRACK_LIGHT = {
  false: 'rgba(15, 23, 42, 0.16)',
  true: '#34C759',
};

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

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

interface CategoryFormSnapshot {
  name: string;
  icon: string;
  color: string;
  parentId: number | null;
  isHidden: boolean;
}

interface DirtyFields {
  name: boolean;
  icon: boolean;
  color: boolean;
  parentId: boolean;
  isHidden: boolean;
}

function getCategoryCircleBg(
  categoryColor: string,
  isDark: boolean,
): string {
  if (categoryColor) {
    return `${categoryColor}${isDark ? '26' : '1C'}`;
  }
  return isDark ? 'rgba(255, 255, 255, 0.10)' : '#EAECEF';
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

const CategoryColorPreviewDot: React.FC<{
  color: string;
  size: number;
  isDark: boolean;
}> = memo(({ color, size, isDark }) => {
  const normalized = normalizeCategoryColor(color);
  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(15, 23, 42, 0.16)';

  if (!normalized) {
    return (
      <View
        style={[
          styles.colorPreviewDot,
          styles.defaultColorDot,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor,
          },
        ]}
      >
        <View style={styles.defaultColorSplitWrap}>
          <View style={[styles.defaultColorHalf, styles.defaultColorLight]} />
          <View style={[styles.defaultColorHalf, styles.defaultColorDark]} />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.colorPreviewDot,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: normalized,
          borderColor,
        },
      ]}
    />
  );
});

export default function CategoryFormModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { draft, setCategory } = useTransactionDraft();

  const registerAppearancePicker = usePickerSessionStore(
    s => s.registerAppearancePicker,
  );
  const registerParentCategoryPicker = usePickerSessionStore(
    s => s.registerParentCategoryPicker,
  );

  const editId =
    typeof params.id === 'string' && params.id.trim()
      ? Number(params.id)
      : null;
  const isEdit = editId !== null && Number.isFinite(editId) && editId !== 0;
  const initialType: EditableCategoryType =
    params.type === 'INCOME' ? 'INCOME' : 'EXPENSE';

  const createCategoryMutation = useCreateCategoryMutation();
  const updateCategoryMutation = useUpdateCategoryMutation();
  const resetCategoryMutation = useResetCategoryMutation();
  const deleteCategoryMutation = useDeleteCategoryMutation();

  const cachedCategory = useMemo<CategoryDto | null>(() => {
    if (!isEdit || !editId) return null;
    return findFreshestCachedCategory(queryClient, editId);
  }, [editId, isEdit, queryClient]);

  const cachedParent = useMemo<PickedParentCategory | null>(() => {
    if (!cachedCategory?.parentId) return null;
    const match = findFreshestCachedCategory(
      queryClient,
      cachedCategory.parentId,
    );
    if (!match) return null;
    return {
      id: match.id,
      name: match.name,
      icon: match.icon,
      color: match.color,
    };
  }, [cachedCategory, queryClient]);

  const [loading, setLoading] = useState(isEdit && !cachedCategory);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [allowCloseWithoutPrompt, setAllowCloseWithoutPrompt] = useState(false);
  const [isNativeDismissing, setIsNativeDismissing] = useState(false);

  const initialParentParamId =
    !isEdit && typeof params.parentId === 'string' && params.parentId.trim()
      ? Number(params.parentId)
      : null;
  const resolvedInitialParentId =
    initialParentParamId !== null &&
    Number.isFinite(initialParentParamId) &&
    initialParentParamId !== 0
      ? initialParentParamId
      : null;
  const initialParentObj: PickedParentCategory | null =
    resolvedInitialParentId !== null
      ? {
          id: resolvedInitialParentId,
          name:
            typeof params.parentName === 'string' && params.parentName.trim()
              ? params.parentName
              : 'Родительская категория',
          icon:
            typeof params.parentIcon === 'string'
              ? params.parentIcon || null
              : null,
          color:
            typeof params.parentColor === 'string'
              ? params.parentColor || null
              : null,
        }
      : null;

  const cachedParentId =
    typeof cachedCategory?.parentId === 'number' &&
    Number.isFinite(cachedCategory.parentId)
      ? cachedCategory.parentId
      : null;

  const initialColor = normalizeCategoryColor(cachedCategory?.color);

  const [type, setType] = useState<EditableCategoryType>(
    cachedCategory?.type === 'INCOME'
      ? 'INCOME'
      : cachedCategory?.type === 'EXPENSE'
        ? 'EXPENSE'
        : initialType,
  );
  const [name, setName] = useState(cachedCategory?.name || '');
  const [icon, setIcon] = useState<string>(cachedCategory?.icon || 'other-1');
  const [color, setColor] = useState<string>(initialColor);
  const [parentId, setParentId] = useState<number | null>(
    isEdit ? cachedParentId : resolvedInitialParentId,
  );
  const [selectedParent, setSelectedParent] =
    useState<PickedParentCategory | null>(
      isEdit ? cachedParent : initialParentObj,
    );
  const [isHidden, setIsHidden] = useState(Boolean(cachedCategory?.isHidden));
  const [isSystem, setIsSystem] = useState(Boolean(cachedCategory?.isSystem));
  const [isCustomized, setIsCustomized] = useState(
    Boolean(cachedCategory?.isCustomized),
  );
  const [serverIsHidden, setServerIsHidden] = useState(
    Boolean(cachedCategory?.isHidden),
  );
  const [initialSnapshot, setInitialSnapshot] = useState<CategoryFormSnapshot>({
    name: cachedCategory?.name || '',
    icon: cachedCategory?.icon || 'other-1',
    color: initialColor,
    parentId: isEdit ? cachedParentId : resolvedInitialParentId,
    isHidden: Boolean(cachedCategory?.isHidden),
  });
  const [errorText, setErrorText] = useState<string | null>(null);

  const dirtyFieldsRef = useRef<DirtyFields>({
    name: false,
    icon: false,
    color: false,
    parentId: false,
    isHidden: false,
  });
  const discardAlertOpenRef = useRef(false);
  const shouldPreventCloseRef = useRef(false);

  // Flat list of same-type categories used only to resolve parent display info on edit
  const sameTypeFlatQuery = useCategoriesListQuery({
    type,
    asTree: false,
    includeHidden: true,
    enabled: isEdit && parentId !== null && selectedParent === null,
  });

  // Always reconcile against backend on edit so isHidden / isCustomized / isSystem
  // can never be stale from an inactive list cache entry.
  useEffect(() => {
    if (!isEdit || !editId || isTempId(editId) || !getIsOnline()) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const cat = await getCategoryById(editId);
        if (!active) return;
        queryClient.setQueryData(queryKeys.categories.detail(editId), cat);

        const resolvedType: EditableCategoryType =
          cat.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
        const nextName = cat.name || '';
        const nextIcon = cat.icon || 'other-1';
        const nextColor = normalizeCategoryColor(cat.color);
        const nextParentId =
          typeof cat.parentId === 'number' && Number.isFinite(cat.parentId)
            ? cat.parentId
            : null;
        const nextHidden = Boolean(cat.isHidden);

        setType(resolvedType);
        setIsSystem(Boolean(cat.isSystem));
        setIsCustomized(Boolean(cat.isCustomized));
        setServerIsHidden(nextHidden);
        setInitialSnapshot({
          name: nextName,
          icon: nextIcon,
          color: nextColor,
          parentId: nextParentId,
          isHidden: nextHidden,
        });

        const dirty = dirtyFieldsRef.current;
        if (!dirty.name) setName(nextName);
        if (!dirty.icon) setIcon(nextIcon);
        if (!dirty.color) setColor(nextColor);
        if (!dirty.isHidden) setIsHidden(nextHidden);
        if (!dirty.parentId) {
          setParentId(nextParentId);
          if (nextParentId === null) {
            setSelectedParent(null);
          } else {
            const freshParent = findFreshestCachedCategory(
              queryClient,
              nextParentId,
            );
            if (freshParent) {
              setSelectedParent({
                id: freshParent.id,
                name: freshParent.name,
                icon: freshParent.icon,
                color: freshParent.color,
              });
            }
          }
        }
      } catch (e: unknown) {
        if (!active) return;
        if (!cachedCategory) {
          const msg =
            e instanceof Error ? e.message : 'Не удалось загрузить категорию.';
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
  }, [cachedCategory, editId, isEdit, queryClient, router]);

  useEffect(() => {
    if (parentId === null || selectedParent !== null) return;
    const list = Array.isArray(sameTypeFlatQuery.data)
      ? sameTypeFlatQuery.data
      : [];
    const match = list.find(c => c.id === parentId);
    if (match) {
      setSelectedParent({
        id: match.id,
        name: match.name,
        icon: match.icon,
        color: match.color,
      });
    }
  }, [parentId, sameTypeFlatQuery.data, selectedParent]);

  const normalizedColor = normalizeCategoryColor(color);
  const normalizedInitialColor = normalizeCategoryColor(initialSnapshot.color);
  const hasFormDiff =
    name.trim() !== initialSnapshot.name.trim() ||
    icon !== initialSnapshot.icon ||
    normalizedColor !== normalizedInitialColor ||
    parentId !== initialSnapshot.parentId ||
    isHidden !== initialSnapshot.isHidden;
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

  const handleSelectType = useCallback(
    (next: EditableCategoryType) => {
      if (isEdit || next === type) return;
      setType(next);
      setParentId(null);
      setSelectedParent(null);
    },
    [isEdit, type],
  );

  const handleOpenParentPicker = useCallback(() => {
    const sessionId = registerParentCategoryPicker(picked => {
      dirtyFieldsRef.current.parentId = true;
      if (!picked) {
        setParentId(null);
        setSelectedParent(null);
      } else {
        setParentId(picked.id);
        setSelectedParent(picked);
      }
    });
    router.push({
      pathname: '/transactions/new/parent-category-picker',
      params: {
        sessionId,
        type,
        selectedParentId: parentId !== null ? String(parentId) : '',
        excludeCategoryId: isEdit && editId ? String(editId) : '',
        // Backend PATCH /categories/{id} keeps existing parent when parentId is null,
        // so allow clearing parent to "Нет" on create (or when already root).
        allowNone: !isEdit || initialSnapshot.parentId === null ? '1' : '0',
      },
    });
  }, [
    editId,
    initialSnapshot.parentId,
    isEdit,
    parentId,
    registerParentCategoryPicker,
    router,
    type,
  ]);

  const handleOpenIconPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        setIcon(picked.icon);
      }
      if (picked.color !== undefined) {
        dirtyFieldsRef.current.color = true;
        setColor(normalizeCategoryColor(picked.color));
      }
    });
    router.push({
      pathname: '/transactions/new/appearance-picker',
      params: {
        sessionId,
        mode: 'icon',
        entity: 'category',
        selectedIcon: icon,
        selectedColor: normalizedColor,
      },
    });
  }, [icon, normalizedColor, registerAppearancePicker, router]);

  const handleOpenColorPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.color !== undefined) {
        dirtyFieldsRef.current.color = true;
        setColor(normalizeCategoryColor(picked.color));
      }
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        setIcon(picked.icon);
      }
    });
    router.push({
      pathname: '/transactions/new/color-picker',
      params: {
        sessionId,
        entity: 'category',
        selectedColor: normalizedColor,
      },
    });
  }, [normalizedColor, registerAppearancePicker, router]);

  const handleResetToDefaultColor = useCallback(() => {
    dirtyFieldsRef.current.color = true;
    setColor(DEFAULT_CATEGORY_COLOR);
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
    if (normalizedColor !== DEFAULT_CATEGORY_COLOR) {
      buttons.push({
        text: 'Стандартный цвет',
        onPress: handleResetToDefaultColor,
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });

    Alert.alert('Оформление категории', undefined, buttons, {
      cancelable: true,
      userInterfaceStyle: modalPalette.isDark ? 'dark' : 'light',
    });
  }, [
    handleOpenColorPicker,
    handleOpenIconPicker,
    handleResetToDefaultColor,
    modalPalette.isDark,
    normalizedColor,
  ]);

  const handleSave = useCallback(async () => {
    const nameError = validateEntityName(name, 'Название категории', 2, 50);
    if (nameError) {
      setErrorText(nameError);
      return;
    }

    setErrorText(null);
    setSaving(true);
    try {
      if (isEdit && editId) {
        const payload: CategoryUpdateRequest = {};
        const trimmedName = name.trim();
        if (trimmedName !== initialSnapshot.name.trim()) {
          payload.name = trimmedName;
        }
        if (icon !== initialSnapshot.icon) {
          payload.icon = icon;
        }
        if (normalizedColor !== normalizedInitialColor) {
          payload.color = normalizedColor;
        }
        if (parentId !== null && parentId !== initialSnapshot.parentId) {
          payload.parentId = parentId;
        }
        if (isHidden !== initialSnapshot.isHidden) {
          payload.isHidden = isHidden;
        }

        const changedKeys = Object.keys(payload);
        if (changedKeys.length === 0) {
          setAllowCloseWithoutPrompt(true);
          disableClosePrevention();
          router.back();
          return;
        }

        const updated = await updateCategoryMutation.mutateAsync({
          id: editId,
          payload,
        });

        if (updated.isHidden && draft.category?.id === updated.id) {
          setCategory(undefined);
        } else if (draft.category?.id === updated.id) {
          setCategory({
            id: updated.id,
            name: updated.name,
            icon: updated.icon,
            color: updated.color || null,
            parentName: selectedParent?.name ?? draft.category.parentName,
          });
        }
      } else {
        await createCategoryMutation.mutateAsync({
          name: name.trim(),
          type,
          parentId: parentId ?? null,
          icon,
          color: normalizedColor || null,
        });
      }
      setAllowCloseWithoutPrompt(true);
      disableClosePrevention();
      router.back();
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : 'Не удалось сохранить категорию';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    createCategoryMutation,
    disableClosePrevention,
    draft.category?.id,
    draft.category?.parentName,
    editId,
    icon,
    initialSnapshot.icon,
    initialSnapshot.isHidden,
    initialSnapshot.name,
    initialSnapshot.parentId,
    isEdit,
    isHidden,
    name,
    normalizedColor,
    normalizedInitialColor,
    parentId,
    router,
    selectedParent?.name,
    setCategory,
    type,
    updateCategoryMutation,
  ]);

  const handleReset = useCallback(() => {
    if (!isEdit || !editId || !isSystem) return;
    Alert.alert(
      'Сбросить категорию?',
      'Стандартная категория вернётся к исходным названию, иконке, цвету, родителю и видимости.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сбросить',
          onPress: async () => {
            setBusyAction(true);
            try {
              const reset = await resetCategoryMutation.mutateAsync(editId);
              if (draft.category?.id === reset.id) {
                setCategory({
                  id: reset.id,
                  name: reset.name,
                  icon: reset.icon,
                  color: reset.color || null,
                  parentName: null,
                });
              }
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error
                  ? e.message
                  : 'Не удалось сбросить категорию';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [
    disableClosePrevention,
    draft.category?.id,
    editId,
    isEdit,
    isSystem,
    resetCategoryMutation,
    router,
    setCategory,
  ]);

  const handleDelete = useCallback(() => {
    if (!isEdit || !editId || isSystem) return;
    Alert.alert(
      'Удалить категорию?',
      'Все операции этой категории перейдут в «Без категории», а подкатегории поднимутся на уровень выше.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            setBusyAction(true);
            try {
              await deleteCategoryMutation.mutateAsync(editId);
              if (draft.category?.id === editId) {
                setCategory(undefined);
              }
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось удалить категорию';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [
    deleteCategoryMutation,
    disableClosePrevention,
    draft.category?.id,
    editId,
    isEdit,
    isSystem,
    router,
    setCategory,
  ]);

  const hasChanges = !isEdit || hasFormDiff;
  const canSave =
    !loading && !saving && !busyAction && name.trim().length > 0 && hasChanges;
  const canReset = isSystem && (isCustomized || serverIsHidden);
  const isFormDisabled = saving || busyAction;

  const resolvedIconColor = normalizedColor || colors.iconPrimary;
  const heroCircleBg = getCategoryCircleBg(
    normalizedColor,
    modalPalette.isDark,
  );
  const parentCircleBg = selectedParent
    ? getCategoryCircleBg(
        normalizeCategoryColor(selectedParent.color),
        modalPalette.isDark,
      )
    : undefined;

  const inputSurfaceBg = modalPalette.isDark
    ? modalPalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = modalPalette.isDark ? '#1C1C1E' : '#FFFFFF';

  const modalTitle = isEdit
    ? type === 'INCOME'
      ? 'Доходная категория'
      : 'Расходная категория'
    : 'Новая категория';

  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(54 + bottomBarPaddingBottom - insets.bottom + 14, 72)
      : 54 + bottomBarPaddingBottom + 14;
  const ctaLabel = isEdit
    ? saving
      ? 'Сохраняем...'
      : busyAction
        ? 'Выполняем...'
        : 'Сохранить категорию'
    : saving
      ? 'Создаём...'
      : 'Создать категорию';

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
          title: modalTitle,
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
            {/* Hero category emblem */}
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
                      {normalizedColor !== DEFAULT_CATEGORY_COLOR ? (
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
                    disabled={isFormDisabled}
                    accessibilityRole="button"
                    accessibilityLabel="Изменить оформление категории"
                    style={StyleSheet.absoluteFill}
                  />
                )}
              </View>
            </View>

            <View style={styles.formStack}>
              {!isEdit ? (
                <NativeSegmentedControl
                  values={CATEGORY_SEGMENT_LABELS}
                  selectedIndex={type === 'INCOME' ? 1 : 0}
                  appearance={colors.isDark ? 'dark' : 'light'}
                  onChange={event =>
                    handleSelectType(
                      event.nativeEvent.selectedSegmentIndex === 1
                        ? 'INCOME'
                        : 'EXPENSE',
                    )
                  }
                  style={styles.segmentedControl}
                />
              ) : null}

              {/* Floating label name input */}
              <View style={styles.fieldBlock}>
                <FloatingTextField
                  label="Название категории"
                  value={name}
                  onChangeText={val => {
                    dirtyFieldsRef.current.name = true;
                    setName(val);
                    if (errorText) setErrorText(null);
                  }}
                  editable={!isFormDisabled}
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

              {/* Card 1: Appearance */}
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
                  disabled={isFormDisabled}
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
                      Настроить значок категории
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
                        size={28}
                      />
                    </View>
                  </View>
                </Pressable>

                <Pressable
                  onPress={handleOpenColorPicker}
                  disabled={isFormDisabled}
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
                      {getCategoryColorLabel(normalizedColor)}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <CategoryColorPreviewDot
                      color={normalizedColor}
                      size={32}
                      isDark={modalPalette.isDark}
                    />
                  </View>
                </Pressable>
              </View>

              {/* Card 2: Parent category */}
              <View style={styles.fieldBlock}>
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
                    onPress={handleOpenParentPicker}
                    disabled={isFormDisabled}
                    accessibilityRole="button"
                    accessibilityLabel="Родительская категория"
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={styles.rowIconSlot}>
                      <Ionicons
                        name="layers"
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
                        Родительская категория
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.rowSubtitle,
                          { color: modalPalette.textSecondary },
                        ]}
                      >
                        {selectedParent
                          ? selectedParent.name
                          : 'Нет (верхний уровень)'}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      {selectedParent ? (
                        <View
                          style={[
                            styles.parentPreviewCircle,
                            { backgroundColor: parentCircleBg },
                          ]}
                        >
                          <CategoryIcon
                            name={selectedParent.icon || 'other-1'}
                            color={
                              selectedParent.color || colors.iconPrimary
                            }
                            backgroundColor="transparent"
                            size={18}
                          />
                        </View>
                      ) : null}
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={modalPalette.textSecondary}
                      />
                    </View>
                  </Pressable>
                </View>
                <Text
                  style={[
                    styles.helperText,
                    { color: modalPalette.textSecondary },
                  ]}
                >
                  {isEdit && initialSnapshot.parentId !== null
                    ? 'Можно перенести категорию в другую группу (до 5 уровней вложенности).'
                    : 'Оставьте «Нет» для категории верхнего уровня.'}
                </Text>
              </View>

              {/* Card 3: Visibility (edit mode) */}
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
                  <View style={styles.switchRow}>
                    <View style={styles.rowIconSlot}>
                      <Ionicons
                        name="eye-off"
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
                        Скрыть категорию
                      </Text>
                      <Text
                        style={[
                          styles.rowSubtitle,
                          { color: modalPalette.textSecondary },
                        ]}
                      >
                        Пропадёт из списка выбора, но история операций сохранится
                      </Text>
                    </View>
                    <Switch
                      value={isHidden}
                      onValueChange={next => {
                        dirtyFieldsRef.current.isHidden = true;
                        setIsHidden(next);
                      }}
                      disabled={isFormDisabled}
                      style={styles.switchControl}
                      {...(Platform.OS === 'android'
                        ? {
                            trackColor: colors.isDark
                              ? ANDROID_SWITCH_TRACK_DARK
                              : ANDROID_SWITCH_TRACK_LIGHT,
                            thumbColor: '#FFFFFF',
                          }
                        : undefined)}
                    />
                  </View>
                </View>
              ) : null}

              {/* Card 4: Destructive / Reset action (edit mode) */}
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
                  {!isSystem ? (
                    <Pressable
                      onPress={handleDelete}
                      disabled={isFormDisabled}
                      accessibilityRole="button"
                      accessibilityLabel="Удалить категорию"
                      style={({ pressed }) => [
                        styles.row,
                        pressed && styles.rowPressed,
                        isFormDisabled && styles.rowDisabled,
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
                          Удалить категорию
                        </Text>
                        <Text
                          style={[
                            styles.rowSubtitle,
                            { color: modalPalette.textSecondary },
                          ]}
                        >
                          Операции перейдут в «Без категории»
                        </Text>
                      </View>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={handleReset}
                      disabled={isFormDisabled || !canReset}
                      accessibilityRole="button"
                      accessibilityLabel="Сбросить к стандарту"
                      accessibilityState={{
                        disabled: isFormDisabled || !canReset,
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && canReset && styles.rowPressed,
                        (isFormDisabled || !canReset) && styles.rowDisabled,
                      ]}
                    >
                      <View style={styles.rowIconSlot}>
                        <Ionicons
                          name="refresh-outline"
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
                          Сбросить к стандарту
                        </Text>
                        <Text
                          style={[
                            styles.rowSubtitle,
                            { color: modalPalette.textSecondary },
                          ]}
                        >
                          {canReset
                            ? 'Вернуть исходные название, иконку и цвет'
                            : 'Используются стандартные параметры'}
                        </Text>
                      </View>
                    </Pressable>
                  )}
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
  segmentedControl: {
    width: '100%',
    height: 36,
  },
  fieldBlock: {
    gap: 6,
  },
  helperText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    paddingHorizontal: 16,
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
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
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
  iconPreviewCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parentPreviewCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorPreviewDot: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  defaultColorDot: {
    overflow: 'hidden',
  },
  defaultColorSplitWrap: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    transform: [{ rotate: '45deg' }, { scale: 1.5 }],
  },
  defaultColorHalf: {
    flex: 1,
    height: '100%',
  },
  defaultColorLight: {
    backgroundColor: '#FFFFFF',
  },
  defaultColorDark: {
    backgroundColor: '#212121',
  },
  switchControl: {
    marginTop: 2,
    flexShrink: 0,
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
