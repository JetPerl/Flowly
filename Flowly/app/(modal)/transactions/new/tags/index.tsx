import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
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
import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { TagIconBadge } from '@/components/crud/CrudFormParts';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { queryKeys } from '@/core/query/queryKeys';
import { updateTag } from '@/entities/tag/api';
import { useTagsQuery } from '@/entities/tag/queries';
import {
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
  type ModalPalette,
  type ThemeColors,
} from '@/shared/theme';
import { createModalHeaderButtons, useToast } from '@/shared/ui';
import type { TagDto } from '@/types/tag';

const DEFAULT_ACCENT = '#2BAF8C';
const EDIT_TRANSITION_MS = 220;
const EDIT_EASING = Easing.out(Easing.cubic);

interface TagRowProps {
  tag: TagDto;
  isSelected: boolean;
  isEditing: boolean;
  isSortable: boolean;
  editProgress: SharedValue<number>;
  colors: ThemeColors;
  onPress: (tag: TagDto) => void;
}

const TagRow = memo(({
  tag,
  isSelected,
  isEditing,
  isSortable,
  editProgress,
  colors,
  onPress,
}: TagRowProps) => {
  const isHidden = Boolean(tag.isHidden);
  const modalBg = colors.isDark ? '#1C1C1E' : '#F7F7F7';
  const secondaryTextColor = colors.isDark ? '#A3A3A5' : '#757575';
  const selectedRowBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.09)'
    : '#F6F7FC';
  const badgeBg = colors.textMain;
  const badgeCheckColor = modalBg;

  const editHandleStyle = useAnimatedStyle(() => {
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

  return (
    <View
      style={[
        styles.rowContainer,
        isSelected && [styles.selectedRowWrap, { backgroundColor: selectedRowBg }],
        isHidden && styles.hiddenRow,
      ]}
    >
      <TouchableOpacity
        style={[
          styles.sheetItem,
          { borderBottomColor: colors.divider },
          isSelected && styles.selectedSheetItem,
        ]}
        activeOpacity={0.7}
        onPress={handlePress}
      >
        <View style={styles.sheetItemLeft}>
          <View style={styles.iconBadgeHost}>
            <TagIconBadge icon={tag.icon} color={tag.color} size={30} />
            {isSelected ? (
              <View style={[styles.selectedBadgeRing, { backgroundColor: modalBg }]}>
                <View
                  style={[styles.selectedBadgeInner, { backgroundColor: badgeBg }]}
                >
                  <FontAwesome6 name="check" size={8} color={badgeCheckColor} />
                </View>
              </View>
            ) : null}
          </View>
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
            {isHidden ? (
              <Ionicons
                name="eye-off-outline"
                size={16}
                color={secondaryTextColor}
                style={styles.hiddenEyeIcon}
              />
            ) : null}
          </View>
        </View>

        {isSortable ? (
          <Animated.View
            style={[styles.handleWrap, editHandleStyle]}
            pointerEvents={isEditing ? 'auto' : 'none'}
          >
            <Sortable.Handle>
              <View style={styles.dragHandle}>
                <Ionicons
                  name="reorder-three-outline"
                  size={22}
                  color={colors.textSecondary}
                />
              </View>
            </Sortable.Handle>
          </Animated.View>
        ) : isEditing ? (
          <Ionicons
            name="chevron-forward"
            size={17}
            color={colors.textSecondary}
          />
        ) : null}
      </TouchableOpacity>
    </View>
  );
});

export default function TransactionTagsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette: ModalPalette = useModalPalette();
  const queryClient = useQueryClient();
  const { draft, toggleTag } = useTransactionDraft();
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

  const serverTags = useMemo<TagDto[]>(
    () => (Array.isArray(tagsQuery.data) ? tagsQuery.data : []),
    [tagsQuery.data],
  );
  const tags = reorderedTags ?? serverTags;
  const loading = tagsQuery.isLoading && serverTags.length === 0;

  const accentColor = colors.income || DEFAULT_ACCENT;

  const normalizedSearch = search.trim().toLowerCase();
  const isSearching = normalizedSearch.length > 0;

  const filteredTags = useMemo(() => {
    if (!normalizedSearch) return tags;
    return tags.filter(tag => tag.name.toLowerCase().includes(normalizedSearch));
  }, [tags, normalizedSearch]);

  const selectedTagIds = useMemo(
    () => new Set(draft.tags.map(t => t.id)),
    [draft.tags],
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

  const handleRowPress = useCallback(
    (tag: TagDto) => {
      if (isEditing || tag.isHidden) {
        handleOpenEdit(tag);
        return;
      }
      toggleTag({ id: tag.id, name: tag.name, color: tag.color });
    },
    [handleOpenEdit, isEditing, toggleTag],
  );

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
        const updatedList = await Promise.all(
          updates.map(item => updateTag(item.id, { sortOrder: item.nextOrder })),
        );
        await queryClient.invalidateQueries({ queryKey: queryKeys.tags.all });
        for (const updated of updatedList) {
          queryClient.setQueryData(queryKeys.tags.detail(updated.id), updated);
        }
        setReorderedTags(null);
      } catch (e: unknown) {
        setReorderedTags(null);
        const msg =
          e instanceof Error ? e.message : 'Не удалось сохранить порядок меток';
        showToast({ message: msg, tone: 'error' });
      }
    },
    [queryClient, showToast],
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
        colors={colors}
        onPress={handleRowPress}
      />
    ),
    [colors, editProgress, handleRowPress, isEditing],
  );

  const useSortable = isEditing && !isSearching;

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
        <View style={styles.center}>
          <ActivityIndicator size="large" color={modalPalette.textSecondary} />
        </View>
      ) : tagsQuery.isError ? (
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
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.listContent}
        >
          {filteredTags.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                {isSearching
                  ? 'Ничего не найдено'
                  : 'Метки отсутствуют. Нажмите «+», чтобы создать новую.'}
              </Text>
            </View>
          ) : useSortable ? (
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
            filteredTags.map(tag => (
              <TagRow
                key={tag.id}
                tag={tag}
                isSelected={!isEditing && selectedTagIds.has(tag.id)}
                isEditing={isEditing}
                isSortable={false}
                editProgress={editProgress}
                colors={colors}
                onPress={handleRowPress}
              />
            ))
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  listContent: {
    paddingTop: 6,
    paddingBottom: 28,
  },
  rowContainer: {
    paddingLeft: 18,
    paddingRight: 18,
  },
  selectedRowWrap: {
    marginLeft: 8,
    marginRight: 8,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: 16,
  },
  hiddenRow: {
    opacity: 0.58,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectedSheetItem: {
    borderBottomWidth: 0,
  },
  sheetItemLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginRight: 8,
  },
  iconBadgeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeRing: {
    position: 'absolute',
    right: -3,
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
  hiddenEyeIcon: {
    flexShrink: 0,
  },
  handleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 32,
    height: 32,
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
