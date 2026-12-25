import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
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
import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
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
  ENTITY_COLORS,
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
import { usePickerSessionStore, type PickedParentCategory } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import {
  createModalHeaderButtons,
  CrudFormSkeleton,
  getModalSaveAccentColor,
  useToast,
} from '@/shared/ui';
import type {
  CategoryDto,
  CategoryUpdateRequest,
  EditableCategoryType,
} from '@/types/category';

const CATEGORY_SEGMENT_LABELS = ['Расход', 'Доход'];

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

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

export default function CategoryFormModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { draft, setCategory } = useTransactionDraft();
  const { showToast } = useToast();

  const registerAppearancePicker = usePickerSessionStore(s => s.registerAppearancePicker);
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
    const match = findFreshestCachedCategory(queryClient, cachedCategory.parentId);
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
          icon: typeof params.parentIcon === 'string' ? params.parentIcon || null : null,
          color: typeof params.parentColor === 'string' ? params.parentColor || null : null,
        }
      : null;

  const cachedParentId =
    typeof cachedCategory?.parentId === 'number' && Number.isFinite(cachedCategory.parentId)
      ? cachedCategory.parentId
      : null;

  const [type, setType] = useState<EditableCategoryType>(
    cachedCategory?.type === 'INCOME'
      ? 'INCOME'
      : cachedCategory?.type === 'EXPENSE'
        ? 'EXPENSE'
        : initialType,
  );
  const [name, setName] = useState(cachedCategory?.name || '');
  const [icon, setIcon] = useState<string>(cachedCategory?.icon || 'other-1');
  const [color, setColor] = useState<string>(cachedCategory?.color || ENTITY_COLORS[5]);
  const [parentId, setParentId] = useState<number | null>(
    isEdit ? cachedParentId : resolvedInitialParentId,
  );
  const [selectedParent, setSelectedParent] = useState<PickedParentCategory | null>(
    isEdit ? cachedParent : initialParentObj,
  );
  const [isHidden, setIsHidden] = useState(Boolean(cachedCategory?.isHidden));
  const [isSystem, setIsSystem] = useState(Boolean(cachedCategory?.isSystem));
  const [isCustomized, setIsCustomized] = useState(Boolean(cachedCategory?.isCustomized));
  const [serverIsHidden, setServerIsHidden] = useState(Boolean(cachedCategory?.isHidden));
  const [initialSnapshot, setInitialSnapshot] = useState<CategoryFormSnapshot>({
    name: cachedCategory?.name || '',
    icon: cachedCategory?.icon || 'other-1',
    color: cachedCategory?.color || ENTITY_COLORS[5],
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
        const nextColor = cat.color || ENTITY_COLORS[5];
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
            const freshParent = findFreshestCachedCategory(queryClient, nextParentId);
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
          const msg = e instanceof Error ? e.message : 'Не удалось загрузить категорию.';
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
    const list = Array.isArray(sameTypeFlatQuery.data) ? sameTypeFlatQuery.data : [];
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
        entity: 'category',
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
        setIcon(picked.icon);
      }
    });
    router.push({
      pathname: '/transactions/new/color-picker',
      params: {
        sessionId,
        entity: 'category',
        selectedColor: color,
      },
    });
  }, [color, registerAppearancePicker, router]);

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
        if (color.toUpperCase() !== initialSnapshot.color.toUpperCase()) {
          payload.color = color;
        }
        if (parentId !== null && parentId !== initialSnapshot.parentId) {
          payload.parentId = parentId;
        }
        if (isHidden !== initialSnapshot.isHidden) {
          payload.isHidden = isHidden;
        }

        const changedKeys = Object.keys(payload);
        if (changedKeys.length === 0) {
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
            color: updated.color,
            parentName: selectedParent?.name ?? draft.category.parentName,
          });
        }

        const onlyVisibilityChanged =
          changedKeys.length === 1 && changedKeys[0] === 'isHidden';
        showToast({
          message: onlyVisibilityChanged
            ? updated.isHidden
              ? 'Категория скрыта'
              : 'Категория снова видна'
            : 'Категория обновлена',
          tone: 'success',
        });
      } else {
        await createCategoryMutation.mutateAsync({
          name: name.trim(),
          type,
          parentId: parentId ?? null,
          icon,
          color,
        });
        showToast({ message: 'Категория создана', tone: 'success' });
      }
      router.back();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Не удалось сохранить категорию';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    color,
    createCategoryMutation,
    draft.category?.id,
    draft.category?.parentName,
    editId,
    icon,
    initialSnapshot.color,
    initialSnapshot.icon,
    initialSnapshot.isHidden,
    initialSnapshot.name,
    initialSnapshot.parentId,
    isEdit,
    isHidden,
    name,
    parentId,
    router,
    selectedParent?.name,
    setCategory,
    showToast,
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
                  color: reset.color,
                  parentName: null,
                });
              }
              showToast({ message: 'Категория сброшена к стандарту', tone: 'success' });
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось сбросить категорию';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [
    draft.category?.id,
    editId,
    isEdit,
    isSystem,
    resetCategoryMutation,
    router,
    setCategory,
    showToast,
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
              showToast({ message: 'Категория удалена', tone: 'success' });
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
    draft.category?.id,
    editId,
    isEdit,
    isSystem,
    router,
    setCategory,
    showToast,
  ]);

  const accentColor = colors.income;
  const hasChanges =
    !isEdit ||
    name.trim() !== initialSnapshot.name.trim() ||
    icon !== initialSnapshot.icon ||
    color.toUpperCase() !== initialSnapshot.color.toUpperCase() ||
    parentId !== initialSnapshot.parentId ||
    isHidden !== initialSnapshot.isHidden;
  const canSave = !loading && !saving && !busyAction && name.trim().length > 0 && hasChanges;
  const canReset = isSystem && (isCustomized || serverIsHidden);
  const switchTrackOff = colors.isDark ? '#3A3A3C' : '#D1D1D6';

  const modalTitle = isEdit
    ? type === 'INCOME'
      ? 'Доходная категория'
      : 'Расходная категория'
    : 'Новая категория';

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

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
        saveAccentColor,
      }),
    [canSave, colors.textMain, handleSave, router, saveAccentColor, saving],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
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

      {isEdit && !loading && Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="bottom">
          {!isSystem ? (
            <Stack.Toolbar.Button
              icon="trash"
              accessibilityLabel="Удалить категорию"
              tintColor={colors.textMain}
              disabled={saving || busyAction}
              onPress={handleDelete}
            />
          ) : (
            <Stack.Toolbar.Button
              icon="arrow.counterclockwise"
              accessibilityLabel="Сбросить к стандарту"
              tintColor={colors.textMain}
              disabled={saving || busyAction || !canReset}
              onPress={handleReset}
            />
          )}
          <Stack.Toolbar.Spacer />
        </Stack.Toolbar>
      ) : null}

      {loading ? (
        <ScrollView
          contentContainerStyle={styles.content}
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
            contentContainerStyle={[
              styles.content,
              isEdit && Platform.OS !== 'ios' && { paddingBottom: 88 + insets.bottom },
            ]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            indicatorStyle={colors.isDark ? 'white' : 'black'}
          >
            {!isEdit ? (
              <NativeSegmentedControl
                values={CATEGORY_SEGMENT_LABELS}
                selectedIndex={type === 'INCOME' ? 1 : 0}
                appearance={colors.isDark ? 'dark' : 'light'}
                onChange={event =>
                  handleSelectType(
                    event.nativeEvent.selectedSegmentIndex === 1 ? 'INCOME' : 'EXPENSE',
                  )
                }
                style={styles.segmentedControl}
              />
            ) : null}

            <CrudSectionHeader title="Родительская категория" />
            <CrudGroupedCard>
              <CrudRow
                label={selectedParent ? selectedParent.name : 'Нет'}
                disabled={saving || busyAction}
                onPress={handleOpenParentPicker}
                left={
                  selectedParent ? (
                    <CategoryIcon
                      name={selectedParent.icon || 'other-1'}
                      color={selectedParent.color || colors.iconPrimary}
                      backgroundColor="transparent"
                      size={26}
                    />
                  ) : (
                    <View
                      style={[
                        styles.dashedCircle,
                        { borderColor: modalPalette.textSecondary },
                      ]}
                    />
                  )
                }
                right={
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={modalPalette.textSecondary}
                  />
                }
              />
            </CrudGroupedCard>
            <CrudHelperText
              text={
                isEdit && initialSnapshot.parentId !== null
                  ? 'Можно перенести категорию в другую группу (до 5 уровней вложенности).'
                  : 'Оставьте «Нет» для категории верхнего уровня.'
              }
            />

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
                editable={!saving && !busyAction}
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
                disabled={saving || busyAction}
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
                disabled={saving || busyAction}
                onPress={handleOpenColorPicker}
                right={
                  <CrudPreviewSlot>
                    <CrudColorDot color={color} size={20} />
                  </CrudPreviewSlot>
                }
              />
            </CrudGroupedCard>

            {isEdit ? (
              <CrudGroupedCard>
                <View style={styles.switchCardRow}>
                  <View style={styles.switchCardText}>
                    <Text style={[styles.switchTitle, { color: modalPalette.textPrimary }]}>
                      Скрыть категорию
                    </Text>
                    <Text
                      style={[styles.switchSubtitle, { color: modalPalette.textSecondary }]}
                    >
                      Скрытая категория пропадает из списка доступных, но история
                      операций по ней останется
                    </Text>
                  </View>
                  <Switch
                    value={isHidden}
                    onValueChange={next => {
                      dirtyFieldsRef.current.isHidden = true;
                      setIsHidden(next);
                    }}
                    disabled={saving || busyAction}
                    trackColor={{ false: switchTrackOff, true: accentColor }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor={switchTrackOff}
                  />
                </View>
              </CrudGroupedCard>
            ) : null}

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
            onPress={!isSystem ? handleDelete : handleReset}
            disabled={saving || busyAction || (isSystem && !canReset)}
            accessibilityRole="button"
            accessibilityLabel={
              !isSystem ? 'Удалить категорию' : 'Сбросить к стандарту'
            }
            style={[
              styles.bottomActionCircle,
              {
                backgroundColor: colors.cardSurface,
                borderColor: colors.border,
              },
              (saving || busyAction || (isSystem && !canReset)) &&
                styles.bottomActionDisabled,
            ]}
          >
            <Ionicons
              name={!isSystem ? 'trash-outline' : 'refresh-outline'}
              size={22}
              color={colors.textMain}
            />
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
  segmentedControl: {
    width: '100%',
    height: 36,
    marginBottom: 14,
  },
  dashedCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  nameInput: {
    minHeight: 50,
    paddingHorizontal: 16,
    ...MODAL_TYPOGRAPHY.rowTitle,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  switchCardText: {
    flex: 1,
  },
  switchTitle: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  switchSubtitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginTop: 4,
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
