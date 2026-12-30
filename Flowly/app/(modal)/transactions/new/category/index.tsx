import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  LinearTransition,
  interpolate,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import CategoryIcon from '@/components/CategoryIcon';
import { MAX_CATEGORY_DEPTH } from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { getCategories } from '@/entities/category/api';
import {
  useCategoriesListQuery,
  useDeleteCategoryMutation,
  useReorderCategoriesMutation,
  useUpdateCategoryMutation,
} from '@/entities/category/queries';
import {
  CATEGORY_ROW_HEIGHT,
  buildReorderedSiblingItems,
  computeDragTargetSlot,
  computeSiblingShiftY,
  computeSiblingSlotGeometry,
  flattenVisibleCategoryTree,
  type FlatCategoryRow,
} from '@/features/categories/domain/categoryTreeDrag';
import { usePickerSessionStore } from '@/features/pickers';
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
  createModalHeaderButtons,
  getModalSaveAccentColor,
  PickerListSkeleton,
  SearchEmptyStateCard,
  SelectableIconCircle,
  useToast,
} from '@/shared/ui';
import type { CategoryDto, EditableCategoryType } from '@/types/category';

const DEFAULT_ACCENT = '#2BAF8C';
const CATEGORY_SEGMENT_LABELS = ['Расход', 'Доход'];
const TRANSITION_DURATION_MS = 240;
const TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const CATEGORY_ROW_LAYOUT = LinearTransition.duration(
  TRANSITION_DURATION_MS,
).easing(TRANSITION_EASING);
const CATEGORY_ROW_ENTERING = FadeIn.duration(180)
  .delay(40)
  .easing(TRANSITION_EASING);
const CATEGORY_ROW_EXITING = FadeOut.duration(100).easing(
  TRANSITION_EASING,
);
const EDIT_ACTION_ADD_WIDTH = 34;
const EDIT_ACTION_HANDLE_WIDTH = 36;
const AUTO_SCROLL_EDGE_PX = 68;
const AUTO_SCROLL_MAX_SPEED_PX_PER_FRAME = 12;

function getCategoryCircleBg(
  categoryColor: string | null | undefined,
  isDark: boolean,
  fallbackBg: string,
): string {
  const trimmed = categoryColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `${trimmed}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

function filterCategoryTree(nodes: CategoryDto[], query: string): CategoryDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const result: CategoryDto[] = [];
  for (const node of nodes) {
    const selfMatches = node.name.toLowerCase().includes(q);
    const matchedChildren = filterCategoryTree(node.children ?? [], q);
    if (selfMatches || matchedChildren.length > 0) {
      result.push({
        ...node,
        children:
          selfMatches && matchedChildren.length === 0
            ? node.children ?? []
            : matchedChildren,
      });
    }
  }
  return result;
}

function triggerDragStartHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

function triggerSlotHaptic() {
  void Haptics.selectionAsync().catch(() => {});
}

interface DragSharedState {
  activeStartIndex: SharedValue<number>;
  activeCount: SharedValue<number>;
  fromSlot: SharedValue<number>;
  targetSlot: SharedValue<number>;
  groupStartIndex: SharedValue<number>;
  groupEndIndex: SharedValue<number>;
  siblingCounts: SharedValue<number[]>;
  dragVisualY: SharedValue<number>;
  rawTranslationY: SharedValue<number>;
  dragStartScrollY: SharedValue<number>;
  pointerYInViewport: SharedValue<number>;
}

const AnimatedCaret: React.FC<{
  expanded: boolean;
  color: string;
}> = memo(({ expanded, color }) => {
  const rotation = useSharedValue(expanded ? 0 : -90);

  useEffect(() => {
    rotation.value = withTiming(expanded ? 0 : -90, {
      duration: TRANSITION_DURATION_MS,
      easing: TRANSITION_EASING,
    });
  }, [expanded, rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Ionicons name="caret-down" size={16} color={color} />
    </Animated.View>
  );
});

const CategoryEditActions: React.FC<{
  editProgress: SharedValue<number>;
  isEditing: boolean;
  canAddChild: boolean;
  canDrag: boolean;
  categoryName: string;
  colors: ThemeColors;
  handleColor: string;
  dragGesture: ReturnType<typeof Gesture.Pan>;
  onAddSubcategory: () => void;
}> = memo(
  ({
    editProgress,
    isEditing,
    canAddChild,
    canDrag,
    categoryName,
    colors,
    handleColor,
    dragGesture,
    onAddSubcategory,
  }) => {
    const targetWidth =
      (canAddChild ? EDIT_ACTION_ADD_WIDTH : 0) +
      (canDrag ? EDIT_ACTION_HANDLE_WIDTH : 0);

    const animatedStyle = useAnimatedStyle(() => ({
      width: editProgress.value * targetWidth,
      opacity: editProgress.value,
      transform: [{ translateX: interpolate(editProgress.value, [0, 1], [10, 0]) }],
      overflow: 'hidden' as const,
    }));

    if (targetWidth === 0) return null;

    return (
      <Animated.View
        style={[styles.editActionsRow, animatedStyle]}
        pointerEvents={isEditing ? 'auto' : 'none'}
      >
        {canAddChild ? (
          <Pressable
            onPress={onAddSubcategory}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Добавить подкатегорию в ${categoryName}`}
            style={styles.actionBtn}
          >
            <Ionicons name="add" size={24} color={colors.textMain} />
          </Pressable>
        ) : null}

        {canDrag ? (
          <GestureDetector gesture={dragGesture}>
            <View
              style={styles.dragHandle}
              accessibilityRole="adjustable"
              accessibilityLabel={`Переместить ${categoryName}`}
            >
              <Ionicons
                name="reorder-three-outline"
                size={24}
                color={handleColor}
              />
            </View>
          </GestureDetector>
        ) : null}
      </Animated.View>
    );
  },
);

interface FlatCategoryRowItemProps {
  row: FlatCategoryRow;
  isEditing: boolean;
  isSearching: boolean;
  isSelected: boolean;
  enableLayoutAnim: boolean;
  editProgress: SharedValue<number>;
  dragState: DragSharedState;
  scrollOffsetYSV: SharedValue<number>;
  scrollViewTopSV: SharedValue<number>;
  accentColor: string;
  colors: ThemeColors;
  onSelect: (category: CategoryDto, parentName: string | null) => void;
  onAddSubcategory: (parent: CategoryDto) => void;
  onToggleCollapse: (id: number) => void;
  onLongPress: (category: CategoryDto) => void;
  onRemoveAction: (category: CategoryDto) => void;
  onCommitReorder: (
    siblingIds: readonly number[],
    fromSlot: number,
    toSlot: number,
  ) => void;
}

const FlatCategoryRowItem: React.FC<FlatCategoryRowItemProps> = memo(
  ({
    row,
    isEditing,
    isSearching,
    isSelected,
    enableLayoutAnim,
    editProgress,
    dragState,
    scrollOffsetYSV,
    scrollViewTopSV,
    accentColor,
    colors,
    onSelect,
    onAddSubcategory,
    onToggleCollapse,
    onLongPress,
    onRemoveAction,
    onCommitReorder,
  }) => {
    const {
      category,
      index,
      depth,
      parentName,
      hasChildren,
      isExpanded,
      isAncestorHidden,
      subtreeCount,
      siblingSlot,
      siblingCount,
      groupStartIndex,
      groupEndIndex,
      siblingSubtreeCounts,
      siblingIds,
      isLastInList,
    } = row;

    const canAddChild = depth + 1 < MAX_CATEGORY_DEPTH;
    const canDrag = !isSearching && siblingCount > 1;
    const showSelectedHighlight = isSelected && !isEditing;
    const showDivider = !showSelectedHighlight && !isLastInList;
    const isHiddenSelf = Boolean(category.isHidden);
    const isSystem = Boolean(category.isSystem);
    const isEffectivelyHidden = isHiddenSelf || isAncestorHidden;

    const rowModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
    const cardBg = rowModalPalette.block;
    const elevatedBg = rowModalPalette.blockElevated;
    const selectedRowBg = rowModalPalette.selectedRow;
    const secondaryTextColor = rowModalPalette.textSecondary;
    const iconCircleBg = getCategoryCircleBg(
      category.color,
      colors.isDark,
      colors.iconSurface,
    );
    const rowMarginLeft = depth === 0 ? 0 : 28 + (depth - 1) * 24;

    const deleteSlotStyle = useAnimatedStyle(() => {
      const p = editProgress.value;
      return {
        opacity: p,
        width: 32 * p,
        overflow: 'hidden',
      };
    });

    const rowAnimatedStyle = useAnimatedStyle(() => {
      const activeStart = dragState.activeStartIndex.value;
      if (activeStart < 0) {
        return {
          transform: [{ translateY: 0 }, { scale: 1 }],
          zIndex: 0,
          elevation: 0,
          shadowOpacity: 0,
          backgroundColor: showSelectedHighlight ? selectedRowBg : cardBg,
        };
      }

      const activeCount = dragState.activeCount.value;
      const isDragged = index >= activeStart && index < activeStart + activeCount;
      if (isDragged) {
        return {
          transform: [{ translateY: dragState.dragVisualY.value }, { scale: 1.015 }],
          zIndex: 100,
          elevation: 6,
          shadowOpacity: 0.14,
          backgroundColor: elevatedBg,
        };
      }

      const shiftY = computeSiblingShiftY(
        index,
        activeStart,
        activeCount,
        dragState.fromSlot.value,
        dragState.targetSlot.value,
        dragState.groupStartIndex.value,
        dragState.groupEndIndex.value,
        dragState.siblingCounts.value,
        CATEGORY_ROW_HEIGHT,
      );

      return {
        transform: [
          {
            translateY: withTiming(shiftY, {
              duration: 160,
              easing: TRANSITION_EASING,
            }),
          },
          { scale: 1 },
        ],
        zIndex: 0,
        elevation: 0,
        shadowOpacity: 0,
        backgroundColor: showSelectedHighlight ? selectedRowBg : cardBg,
      };
    }, [cardBg, elevatedBg, index, selectedRowBg, showSelectedHighlight]);

    const dragGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(isEditing && canDrag)
          .minDistance(2)
          .shouldCancelWhenOutside(false)
          .onStart(event => {
            dragState.activeStartIndex.value = index;
            dragState.activeCount.value = subtreeCount;
            dragState.fromSlot.value = siblingSlot;
            dragState.targetSlot.value = siblingSlot;
            dragState.groupStartIndex.value = groupStartIndex;
            dragState.groupEndIndex.value = groupEndIndex;
            dragState.siblingCounts.value = siblingSubtreeCounts;
            dragState.rawTranslationY.value = 0;
            dragState.dragVisualY.value = 0;
            dragState.dragStartScrollY.value = scrollOffsetYSV.value;
            dragState.pointerYInViewport.value =
              event.absoluteY - scrollViewTopSV.value;
            scheduleOnRN(triggerDragStartHaptic);
          })
          .onUpdate(event => {
            const scrollDelta =
              scrollOffsetYSV.value - dragState.dragStartScrollY.value;
            dragState.rawTranslationY.value = event.translationY;
            dragState.pointerYInViewport.value =
              event.absoluteY - scrollViewTopSV.value;

            const result = computeDragTargetSlot(
              event.translationY + scrollDelta,
              siblingSlot,
              siblingSubtreeCounts,
              CATEGORY_ROW_HEIGHT,
            );
            dragState.dragVisualY.value = result.visualY;
            if (result.targetSlot !== dragState.targetSlot.value) {
              dragState.targetSlot.value = result.targetSlot;
              scheduleOnRN(triggerSlotHaptic);
            }
          })
          .onFinalize(() => {
            dragState.pointerYInViewport.value = -1;
            const activeStart = dragState.activeStartIndex.value;
            if (activeStart !== index) return;

            const from = dragState.fromSlot.value;
            const finalToSlot = dragState.targetSlot.value;
            const counts = dragState.siblingCounts.value;
            const geo = computeSiblingSlotGeometry(
              from,
              counts,
              CATEGORY_ROW_HEIGHT,
            );
            const safeTo = Math.max(
              0,
              Math.min(finalToSlot, geo.slotTops.length - 1),
            );
            const targetRestY = geo.slotTops[safeTo] - geo.fromTop;

            dragState.dragVisualY.value = withTiming(
              targetRestY,
              { duration: 170, easing: TRANSITION_EASING },
              () => {
                if (safeTo !== from && counts.length > 1) {
                  scheduleOnRN(onCommitReorder, siblingIds, from, safeTo);
                } else {
                  dragState.activeStartIndex.value = -1;
                  dragState.activeCount.value = 0;
                  dragState.fromSlot.value = -1;
                  dragState.targetSlot.value = -1;
                  dragState.groupStartIndex.value = -1;
                  dragState.groupEndIndex.value = -1;
                  dragState.dragVisualY.value = 0;
                }
              },
            );
          }),
      [
        canDrag,
        dragState,
        groupEndIndex,
        groupStartIndex,
        index,
        isEditing,
        onCommitReorder,
        scrollOffsetYSV,
        scrollViewTopSV,
        siblingIds,
        siblingSlot,
        siblingSubtreeCounts,
        subtreeCount,
      ],
    );

    const handleAddChild = useCallback(
      () => onAddSubcategory(category),
      [category, onAddSubcategory],
    );

    const handleRowPress = useCallback(
      () => onSelect(category, parentName),
      [category, onSelect, parentName],
    );

    const handleRowLongPress = useCallback(() => {
      if (isEditing) return;
      onLongPress(category);
    }, [category, isEditing, onLongPress]);

    const handleRemovePress = useCallback(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onRemoveAction(category);
    }, [category, onRemoveAction]);

    const handleCaretPress = useCallback(
      () => onToggleCollapse(category.id),
      [category.id, onToggleCollapse],
    );

    return (
      <Animated.View
        layout={enableLayoutAnim ? CATEGORY_ROW_LAYOUT : undefined}
        entering={enableLayoutAnim ? CATEGORY_ROW_ENTERING : undefined}
        exiting={enableLayoutAnim ? CATEGORY_ROW_EXITING : undefined}
        style={[styles.categoryRowOuter, rowAnimatedStyle]}
      >
        <View
          style={[
            styles.categoryRowInner,
            rowMarginLeft > 0 && { paddingLeft: 12 + rowMarginLeft },
            isEffectivelyHidden && styles.hiddenRow,
          ]}
        >
          <Animated.View
            pointerEvents={isEditing ? 'auto' : 'none'}
            style={[styles.deleteSlot, deleteSlotStyle]}
          >
            <TouchableOpacity
              onPress={handleRemovePress}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                isHiddenSelf
                  ? `Показать ${category.name}`
                  : isSystem
                    ? `Скрыть ${category.name}`
                    : `Удалить ${category.name}`
              }
              style={styles.deleteButton}
            >
              <Ionicons
                name={isHiddenSelf ? 'add-circle' : 'remove-circle'}
                size={22}
                color={isHiddenSelf ? accentColor : colors.danger}
              />
            </TouchableOpacity>
          </Animated.View>

          <TouchableOpacity
            style={styles.sheetItemLeft}
            activeOpacity={0.7}
            onPress={handleRowPress}
            onLongPress={handleRowLongPress}
          >
            <SelectableIconCircle
              size={44}
              circleBackgroundColor={iconCircleBg}
              selected={isSelected}
              hideBadge={isEditing}
              editProgress={editProgress}
              style={styles.iconBadgeHost}
            >
              <CategoryIcon
                name={category.icon || 'other-1'}
                color={category.color || colors.iconPrimary}
                backgroundColor="transparent"
                size={32}
              />
            </SelectableIconCircle>
            <View style={styles.titleRow}>
              <Text
                style={[
                  styles.sheetItemText,
                  {
                    color: isEffectivelyHidden
                      ? secondaryTextColor
                      : colors.textMain,
                  },
                ]}
                numberOfLines={1}
              >
                {category.name}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.rightCluster}>
            {hasChildren && !isSearching ? (
              <Pressable
                onPress={handleCaretPress}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={isExpanded ? 'Свернуть' : 'Развернуть'}
                style={styles.actionBtn}
              >
                <AnimatedCaret expanded={isExpanded} color={colors.textMain} />
              </Pressable>
            ) : null}

            <CategoryEditActions
              editProgress={editProgress}
              isEditing={isEditing}
              canAddChild={canAddChild}
              canDrag={canDrag}
              categoryName={category.name}
              colors={colors}
              handleColor={secondaryTextColor}
              dragGesture={dragGesture}
              onAddSubcategory={handleAddChild}
            />
          </View>
        </View>

        {showDivider ? (
          <View
            pointerEvents="none"
            style={[
              styles.rowDivider,
              { left: 72 + rowMarginLeft, backgroundColor: colors.divider },
            ]}
          />
        ) : null}
      </Animated.View>
    );
  },
);

interface CategoryTabListProps {
  tree: CategoryDto[];
  isActive: boolean;
  isEditing: boolean;
  isSearching: boolean;
  enableLayoutAnim: boolean;
  collapsedIds: ReadonlySet<number>;
  editExpandedIds: ReadonlySet<number>;
  editProgress: SharedValue<number>;
  activeSelectedId: number | null;
  accentColor: string;
  colors: ThemeColors;
  scrollableRef: AnimatedRef<Animated.ScrollView>;
  scrollOffsetYSV: SharedValue<number>;
  scrollViewHeightSV: SharedValue<number>;
  scrollViewTopSV: SharedValue<number>;
  contentHeightSV: SharedValue<number>;
  onSelect: (category: CategoryDto, parentName: string | null) => void;
  onAddSubcategory: (parent: CategoryDto) => void;
  onToggleCollapse: (id: number) => void;
  onLongPress: (category: CategoryDto) => void;
  onRemoveAction: (category: CategoryDto) => void;
  onCommitReorder: (
    siblingIds: readonly number[],
    fromSlot: number,
    toSlot: number,
  ) => void;
  dropCommitVersion: number;
}

const CategoryTabList: React.FC<CategoryTabListProps> = memo(
  ({
    tree,
    isActive,
    isEditing,
    isSearching,
    enableLayoutAnim,
    collapsedIds,
    editExpandedIds,
    editProgress,
    activeSelectedId,
    accentColor,
    colors,
    scrollableRef,
    scrollOffsetYSV,
    scrollViewHeightSV,
    scrollViewTopSV,
    contentHeightSV,
    onSelect,
    onAddSubcategory,
    onToggleCollapse,
    onLongPress,
    onRemoveAction,
    onCommitReorder,
    dropCommitVersion,
  }) => {
    const activeStartIndex = useSharedValue(-1);
    const activeCount = useSharedValue(0);
    const fromSlot = useSharedValue(-1);
    const targetSlot = useSharedValue(-1);
    const groupStartIndex = useSharedValue(-1);
    const groupEndIndex = useSharedValue(-1);
    const siblingCounts = useSharedValue<number[]>([]);
    const dragVisualY = useSharedValue(0);
    const rawTranslationY = useSharedValue(0);
    const dragStartScrollY = useSharedValue(0);
    const pointerYInViewport = useSharedValue(-1);

    const dragState = useMemo<DragSharedState>(
      () => ({
        activeStartIndex,
        activeCount,
        fromSlot,
        targetSlot,
        groupStartIndex,
        groupEndIndex,
        siblingCounts,
        dragVisualY,
        rawTranslationY,
        dragStartScrollY,
        pointerYInViewport,
      }),
      [
        activeCount,
        activeStartIndex,
        dragStartScrollY,
        dragVisualY,
        fromSlot,
        groupEndIndex,
        groupStartIndex,
        pointerYInViewport,
        rawTranslationY,
        siblingCounts,
        targetSlot,
      ],
    );

    // Reset drag transforms synchronously with the reordered React commit (zero drop flicker)
    useLayoutEffect(() => {
      activeStartIndex.value = -1;
      activeCount.value = 0;
      fromSlot.value = -1;
      targetSlot.value = -1;
      groupStartIndex.value = -1;
      groupEndIndex.value = -1;
      dragVisualY.value = 0;
      pointerYInViewport.value = -1;
    }, [
      activeCount,
      activeStartIndex,
      dragVisualY,
      dropCommitVersion,
      fromSlot,
      groupEndIndex,
      groupStartIndex,
      isActive,
      isEditing,
      pointerYInViewport,
      targetSlot,
    ]);

    useFrameCallback(() => {
      if (!isActive) return;
      if (
        activeStartIndex.value < 0 ||
        pointerYInViewport.value < 0 ||
        scrollViewHeightSV.value <= 0
      ) {
        return;
      }

      const pointerY = pointerYInViewport.value;
      const viewportH = scrollViewHeightSV.value;
      const maxScrollY = Math.max(0, contentHeightSV.value - viewportH);
      let delta = 0;

      if (pointerY < AUTO_SCROLL_EDGE_PX) {
        const ratio = Math.min(
          1,
          (AUTO_SCROLL_EDGE_PX - pointerY) / AUTO_SCROLL_EDGE_PX,
        );
        delta = -ratio * AUTO_SCROLL_MAX_SPEED_PX_PER_FRAME;
      } else if (pointerY > viewportH - AUTO_SCROLL_EDGE_PX) {
        const ratio = Math.min(
          1,
          (pointerY - (viewportH - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX,
        );
        delta = ratio * AUTO_SCROLL_MAX_SPEED_PX_PER_FRAME;
      }

      if (delta === 0) return;

      const currentScroll = scrollOffsetYSV.value;
      const nextScroll = Math.max(0, Math.min(maxScrollY, currentScroll + delta));
      if (Math.abs(nextScroll - currentScroll) < 0.5) return;

      scrollTo(scrollableRef, 0, nextScroll, false);
      scrollOffsetYSV.value = nextScroll;

      const scrollDelta = nextScroll - dragStartScrollY.value;
      const result = computeDragTargetSlot(
        rawTranslationY.value + scrollDelta,
        fromSlot.value,
        siblingCounts.value,
        CATEGORY_ROW_HEIGHT,
      );
      dragVisualY.value = result.visualY;
      if (result.targetSlot !== targetSlot.value) {
        targetSlot.value = result.targetSlot;
        scheduleOnRN(triggerSlotHaptic);
      }
    }, isActive);

    const flatRows = useMemo(
      () =>
        flattenVisibleCategoryTree(tree, {
          isEditing,
          isSearching,
          collapsedIds,
          editExpandedIds,
        }),
      [collapsedIds, editExpandedIds, isEditing, isSearching, tree],
    );

    if (flatRows.length === 0) return null;

    const tabModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;

    return (
      <Animated.View
        layout={enableLayoutAnim ? CATEGORY_ROW_LAYOUT : undefined}
        style={[
          styles.cardBlock,
          !isEditing && styles.cardBlockClip,
          {
            backgroundColor: tabModalPalette.block,
            borderColor: tabModalPalette.blockBorder,
          },
          !isActive && styles.hiddenTab,
        ]}
      >
        <LayoutAnimationConfig skipEntering skipExiting>
          {flatRows.map(row => (
            <FlatCategoryRowItem
              key={row.category.id}
              row={row}
              isEditing={isEditing}
              isSearching={isSearching}
              isSelected={activeSelectedId === row.category.id}
              enableLayoutAnim={enableLayoutAnim}
              editProgress={editProgress}
              dragState={dragState}
              scrollOffsetYSV={scrollOffsetYSV}
              scrollViewTopSV={scrollViewTopSV}
              accentColor={accentColor}
              colors={colors}
              onSelect={onSelect}
              onAddSubcategory={onAddSubcategory}
              onToggleCollapse={onToggleCollapse}
              onLongPress={onLongPress}
              onRemoveAction={onRemoveAction}
              onCommitReorder={onCommitReorder}
            />
          ))}
        </LayoutAnimationConfig>
      </Animated.View>
    );
  },
);

export default function TransactionCategoryScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette: ModalPalette = useModalPalette();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { draft, setCategory, setType } = useTransactionDraft();
  const resolveCategoryPicker = usePickerSessionStore(s => s.resolveCategoryPicker);
  const cancelCategoryPicker = usePickerSessionStore(s => s.cancelCategoryPicker);
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();

  const scrollOffsetYSV = useSharedValue(0);
  const scrollViewHeightSV = useSharedValue(0);
  const scrollViewTopSV = useSharedValue(0);
  const contentHeightSV = useSharedValue(0);

  const pickerSessionId =
    typeof params.pickerSessionId === 'string' ? params.pickerSessionId : undefined;
  const paramType =
    params.type === 'income' || params.type === 'expense' ? params.type : undefined;
  const paramSelectedId =
    typeof params.selectedId === 'string' && params.selectedId
      ? Number(params.selectedId)
      : null;

  useEffect(() => {
    if (!pickerSessionId) return;
    return () => {
      cancelCategoryPicker(pickerSessionId);
    };
  }, [cancelCategoryPicker, pickerSessionId]);

  const initialTab: 'income' | 'expense' =
    paramType ?? (draft.type === 'income' ? 'income' : 'expense');

  const [localCategoryType, setLocalCategoryType] = useState<'income' | 'expense'>(
    initialTab,
  );
  const [mountedTabs, setMountedTabs] = useState<{ expense: boolean; income: boolean }>(
    () => ({
      expense: initialTab === 'expense',
      income: initialTab === 'income',
    }),
  );
  const [search, setSearch] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set());
  const [editExpandedIds, setEditExpandedIds] = useState<Set<number>>(() => new Set());
  const [dropCommitVersion, setDropCommitVersion] = useState(0);
  const [suppressLayoutAnim, setSuppressLayoutAnim] = useState(false);
  const reorderChainRef = useRef<Promise<void>>(Promise.resolve());
  const editProgress = useSharedValue(0);

  useEffect(() => {
    if (!suppressLayoutAnim) return undefined;
    const raf = requestAnimationFrame(() => {
      setSuppressLayoutAnim(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [dropCommitVersion, suppressLayoutAnim]);

  useEffect(() => {
    editProgress.value = withTiming(isEditing ? 1 : 0, {
      duration: TRANSITION_DURATION_MS,
      easing: TRANSITION_EASING,
    });
    if (isEditing) {
      setEditExpandedIds(new Set());
    }
  }, [editProgress, isEditing]);

  // Warm hidden-included trees after modal settles so entering Edit Mode & switching tabs is instant
  useEffect(() => {
    if (!getIsOnline()) return undefined;
    const timer = setTimeout(() => {
      const types: readonly EditableCategoryType[] = ['EXPENSE', 'INCOME'];
      types.forEach(type => {
        queryClient.prefetchQuery({
          queryKey: queryKeys.categories.list({
            type,
            includeHidden: true,
            asTree: true,
          }),
          queryFn: ({ signal }) =>
            getCategories(type, signal, { includeHidden: true, asTree: true }),
          staleTime: 5 * 60_000,
        });
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [queryClient]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      scrollOffsetYSV.value = event.contentOffset.y;
    },
  });

  const handleScrollViewLayout = useCallback(
    (event: LayoutChangeEvent) => {
      scrollViewHeightSV.value = event.nativeEvent.layout.height;
      scrollableRef.current?.measureInWindow?.((_x, y) => {
        if (Number.isFinite(y)) {
          scrollViewTopSV.value = y;
        }
      });
    },
    [scrollViewHeightSV, scrollViewTopSV, scrollableRef],
  );

  const handleContentSizeChange = useCallback(
    (_w: number, h: number) => {
      contentHeightSV.value = h;
    },
    [contentHeightSV],
  );

  const isIncome = localCategoryType === 'income';
  const activeApiType: EditableCategoryType = isIncome ? 'INCOME' : 'EXPENSE';
  const includeHidden = isEditing;

  const expenseQuery = useCategoriesListQuery({
    type: 'EXPENSE',
    asTree: true,
    includeHidden,
    enabled: paramType !== 'income' || isEditing,
  });
  const incomeQuery = useCategoriesListQuery({
    type: 'INCOME',
    asTree: true,
    includeHidden,
    enabled: paramType !== 'expense' || isEditing,
  });

  const categoriesQuery = isIncome ? incomeQuery : expenseQuery;

  const expenseRoots = useMemo<CategoryDto[]>(
    () => (Array.isArray(expenseQuery.data) ? expenseQuery.data : []),
    [expenseQuery.data],
  );
  const incomeRoots = useMemo<CategoryDto[]>(
    () => (Array.isArray(incomeQuery.data) ? incomeQuery.data : []),
    [incomeQuery.data],
  );

  useEffect(() => {
    if (expenseRoots.length === 0 && incomeRoots.length === 0 && isEditing) {
      setIsEditing(false);
    }
  }, [expenseRoots.length, incomeRoots.length, isEditing]);

  const accentColor = colors.income || DEFAULT_ACCENT;
  const activeSelectedId = pickerSessionId ? paramSelectedId : draft.category?.id ?? null;
  const isSearching = search.trim().length > 0;

  const visibleExpenseTree = useMemo<CategoryDto[]>(
    () => (isSearching ? filterCategoryTree(expenseRoots, search) : expenseRoots),
    [expenseRoots, isSearching, search],
  );
  const visibleIncomeTree = useMemo<CategoryDto[]>(
    () => (isSearching ? filterCategoryTree(incomeRoots, search) : incomeRoots),
    [incomeRoots, isSearching, search],
  );
  const visibleTree = isIncome ? visibleIncomeTree : visibleExpenseTree;

  const handleToggleCollapse = useCallback(
    (id: number) => {
      if (isEditing) {
        setEditExpandedIds(prev => {
          const next = new Set(prev);
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
          return next;
        });
        return;
      }
      setCollapsedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    },
    [isEditing],
  );

  const handleSwitchType = useCallback(
    (next: 'income' | 'expense') => {
      if (next === localCategoryType) return;
      setMountedTabs(prev =>
        next === 'income'
          ? prev.income
            ? prev
            : { ...prev, income: true }
          : prev.expense
            ? prev
            : { ...prev, expense: true },
      );
      setLocalCategoryType(next);
    },
    [localCategoryType],
  );

  const handleOpenCreate = useCallback(() => {
    router.push({
      pathname: '/transactions/new/category-new',
      params: { type: activeApiType },
    });
  }, [activeApiType, router]);

  const handleAddSubcategory = useCallback(
    (parent: CategoryDto) => {
      const parentType: EditableCategoryType =
        parent.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
      router.push({
        pathname: '/transactions/new/category-new',
        params: {
          type: parentType,
          parentId: String(parent.id),
          parentName: parent.name,
          parentIcon: parent.icon ?? '',
          parentColor: parent.color ?? '',
        },
      });
    },
    [router],
  );

  const handleOpenEdit = useCallback(
    (category: CategoryDto) => {
      const catType: EditableCategoryType =
        category.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
      router.push({
        pathname: '/transactions/new/category-new',
        params: { id: String(category.id), type: catType },
      });
    },
    [router],
  );

  const reorderCategoriesMutation = useReorderCategoriesMutation();
  const updateCategoryMutation = useUpdateCategoryMutation();
  const deleteCategoryMutation = useDeleteCategoryMutation();

  const handleRemoveAction = useCallback(
    (category: CategoryDto) => {
      if (category.isHidden) {
        void updateCategoryMutation
          .mutateAsync({ id: category.id, payload: { isHidden: false } })
          .catch((e: unknown) => {
            const msg =
              e instanceof Error ? e.message : 'Не удалось показать категорию';
            showToast({ message: msg, tone: 'error' });
          });
        return;
      }

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (category.isSystem) {
        Alert.alert(
          'Скрыть категорию?',
          `Стандартную категорию «${category.name}» нельзя удалить, но её можно скрыть из списка.`,
          [
            { text: 'Отмена', style: 'cancel' },
            {
              text: 'Скрыть',
              style: 'destructive',
              onPress: () => {
                void updateCategoryMutation
                  .mutateAsync({ id: category.id, payload: { isHidden: true } })
                  .then(() => {
                    if (draft.category?.id === category.id) {
                      setCategory(undefined);
                    }
                  })
                  .catch((e: unknown) => {
                    const msg =
                      e instanceof Error ? e.message : 'Не удалось скрыть категорию';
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
        'Удалить категорию?',
        'Все операции этой категории перейдут в «Без категории», а подкатегории поднимутся на уровень выше.',
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: () => {
              void deleteCategoryMutation
                .mutateAsync(category.id)
                .then(() => {
                  if (draft.category?.id === category.id) {
                    setCategory(undefined);
                  }
                })
                .catch((e: unknown) => {
                  const msg =
                    e instanceof Error ? e.message : 'Не удалось удалить категорию';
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
      deleteCategoryMutation,
      draft.category?.id,
      setCategory,
      showToast,
      updateCategoryMutation,
    ],
  );

  const persistReorder = useCallback(
    (siblingIds: readonly number[], fromSlot: number, toSlot: number) => {
      const items = buildReorderedSiblingItems(siblingIds, fromSlot, toSlot);
      if (items.length === 0) {
        setDropCommitVersion(v => v + 1);
        return;
      }

      setSuppressLayoutAnim(true);
      reorderChainRef.current = reorderChainRef.current
        .then(async () => {
          await reorderCategoriesMutation.mutateAsync(items);
        })
        .catch((e: unknown) => {
          const msg =
            e instanceof Error ? e.message : 'Не удалось сохранить порядок категорий';
          showToast({ message: msg, tone: 'error' });
        })
        .finally(() => {
          setDropCommitVersion(v => v + 1);
        });
    },
    [reorderCategoriesMutation, showToast],
  );

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onAdd: isEditing ? undefined : handleOpenCreate,
        onEdit:
          expenseRoots.length > 0 || incomeRoots.length > 0
            ? () => setIsEditing(prev => !prev)
            : undefined,
        isEditing,
        saveAccentColor,
      }),
    [
      colors.textMain,
      expenseRoots.length,
      handleOpenCreate,
      incomeRoots.length,
      isEditing,
      router,
      saveAccentColor,
    ],
  );

  useEffect(() => {
    navigation.setOptions({
      headerTintColor: modalPalette.textPrimary,
      headerTitleStyle: {
        ...MODAL_TYPOGRAPHY.headerTitle,
        color: modalPalette.textPrimary,
      },
      headerSearchBarOptions: {
        placeholder: 'Поиск',
        placement: 'stacked',
        hideWhenScrolling: false,
        textColor: modalPalette.textPrimary,
        headerIconColor: modalPalette.textSecondary,
        hintTextColor: modalPalette.textSecondary,
        onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
          setSearch((nativeEvent.text ?? '').toString()),
        onCancelButtonPress: () => setSearch(''),
      },
    });
  }, [navigation, modalPalette.textPrimary, modalPalette.textSecondary]);

  const handleSelect = useCallback(
    (category: CategoryDto, parentName: string | null) => {
      if (isEditing || category.isHidden) {
        handleOpenEdit(category);
        return;
      }
      const payload = {
        id: category.id,
        name: category.name,
        icon: category.icon,
        color: category.color,
        parentName,
      };
      if (pickerSessionId) {
        resolveCategoryPicker(pickerSessionId, payload);
        router.back();
        return;
      }
      const nextDraftType = category.type === 'INCOME' ? 'income' : 'expense';
      if (draft.type !== nextDraftType) {
        setType(nextDraftType);
      }
      setCategory(payload);
      router.back();
    },
    [
      draft.type,
      handleOpenEdit,
      isEditing,
      pickerSessionId,
      resolveCategoryPicker,
      router,
      setCategory,
      setType,
    ],
  );

  const canToggleType = !paramType || isEditing;
  const enableLayoutAnim = !isSearching && !suppressLayoutAnim;
  const modalBg = modalPalette.background;

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Категория',
          ...headerButtons,
        }}
      />

      {categoriesQuery.isLoading && visibleTree.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.listContent}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <PickerListSkeleton
            rows={7}
            showSubtitle={false}
            showSegment={canToggleType}
          />
        </ScrollView>
      ) : categoriesQuery.isError && visibleTree.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
            Не удалось загрузить категории
          </Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primarySoft }]}
            onPress={() => {
              categoriesQuery.refetch();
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
          scrollEventThrottle={16}
          onScroll={scrollHandler}
          onLayout={handleScrollViewLayout}
          onContentSizeChange={handleContentSizeChange}
          contentContainerStyle={styles.listContent}
        >
          {canToggleType ? (
            <View style={styles.controlsHeader}>
              <NativeSegmentedControl
                values={CATEGORY_SEGMENT_LABELS}
                selectedIndex={localCategoryType === 'income' ? 1 : 0}
                appearance={colors.isDark ? 'dark' : 'light'}
                onChange={event =>
                  handleSwitchType(
                    event.nativeEvent.selectedSegmentIndex === 1 ? 'income' : 'expense',
                  )
                }
                style={styles.segmentedControl}
              />
            </View>
          ) : null}

          {visibleTree.length === 0 ? (
            isSearching ? (
              <SearchEmptyStateCard query={search} variant="modal" />
            ) : (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                  Категории не найдены
                </Text>
              </View>
            )
          ) : null}

          {mountedTabs.expense ? (
            <CategoryTabList
              tree={visibleExpenseTree}
              isActive={!isIncome}
              isEditing={isEditing}
              isSearching={isSearching}
              enableLayoutAnim={enableLayoutAnim}
              collapsedIds={collapsedIds}
              editExpandedIds={editExpandedIds}
              editProgress={editProgress}
              activeSelectedId={activeSelectedId}
              accentColor={accentColor}
              colors={colors}
              scrollableRef={scrollableRef}
              scrollOffsetYSV={scrollOffsetYSV}
              scrollViewHeightSV={scrollViewHeightSV}
              scrollViewTopSV={scrollViewTopSV}
              contentHeightSV={contentHeightSV}
              onSelect={handleSelect}
              onAddSubcategory={handleAddSubcategory}
              onToggleCollapse={handleToggleCollapse}
              onLongPress={handleRemoveAction}
              onRemoveAction={handleRemoveAction}
              onCommitReorder={persistReorder}
              dropCommitVersion={dropCommitVersion}
            />
          ) : null}

          {mountedTabs.income ? (
            <CategoryTabList
              tree={visibleIncomeTree}
              isActive={isIncome}
              isEditing={isEditing}
              isSearching={isSearching}
              enableLayoutAnim={enableLayoutAnim}
              collapsedIds={collapsedIds}
              editExpandedIds={editExpandedIds}
              editProgress={editProgress}
              activeSelectedId={activeSelectedId}
              accentColor={accentColor}
              colors={colors}
              scrollableRef={scrollableRef}
              scrollOffsetYSV={scrollOffsetYSV}
              scrollViewHeightSV={scrollViewHeightSV}
              scrollViewTopSV={scrollViewTopSV}
              contentHeightSV={contentHeightSV}
              onSelect={handleSelect}
              onAddSubcategory={handleAddSubcategory}
              onToggleCollapse={handleToggleCollapse}
              onLongPress={handleRemoveAction}
              onRemoveAction={handleRemoveAction}
              onCommitReorder={persistReorder}
              dropCommitVersion={dropCommitVersion}
            />
          ) : null}
        </Animated.ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
  cardBlockClip: {
    overflow: 'hidden',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  controlsHeader: {
    paddingTop: 0,
    paddingBottom: 12,
  },
  segmentedControl: {
    width: '100%',
    height: 36,
  },
  hiddenTab: {
    display: 'none',
  },
  categoryRowOuter: {
    position: 'relative',
    height: CATEGORY_ROW_HEIGHT,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
  },
  categoryRowInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  rowDivider: {
    position: 'absolute',
    right: 12,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  hiddenRow: {
    opacity: 0.58,
  },
  sheetItemLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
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
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 34,
    height: 40,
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
