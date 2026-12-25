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
import {
  CrudColorDot,
  CrudGroupedCard,
  CrudPreviewSlot,
  CrudRow,
  CrudSectionHeader,
  TagIconBadge,
} from '@/components/crud/CrudFormParts';
import {
  ENTITY_COLORS,
  validateEntityName,
} from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline, isTempId } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { getTagById } from '@/entities/tag/api';
import {
  findFreshestCachedTag,
  useCreateTagMutation,
  useDeleteTagMutation,
  useResetTagMutation,
  useUpdateTagMutation,
} from '@/entities/tag/queries';
import { usePickerSessionStore } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import {
  createModalHeaderButtons,
  CrudFormSkeleton,
  getModalSaveAccentColor,
  useToast,
} from '@/shared/ui';
import type { TagDto, TagUpdateRequest } from '@/types/tag';

interface TagFormSnapshot {
  name: string;
  color: string;
  icon: string;
  isHidden: boolean;
}

interface DirtyFields {
  name: boolean;
  color: boolean;
  icon: boolean;
  isHidden: boolean;
}

export default function TagFormModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { draft, setTags } = useTransactionDraft();
  const { showToast } = useToast();
  const registerAppearancePicker = usePickerSessionStore(s => s.registerAppearancePicker);

  const editId =
    typeof params.id === 'string' && params.id.trim()
      ? Number(params.id)
      : null;
  const isEdit = editId !== null && Number.isFinite(editId) && editId !== 0;

  const cachedTag = useMemo<TagDto | null>(() => {
    if (!isEdit || !editId) return null;
    return findFreshestCachedTag(queryClient, editId);
  }, [editId, isEdit, queryClient]);

  const [loading, setLoading] = useState(isEdit && !cachedTag);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const createTagMutation = useCreateTagMutation();
  const updateTagMutation = useUpdateTagMutation();
  const resetTagMutation = useResetTagMutation();
  const deleteTagMutation = useDeleteTagMutation();

  const [name, setName] = useState(cachedTag?.name || '');
  const [color, setColor] = useState<string>(cachedTag?.color || ENTITY_COLORS[21]);
  const [icon, setIcon] = useState<string>(cachedTag?.icon || 'tag');
  const [isHidden, setIsHidden] = useState(Boolean(cachedTag?.isHidden));
  const [isSystem, setIsSystem] = useState(Boolean(cachedTag?.isSystem));
  const [isCustomized, setIsCustomized] = useState(Boolean(cachedTag?.isCustomized));
  const [serverIsHidden, setServerIsHidden] = useState(Boolean(cachedTag?.isHidden));
  const [initialSnapshot, setInitialSnapshot] = useState<TagFormSnapshot>({
    name: cachedTag?.name || '',
    color: cachedTag?.color || ENTITY_COLORS[21],
    icon: cachedTag?.icon || 'tag',
    isHidden: Boolean(cachedTag?.isHidden),
  });
  const [errorText, setErrorText] = useState<string | null>(null);

  const dirtyFieldsRef = useRef<DirtyFields>({
    name: false,
    color: false,
    icon: false,
    isHidden: false,
  });

  useEffect(() => {
    if (!isEdit || !editId || isTempId(editId) || !getIsOnline()) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const tag = await getTagById(editId);
        if (!active) return;
        queryClient.setQueryData(queryKeys.tags.detail(editId), tag);

        const nextName = tag.name || '';
        const nextColor = tag.color || ENTITY_COLORS[21];
        const nextIcon = tag.icon || 'tag';
        const nextHidden = Boolean(tag.isHidden);

        setIsSystem(Boolean(tag.isSystem));
        setIsCustomized(Boolean(tag.isCustomized));
        setServerIsHidden(nextHidden);
        setInitialSnapshot({
          name: nextName,
          color: nextColor,
          icon: nextIcon,
          isHidden: nextHidden,
        });

        const dirty = dirtyFieldsRef.current;
        if (!dirty.name) setName(nextName);
        if (!dirty.color) setColor(nextColor);
        if (!dirty.icon) setIcon(nextIcon);
        if (!dirty.isHidden) setIsHidden(nextHidden);
      } catch (e: unknown) {
        if (!active) return;
        if (!cachedTag) {
          const msg = e instanceof Error ? e.message : 'Не удалось загрузить метку.';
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
  }, [cachedTag, editId, isEdit, queryClient, router]);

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
        entity: 'tag',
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
        entity: 'tag',
        selectedColor: color,
      },
    });
  }, [color, registerAppearancePicker, router]);

  const handleSave = useCallback(async () => {
    const nameError = validateEntityName(name, 'Название метки', 1, 50);
    if (nameError) {
      setErrorText(nameError);
      return;
    }

    setErrorText(null);
    setSaving(true);
    try {
      if (isEdit && editId) {
        const payload: TagUpdateRequest = {};
        const trimmedName = name.trim();
        if (trimmedName !== initialSnapshot.name.trim()) {
          payload.name = trimmedName;
        }
        if (color.toUpperCase() !== initialSnapshot.color.toUpperCase()) {
          payload.color = color;
        }
        if (icon !== initialSnapshot.icon) {
          payload.icon = icon;
        }
        if (isHidden !== initialSnapshot.isHidden) {
          payload.isHidden = isHidden;
        }

        const changedKeys = Object.keys(payload);
        if (changedKeys.length === 0) {
          router.back();
          return;
        }

        const updated = await updateTagMutation.mutateAsync({
          id: editId,
          payload,
        });

        if (updated.isHidden && draft.tags.some(t => t.id === updated.id)) {
          setTags(draft.tags.filter(t => t.id !== updated.id));
        } else if (draft.tags.some(t => t.id === updated.id)) {
          setTags(
            draft.tags.map(t =>
              t.id === updated.id
                ? {
                    id: updated.id,
                    name: updated.name,
                    color: updated.color,
                    icon: updated.icon,
                  }
                : t,
            ),
          );
        }

        const onlyVisibilityChanged =
          changedKeys.length === 1 && changedKeys[0] === 'isHidden';
        showToast({
          message: onlyVisibilityChanged
            ? updated.isHidden
              ? 'Метка скрыта'
              : 'Метка снова видна'
            : 'Метка обновлена',
          tone: 'success',
        });
      } else {
        await createTagMutation.mutateAsync({
          name: name.trim(),
          color,
          icon,
        });
        showToast({ message: 'Метка создана', tone: 'success' });
      }
      router.back();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Не удалось сохранить метку';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    color,
    createTagMutation,
    draft.tags,
    editId,
    icon,
    initialSnapshot.color,
    initialSnapshot.icon,
    initialSnapshot.isHidden,
    initialSnapshot.name,
    isEdit,
    isHidden,
    name,
    router,
    setTags,
    showToast,
    updateTagMutation,
  ]);

  const handleReset = useCallback(() => {
    if (!isEdit || !editId || !isSystem) return;
    Alert.alert(
      'Сбросить метку?',
      'Стандартная метка вернётся к исходным названию, цвету, иконке и видимости.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сбросить',
          onPress: async () => {
            setBusyAction(true);
            try {
              const reset = await resetTagMutation.mutateAsync(editId);
              if (draft.tags.some(t => t.id === reset.id)) {
                setTags(
                  draft.tags.map(t =>
                    t.id === reset.id
                      ? {
                          id: reset.id,
                          name: reset.name,
                          color: reset.color,
                          icon: reset.icon,
                        }
                      : t,
                  ),
                );
              }
              showToast({ message: 'Метка сброшена к стандарту', tone: 'success' });
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось сбросить метку';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [draft.tags, editId, isEdit, isSystem, resetTagMutation, router, setTags, showToast]);

  const handleDelete = useCallback(() => {
    if (!isEdit || !editId || isSystem) return;
    Alert.alert(
      'Удалить метку?',
      'Метка будет отвязана от всех операций и удалена без возможности восстановления.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            setBusyAction(true);
            try {
              await deleteTagMutation.mutateAsync(editId);
              if (draft.tags.some(t => t.id === editId)) {
                setTags(draft.tags.filter(t => t.id !== editId));
              }
              showToast({ message: 'Метка удалена', tone: 'success' });
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось удалить метку';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [deleteTagMutation, draft.tags, editId, isEdit, isSystem, router, setTags, showToast]);

  const accentColor = colors.income;
  const hasChanges =
    !isEdit ||
    name.trim() !== initialSnapshot.name.trim() ||
    icon !== initialSnapshot.icon ||
    color.toUpperCase() !== initialSnapshot.color.toUpperCase() ||
    isHidden !== initialSnapshot.isHidden;
  const canSave = !loading && !saving && !busyAction && name.trim().length > 0 && hasChanges;
  const canReset = isSystem && (isCustomized || serverIsHidden);
  const switchTrackOff = colors.isDark ? '#3A3A3C' : '#D1D1D6';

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
          title: isEdit ? 'Метка' : 'Новая метка',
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
              accessibilityLabel="Удалить метку"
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
          <CrudFormSkeleton variant="tag" />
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
                    <TagIconBadge icon={icon} color={color} size={32} />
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
                      Скрыть метку
                    </Text>
                    <Text
                      style={[styles.switchSubtitle, { color: modalPalette.textSecondary }]}
                    >
                      Скрытая метка пропадает из списка доступных, но история операций
                      по ней останется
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
              !isSystem ? 'Удалить метку' : 'Сбросить к стандарту'
            }
            style={[
              styles.bottomActionCircle,
              {
                backgroundColor: modalPalette.block,
                borderColor: modalPalette.blockBorder,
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
