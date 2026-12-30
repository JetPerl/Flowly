import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  Alert,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { resolveTagIconGlyph } from '@/components/crud/entityConstants';
import { useTransactionDraft, type DraftTag } from '@/context/_TransactionDraftContext';
import {
  useDeleteTagMutation,
  useTagsQuery,
  useUpdateTagMutation,
} from '@/entities/tag/queries';
import {
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
  type ModalPalette,
  type ThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  createModalHeaderButtons,
  getModalSaveAccentColor,
  ModalPrimaryButton,
  PickerListSkeleton,
  SearchEmptyStateCard,
  SelectableIconCircle,
  useToast,
} from '@/shared/ui';
import type { TagDto } from '@/types/tag';

const DEFAULT_ACCENT = '#2BAF8C';
const EDIT_TRANSITION_MS = 220;
const EDIT_EASING = Easing.out(Easing.cubic);

interface TagRowProps {
  tag: TagDto;
  isSelected: boolean;
  isPrevSelected?: boolean;
  isNextSelected?: boolean;
  isEditing: boolean;
  isSortable: boolean;
  editProgress: SharedValue<number>;
  restoreColor: string;
  colors: ThemeColors;
  onPress: (tag: TagDto) => void;
  onLongPress: (tag: TagDto) => void;
  onRemoveAction: (tag: TagDto) => void;
}

const TagRow = memo(({
  tag,
  isSelected,
  isPrevSelected = false,
  isNextSelected = false,
  isEditing,
  isSortable,
  editProgress,
  restoreColor,
  colors,
  onPress,
  onLongPress,
  onRemoveAction,
}: TagRowProps) => {
  const isHidden = Boolean(tag.isHidden);
  const isSystem = Boolean(tag.isSystem);
  const rowModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
  const secondaryTextColor = rowModalPalette.textSecondary;
  const selectedRowBg = rowModalPalette.selectedRow;
  const tagIconColor = tag.color || colors.iconPrimary;
  const trimmedColor = tag.color?.trim();
  const tagCircleBg =
    trimmedColor && /^#[0-9a-fA-F]{6}$/.test(trimmedColor)
      ? `${trimmedColor}${colors.isDark ? '26' : '1C'}`
      : colors.iconSurface;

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
    onPress(tag);
  }, [onPress, tag]);

  const handleLongPress = useCallback(() => {
    if (isEditing) return;
    onLongPress(tag);
  }, [isEditing, onLongPress, tag]);

  const handleRemovePress = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onRemoveAction(tag);
  }, [onRemoveAction, tag]);

  return (
    <TouchableOpacity
      style={[
        styles.tagRow,
        isSelected && !isEditing && { backgroundColor: selectedRowBg },
        isSelected && !isEditing && isPrevSelected && styles.tagRowMergeTop,
        isSelected && !isEditing && isNextSelected && styles.tagRowMergeBottom,
        isHidden && styles.hiddenRow,
      ]}
      activeOpacity={0.7}
      onPress={handlePress}
      onLongPress={handleLongPress}
    >
      <View style={styles.sheetItemLeft}>
        <Animated.View
          pointerEvents={isEditing ? 'auto' : 'none'}
          style={[styles.deleteSlot, deleteSlotStyle]}
        >
          <TouchableOpacity
            onPress={handleRemovePress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              isHidden
                ? `Показать ${tag.name}`
                : isSystem
                  ? `Скрыть ${tag.name}`
                  : `Удалить ${tag.name}`
            }
            style={styles.deleteButton}
          >
            <Ionicons
              name={isHidden ? 'add-circle' : 'remove-circle'}
              size={22}
              color={isHidden ? restoreColor : colors.danger}
            />
          </TouchableOpacity>
        </Animated.View>

        <SelectableIconCircle
          size={44}
          circleBackgroundColor={tagCircleBg}
          selected={isSelected && !isEditing}
          style={styles.iconBadgeHost}
        >
          <Ionicons
            name={resolveTagIconGlyph(tag.icon)}
            size={25}
            color={tagIconColor}
          />
        </SelectableIconCircle>
        <View style={styles.titleRow}>
          <Text
            style={[
              styles.sheetItemText,
              { color: isHidden ? secondaryTextColor : colors.textMain },
            ]}
            numberOfLines={1}
          >
            {tag.name}
          </Text>
        </View>
      </View>

      {isEditing && isSortable ? (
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
      ) : null}
    </TouchableOpacity>
  );
});

export default function TransactionTagsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette: ModalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const { draft, setTags } = useTransactionDraft();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [reorderedTags, setReorderedTags] = useState<TagDto[] | null>(null);

  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const editProgress = useSharedValue(0);

  useEffect(() => {
    editProgress.value = withTiming(isEditing ? 1 : 0, {
      duration: EDIT_TRANSITION_MS,
      easing: EDIT_EASING,
    });
  }, [editProgress, isEditing]);

  const tagsQuery = useTagsQuery(isEditing);
  const updateTagMutation = useUpdateTagMutation();
  const deleteTagMutation = useDeleteTagMutation();

  const serverTags = useMemo<TagDto[]>(
    () => (Array.isArray(tagsQuery.data) ? tagsQuery.data : []),
    [tagsQuery.data],
  );
  const tags = reorderedTags ?? serverTags;
  const loading = tagsQuery.isLoading && serverTags.length === 0;

  useEffect(() => {
    if (tags.length === 0 && isEditing) {
      setIsEditing(false);
    }
  }, [isEditing, tags.length]);

  const accentColor = colors.income || DEFAULT_ACCENT;

  const normalizedSearch = search.trim().toLowerCase();
  const isSearching = normalizedSearch.length > 0;

  const filteredTags = useMemo(() => {
    if (!normalizedSearch) return tags;
    return tags.filter(tag => tag.name.toLowerCase().includes(normalizedSearch));
  }, [tags, normalizedSearch]);

  const [selectedTagIds, setSelectedTagIds] = useState<Set<number>>(
    () => new Set(draft.tags.map(t => t.id)),
  );

  const handleOpenCreate = useCallback(() => {
    router.push('/transactions/new/tag-new');
  }, [router]);

  const handleOpenEdit = useCallback(
    (tag: TagDto) => {
      router.push({
        pathname: '/transactions/new/tag-new',
        params: { id: String(tag.id) },
      });
    },
    [router],
  );

  const handleRemoveAction = useCallback(
    (tag: TagDto) => {
      if (tag.isHidden) {
        void updateTagMutation
          .mutateAsync({ id: tag.id, payload: { isHidden: false } })
          .then(() => {
            setReorderedTags(null);
          })
          .catch((e: unknown) => {
            const msg =
              e instanceof Error ? e.message : 'Не удалось показать метку';
            showToast({ message: msg, tone: 'error' });
          });
        return;
      }

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (tag.isSystem) {
        Alert.alert(
          'Скрыть метку?',
          `Стандартную метку «${tag.name}» нельзя удалить, но её можно скрыть из списка.`,
          [
            { text: 'Отмена', style: 'cancel' },
            {
              text: 'Скрыть',
              style: 'destructive',
              onPress: () => {
                void updateTagMutation
                  .mutateAsync({ id: tag.id, payload: { isHidden: true } })
                  .then(() => {
                    setReorderedTags(null);
                    setSelectedTagIds(prev => {
                      if (!prev.has(tag.id)) return prev;
                      const next = new Set(prev);
                      next.delete(tag.id);
                      return next;
                    });
                    if (draft.tags.some(t => t.id === tag.id)) {
                      setTags(draft.tags.filter(t => t.id !== tag.id));
                    }
                  })
                  .catch((e: unknown) => {
                    const msg =
                      e instanceof Error ? e.message : 'Не удалось скрыть метку';
                    showToast({ message: msg, tone: 'error' });
                  });
              },
            },
          ],
          { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
        );
        return;
      }

      Alert.alert(
        'Удалить метку?',
        `Метка «${tag.name}» будет отвязана от всех операций и удалена без возможности восстановления.`,
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: () => {
              void deleteTagMutation
                .mutateAsync(tag.id)
                .then(() => {
                  setReorderedTags(null);
                  setSelectedTagIds(prev => {
                    if (!prev.has(tag.id)) return prev;
                    const next = new Set(prev);
                    next.delete(tag.id);
                    return next;
                  });
                  if (draft.tags.some(t => t.id === tag.id)) {
                    setTags(draft.tags.filter(t => t.id !== tag.id));
                  }
                })
                .catch((e: unknown) => {
                  const msg =
                    e instanceof Error ? e.message : 'Не удалось удалить метку';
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
      deleteTagMutation,
      draft.tags,
      setTags,
      showToast,
      updateTagMutation,
    ],
  );

  const handleRowPress = useCallback(
    (tag: TagDto) => {
      if (isEditing || tag.isHidden) {
        handleOpenEdit(tag);
        return;
      }
      setSelectedTagIds(prev => {
        const next = new Set(prev);
        if (next.has(tag.id)) {
          next.delete(tag.id);
        } else {
          next.add(tag.id);
        }
        return next;
      });
    },
    [handleOpenEdit, isEditing],
  );

  const handleSave = useCallback(() => {
    const tagsById = new Map<number, DraftTag>();
    for (const t of draft.tags) {
      tagsById.set(t.id, t);
    }
    for (const t of tags) {
      tagsById.set(t.id, {
        id: t.id,
        name: t.name,
        color: t.color,
        icon: t.icon,
      });
    }
    const nextTags: DraftTag[] = [];
    for (const t of tags) {
      if (selectedTagIds.has(t.id)) {
        const resolved = tagsById.get(t.id);
        if (resolved) nextTags.push(resolved);
      }
    }
    for (const id of selectedTagIds) {
      if (!nextTags.some(t => t.id === id)) {
        const fallback = tagsById.get(id);
        if (fallback) nextTags.push(fallback);
      }
    }
    setTags(nextTags);
    router.back();
  }, [draft.tags, router, selectedTagIds, setTags, tags]);

  const handleReorder = useCallback<SortableGridDragEndCallback<TagDto>>(
    async ({ data }) => {
      setReorderedTags(data);

      const updates = data
        .map((tag, index) => ({
          id: tag.id,
          nextOrder: index + 1,
          prevOrder: tag.sortOrder,
        }))
        .filter(item => item.prevOrder !== item.nextOrder);

      if (updates.length === 0) return;

      try {
        await Promise.all(
          updates.map(item =>
            updateTagMutation.mutateAsync({
              id: item.id,
              payload: { sortOrder: item.nextOrder },
            }),
          ),
        );
        setReorderedTags(null);
      } catch (e: unknown) {
        setReorderedTags(null);
        const msg =
          e instanceof Error ? e.message : 'Не удалось сохранить порядок меток';
        showToast({ message: msg, tone: 'error' });
      }
    },
    [showToast, updateTagMutation],
  );

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onAdd: isEditing ? undefined : handleOpenCreate,
        onEdit: tags.length > 0 ? () => setIsEditing(prev => !prev) : undefined,
        isEditing,
        saveAccentColor,
      }),
    [colors.textMain, handleOpenCreate, isEditing, router, saveAccentColor, tags.length],
  );

  const searchBarOptions = useMemo(
    () => ({
      placeholder: 'Поиск',
      placement: 'stacked' as const,
      hideWhenScrolling: false,
      textColor: modalPalette.textPrimary,
      headerIconColor: modalPalette.textSecondary,
      hintTextColor: modalPalette.textSecondary,
      onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
        setSearch((nativeEvent.text ?? '').toString()),
      onCancelButtonPress: () => setSearch(''),
    }),
    [modalPalette.textPrimary, modalPalette.textSecondary],
  );

  const keyExtractor = useCallback((item: TagDto) => String(item.id), []);

  const renderSortableItem = useCallback<SortableGridRenderItem<TagDto>>(
    ({ item }) => (
      <TagRow
        tag={item}
        isSelected={false}
        isEditing={isEditing}
        isSortable
        editProgress={editProgress}
        restoreColor={accentColor}
        colors={colors}
        onPress={handleRowPress}
        onLongPress={handleRemoveAction}
        onRemoveAction={handleRemoveAction}
      />
    ),
    [accentColor, colors, editProgress, handleRemoveAction, handleRowPress, isEditing],
  );

  const useSortable = isEditing && !isSearching;
  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const showSaveBar =
    !loading && !isEditing && !(tagsQuery.isError && tags.length === 0);
  const scrollBottomPadding = showSaveBar
    ? Platform.OS === 'ios'
      ? Math.max(54 + bottomBarPaddingBottom - insets.bottom + 14, 72)
      : 54 + bottomBarPaddingBottom + 14
    : Platform.OS === 'ios'
      ? 16
      : Math.max(insets.bottom, 16) + 12;

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Метки',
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
          contentContainerStyle={styles.listContent}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <PickerListSkeleton rows={6} showSubtitle={false} />
        </ScrollView>
      ) : tagsQuery.isError && tags.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
            Не удалось загрузить метки
          </Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primarySoft }]}
            onPress={() => {
              tagsQuery.refetch();
            }}
          >
            <Text style={[styles.retryText, { color: accentColor }]}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Animated.ScrollView
          ref={scrollableRef}
          keyboardShouldPersistTaps="handled"
          indicatorStyle={colors.isDark ? 'white' : 'black'}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: scrollBottomPadding },
          ]}
        >
          {filteredTags.length === 0 ? (
            isSearching ? (
              <SearchEmptyStateCard query={search} variant="modal" />
            ) : (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                  Метки отсутствуют. Нажмите «+», чтобы создать новую.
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
                  data={filteredTags}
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
                filteredTags.map((tag, index) => {
                  const selected = !isEditing && selectedTagIds.has(tag.id);
                  const prevSelected =
                    selected && index > 0 && selectedTagIds.has(filteredTags[index - 1].id);
                  const nextSelected =
                    selected &&
                    index < filteredTags.length - 1 &&
                    selectedTagIds.has(filteredTags[index + 1].id);
                  return (
                    <TagRow
                      key={tag.id}
                      tag={tag}
                      isSelected={selected}
                      isPrevSelected={prevSelected}
                      isNextSelected={nextSelected}
                      isEditing={isEditing}
                      isSortable={false}
                      editProgress={editProgress}
                      restoreColor={accentColor}
                      colors={colors}
                      onPress={handleRowPress}
                      onLongPress={handleRemoveAction}
                      onRemoveAction={handleRemoveAction}
                    />
                  );
                })
              )}
            </View>
          )}
        </Animated.ScrollView>
      )}

      {showSaveBar ? (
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
            label="Сохранить"
            onPress={handleSave}
            accessibilityLabel="Сохранить метки"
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  listContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 10,
    paddingBottom: 28,
  },
  cardBlock: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 18,
  },
  tagRowMergeTop: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  tagRowMergeBottom: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  hiddenRow: {
    opacity: 0.58,
  },
  sheetItemLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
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
  titleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetItemText: {
    ...MODAL_TYPOGRAPHY.rowTitle,
    flexShrink: 1,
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
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
});
