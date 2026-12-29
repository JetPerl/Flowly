import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import Sortable, {
  type ActiveItemDroppedCallback,
  type DragStartCallback,
  type SortableGridDragEndCallback,
  type SortableGridRenderItem,
} from 'react-native-sortables';
import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import CategoryIcon from '@/components/CategoryIcon';
import { MAX_CATEGORY_DEPTH } from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { getCategories } from '@/entities/category/api';
import { useCategoriesListQuery, useReorderCategoriesMutation } from '@/entities/category/queries';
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
  useToast,
} from '@/shared/ui';
import type { CategoryDto, EditableCategoryType } from '@/types/category';

const DEFAULT_ACCENT = '#2BAF8C';
const CATEGORY_SEGMENT_LABELS = ['Расход', 'Доход'];
const TRANSITION_DURATION_MS = 220;
const SORTABLE_CURTAIN_HOLD_MS = 320;
const TRANSITION_EASING = Easing.out(Easing.cubic);
const EDIT_ACTIONS_WITH_HANDLE_WIDTH = 70;
const EDIT_ACTIONS_ADD_ONLY_WIDTH = 34;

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

/**
 * Produces a compact primitive key of collapsed IDs inside a branch
 * so toggling one parent never breaks React.memo on sibling branches.
 */
function buildBranchCollapsedKey(
  node: CategoryDto,
  collapsedIds: ReadonlySet<number>,
): string {
  if (collapsedIds.size === 0) return '';
  let key = '';
  const visit = (item: CategoryDto) => {
    if (collapsedIds.has(item.id)) {
      key += `,${item.id},`;
    }
    if (Array.isArray(item.children)) {
      for (const child of item.children) {
        visit(child);
      }
    }
  };
  visit(node);
  return key;
}

function buildEditBranchCollapsedKey(
  node: CategoryDto,
  expandedIds: ReadonlySet<number>,
): string {
  let key = '';
  const visit = (item: CategoryDto) => {
    if (!expandedIds.has(item.id)) {
      key += `,${item.id},`;
    }
    if (Array.isArray(item.children)) {
      for (const child of item.children) {
        visit(child);
      }
    }
  };
  visit(node);
  return key;
}

function isIdInCollapsedKey(collapsedKey: string, id: number): boolean {
  return collapsedKey.length > 0 && collapsedKey.includes(`,${id},`);
}

const AnimatedCaret: React.FC<{
  expanded: boolean;
  instant?: boolean;
  color: string;
}> = memo(({ expanded, instant = false, color }) => {
  const rotation = useSharedValue(expanded ? 0 : -90);

  useEffect(() => {
    const target = expanded ? 0 : -90;
    rotation.value = instant
      ? target
      : withTiming(target, {
          duration: TRANSITION_DURATION_MS,
          easing: TRANSITION_EASING,
        });
  }, [expanded, instant, rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Ionicons name="caret-down" size={16} color={color} />
    </Animated.View>
  );
});

const SelectedIconBadge: React.FC<{
  editProgress: SharedValue<number>;
  backgroundColor: string;
  ringColor: string;
  iconColor: string;
}> = memo(({ editProgress, backgroundColor, ringColor, iconColor }) => {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - editProgress.value,
    transform: [{ scale: interpolate(editProgress.value, [0, 1], [1, 0.6]) }],
  }));

  return (
    <Animated.View
      style={[
        styles.selectedBadgeRing,
        { backgroundColor: ringColor },
        animatedStyle,
      ]}
      pointerEvents="none"
    >
      <View style={[styles.selectedBadgeInner, { backgroundColor }]}>
        <FontAwesome6 name="check" size={8.5} color={iconColor} />
      </View>
    </Animated.View>
  );
});

/**
 * Pure height-clip accordion:
 * - Zero opacity fade-out (subcategories remain visible until clipped shut).
 * - Zero setState inside onLayout (eliminates mount/switch re-render storms).
 * - Supports `instant` collapse when drag starts so Sortable.Grid settles in 1 layout pass.
 */
const CollapsibleChildren: React.FC<{
  expanded: boolean;
  instant?: boolean;
  children: React.ReactNode;
}> = memo(({ expanded, instant = false, children }) => {
  const progress = useSharedValue(expanded ? 1 : 0);
  const contentHeight = useSharedValue(0);
  const hasMeasured = useSharedValue(false);
  const hasEverCollapsedRef = useRef(!expanded);

  if (!expanded) {
    hasEverCollapsedRef.current = true;
  }

  useEffect(() => {
    const target = expanded ? 1 : 0;
    progress.value = instant
      ? target
      : withTiming(target, {
          duration: TRANSITION_DURATION_MS,
          easing: TRANSITION_EASING,
        });
  }, [expanded, instant, progress]);

  const handleContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight > 0) {
        contentHeight.value = nextHeight;
        hasMeasured.value = true;
      }
    },
    [contentHeight, hasMeasured],
  );

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (!hasMeasured.value) {
      return expanded ? styles.visibleClip : styles.collapsedClip;
    }
    return {
      height: progress.value * contentHeight.value,
      overflow: 'hidden' as const,
    };
  });

  return (
    <Animated.View
      style={containerAnimatedStyle}
      pointerEvents={expanded ? 'auto' : 'none'}
    >
      <View
        collapsable={false}
        onLayout={handleContentLayout}
        style={hasEverCollapsedRef.current ? styles.collapsibleInnerPinned : undefined}
      >
        {children}
      </View>
    </Animated.View>
  );
});

/**
 * Single-commit collapsible container for items inside Sortable.Grid:
 * - Commits the new height in 1 layout pass (no 20-frame JS onLayout spam).
 * - While collapsing (and not dragging), keeps children visible underneath the
 *   ascending-zIndex opaque sibling rows (`stackingOrder="asc"`) while Sortable.Grid
 *   slides them smoothly upward on the UI thread, then clips once covered.
 */
const SortableCollapsibleChildren: React.FC<{
  expanded: boolean;
  instantHide?: boolean;
  disableCurtain?: boolean;
  children: React.ReactNode;
}> = memo(({ expanded, instantHide = false, disableCurtain = false, children }) => {
  const [keepCurtainVisible, setKeepCurtainVisible] = useState(false);

  useEffect(() => {
    if (expanded || instantHide || disableCurtain) {
      setKeepCurtainVisible(false);
      return undefined;
    }
    setKeepCurtainVisible(true);
    const timer = setTimeout(() => {
      setKeepCurtainVisible(false);
    }, SORTABLE_CURTAIN_HOLD_MS);
    return () => clearTimeout(timer);
  }, [disableCurtain, expanded, instantHide]);

  if (expanded) {
    return <View>{children}</View>;
  }

  return (
    <View
      style={keepCurtainVisible ? styles.sortableCurtainClip : styles.collapsedClip}
      pointerEvents="none"
    >
      <View style={styles.collapsibleInnerPinned}>{children}</View>
    </View>
  );
});

const RootEditActions: React.FC<{
  editProgress: SharedValue<number>;
  isEditing: boolean;
  showHandle: boolean;
  inSortableGrid: boolean;
  categoryName: string;
  colors: ThemeColors;
  onAddSubcategory: () => void;
}> = memo(
  ({
    editProgress,
    isEditing,
    showHandle,
    inSortableGrid,
    categoryName,
    colors,
    onAddSubcategory,
  }) => {
    const targetWidth = showHandle
      ? EDIT_ACTIONS_WITH_HANDLE_WIDTH
      : EDIT_ACTIONS_ADD_ONLY_WIDTH;

    const animatedStyle = useAnimatedStyle(() => ({
      width: editProgress.value * targetWidth,
      opacity: editProgress.value,
      transform: [{ translateX: interpolate(editProgress.value, [0, 1], [10, 0]) }],
      overflow: 'hidden' as const,
    }));

    const handleIcon = (
      <View
        style={styles.dragHandle}
        accessibilityRole="adjustable"
        accessibilityLabel={`Переместить ${categoryName}`}
      >
        <Ionicons
          name="reorder-three-outline"
          size={24}
          color={colors.textMuted}
        />
      </View>
    );

    return (
      <Animated.View
        style={[styles.editActionsRow, animatedStyle]}
        pointerEvents={isEditing ? 'auto' : 'none'}
      >
        <Pressable
          onPress={onAddSubcategory}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Добавить подкатегорию в ${categoryName}`}
          style={styles.actionBtn}
        >
          <Ionicons name="add" size={24} color={colors.textMain} />
        </Pressable>

        {showHandle ? (
          inSortableGrid ? (
            <Sortable.Handle mode={isEditing ? 'draggable' : 'non-draggable'}>
              {handleIcon}
            </Sortable.Handle>
          ) : (
            handleIcon
          )
        ) : null}
      </Animated.View>
    );
  },
);

interface CategoryTreeBranchProps {
  category: CategoryDto;
  depth: number;
  parentName: string | null;
  isAncestorHidden?: boolean;
  isLastRoot?: boolean;
  isLastInList?: boolean;
  branchCollapsedKey: string;
  isSearching: boolean;
  isEditing: boolean;
  inSortableGrid: boolean;
  editProgress: SharedValue<number>;
  isDragging: boolean;
  activeSelectedId: number | null;
  accentColor: string;
  colors: ThemeColors;
  onSelect: (category: CategoryDto, parentName: string | null) => void;
  onAddSubcategory: (parent: CategoryDto) => void;
  onToggleCollapse: (id: number) => void;
}

const CategoryTreeBranch: React.FC<CategoryTreeBranchProps> = memo(
  ({
    category,
    depth,
    parentName,
    isAncestorHidden = false,
    isLastRoot = false,
    isLastInList = false,
    branchCollapsedKey,
    isSearching,
    isEditing,
    inSortableGrid,
    editProgress,
    isDragging,
    activeSelectedId,
    accentColor,
    colors,
    onSelect,
    onAddSubcategory,
    onToggleCollapse,
  }) => {
    const handleAddChild = useCallback(
      () => onAddSubcategory(category),
      [category, onAddSubcategory],
    );

    const handleRowPress = useCallback(
      () => onSelect(category, parentName),
      [category, onSelect, parentName],
    );

    const handleCaretPress = useCallback(
      () => onToggleCollapse(category.id),
      [category.id, onToggleCollapse],
    );

    if (depth >= MAX_CATEGORY_DEPTH) return null;

    const isRoot = depth === 0;
    const children = Array.isArray(category.children) ? category.children : [];
    const hasChildren = children.length > 0 && depth + 1 < MAX_CATEGORY_DEPTH;
    const isExpanded =
      isSearching || !isIdInCollapsedKey(branchCollapsedKey, category.id);
    const isSelected = activeSelectedId === category.id;
    const showSelectedHighlight = isSelected && !isEditing;
    const showDivider =
      !showSelectedHighlight && !(isLastInList && (!hasChildren || !isExpanded));
    const isHiddenSelf = Boolean(category.isHidden);
    const isEffectivelyHidden = isHiddenSelf || isAncestorHidden;
    const showHiddenIcon = isHiddenSelf && !isAncestorHidden;
    const branchModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
    const cardBg = branchModalPalette.block;
    const selectedRowBg = branchModalPalette.selectedRow;
    const secondaryTextColor = branchModalPalette.textSecondary;
    const badgeRingColor = showSelectedHighlight
      ? colors.isDark
        ? branchModalPalette.blockElevated
        : selectedRowBg
      : cardBg;
    const iconCircleBg = getCategoryCircleBg(
      category.color,
      colors.isDark,
      colors.iconSurface,
    );
    const rowMarginLeft = isRoot ? 0 : 28 + (depth - 1) * 24;

    return (
      <View style={[styles.branchWrap, { backgroundColor: cardBg }]}>
        <View
          style={[
            styles.categoryRow,
            rowMarginLeft > 0 && { marginLeft: rowMarginLeft },
            showSelectedHighlight && { backgroundColor: selectedRowBg },
            isEffectivelyHidden && styles.hiddenRow,
          ]}
        >
          <TouchableOpacity
            style={styles.sheetItemLeft}
            activeOpacity={0.7}
            onPress={handleRowPress}
          >
            <View style={styles.iconBadgeHost}>
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: iconCircleBg },
                ]}
              >
                <CategoryIcon
                  name={category.icon || 'other-1'}
                  color={category.color || colors.iconPrimary}
                  backgroundColor="transparent"
                  size={28}
                />
              </View>
              {isSelected ? (
                <SelectedIconBadge
                  editProgress={editProgress}
                  backgroundColor={colors.textMain}
                  ringColor={badgeRingColor}
                  iconColor={cardBg}
                />
              ) : null}
            </View>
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
              {showHiddenIcon ? (
                <Ionicons
                  name="eye-off-outline"
                  size={16}
                  color={secondaryTextColor}
                  style={styles.hiddenEyeIcon}
                />
              ) : null}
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
                <AnimatedCaret
                  expanded={isExpanded}
                  instant={isDragging}
                  color={colors.textMain}
                />
              </Pressable>
            ) : null}

            {isRoot ? (
              <RootEditActions
                editProgress={editProgress}
                isEditing={isEditing}
                showHandle={!isSearching}
                inSortableGrid={inSortableGrid}
                categoryName={category.name}
                colors={colors}
                onAddSubcategory={handleAddChild}
              />
            ) : null}
          </View>
          {showDivider ? (
            <View
              pointerEvents="none"
              style={[styles.rowDivider, { backgroundColor: colors.divider }]}
            />
          ) : null}
        </View>

        {hasChildren ? (
          inSortableGrid ? (
            <SortableCollapsibleChildren
              expanded={isExpanded}
              instantHide={isDragging}
              disableCurtain={isLastRoot}
            >
              {children.map((child, idx) => (
                <CategoryTreeBranch
                  key={child.id}
                  category={child}
                  depth={depth + 1}
                  parentName={category.name}
                  isAncestorHidden={isEffectivelyHidden}
                  isLastInList={isLastInList && idx === children.length - 1}
                  branchCollapsedKey={branchCollapsedKey}
                  isSearching={isSearching}
                  isEditing={isEditing}
                  inSortableGrid={false}
                  editProgress={editProgress}
                  isDragging={isDragging}
                  activeSelectedId={activeSelectedId}
                  accentColor={accentColor}
                  colors={colors}
                  onSelect={onSelect}
                  onAddSubcategory={onAddSubcategory}
                  onToggleCollapse={onToggleCollapse}
                />
              ))}
            </SortableCollapsibleChildren>
          ) : (
            <CollapsibleChildren expanded={isExpanded} instant={isDragging}>
              {children.map((child, idx) => (
                <CategoryTreeBranch
                  key={child.id}
                  category={child}
                  depth={depth + 1}
                  parentName={category.name}
                  isAncestorHidden={isEffectivelyHidden}
                  isLastInList={isLastInList && idx === children.length - 1}
                  branchCollapsedKey={branchCollapsedKey}
                  isSearching={isSearching}
                  isEditing={isEditing}
                  inSortableGrid={false}
                  editProgress={editProgress}
                  isDragging={isDragging}
                  activeSelectedId={activeSelectedId}
                  accentColor={accentColor}
                  colors={colors}
                  onSelect={onSelect}
                  onAddSubcategory={onAddSubcategory}
                  onToggleCollapse={onToggleCollapse}
                />
              ))}
            </CollapsibleChildren>
          )
        ) : null}
      </View>
    );
  },
);

interface CategoryTabListProps {
  tree: CategoryDto[];
  isActive: boolean;
  isEditing: boolean;
  isSearching: boolean;
  isDragging: boolean;
  collapsedIds: ReadonlySet<number>;
  editExpandedIds: ReadonlySet<number>;
  editProgress: SharedValue<number>;
  activeSelectedId: number | null;
  accentColor: string;
  colors: ThemeColors;
  scrollableRef: AnimatedRef<Animated.ScrollView>;
  onSelect: (category: CategoryDto, parentName: string | null) => void;
  onAddSubcategory: (parent: CategoryDto) => void;
  onToggleCollapse: (id: number) => void;
  onDragStart: DragStartCallback;
  onDragEnd: SortableGridDragEndCallback<CategoryDto>;
  onActiveItemDropped: ActiveItemDroppedCallback;
}

/**
 * Isolated per-tab list:
 * - Uses pure native flex flow when not editing (120fps Yoga expand/collapse,
 *   instant modal open, zero Sortable.Grid layout bridge overhead).
 * - Uses Sortable.Grid while editing (kept mounted across Expense <-> Income
 *   tab switches via `sortEnabled={isActive}` so switching tabs in Edit Mode
 *   never unmounts or remounts Sortable.Grid).
 * - Cross-fades smoothly when becoming active.
 */
const CategoryTabList: React.FC<CategoryTabListProps> = memo(
  ({
    tree,
    isActive,
    isEditing,
    isSearching,
    isDragging,
    collapsedIds,
    editExpandedIds,
    editProgress,
    activeSelectedId,
    accentColor,
    colors,
    scrollableRef,
    onSelect,
    onAddSubcategory,
    onToggleCollapse,
    onDragStart,
    onDragEnd,
    onActiveItemDropped,
  }) => {
    const useSortable = isEditing && !isSearching && isActive;
    const [tabLayoutReady, setTabLayoutReady] = useState(isActive);

    useEffect(() => {
      if (!isActive) {
        setTabLayoutReady(false);
        return undefined;
      }
      const raf = requestAnimationFrame(() => {
        setTabLayoutReady(true);
      });
      return () => cancelAnimationFrame(raf);
    }, [isActive]);

    const collapsedKeyByRoot = useMemo(() => {
      const map: Record<number, string> = {};
      for (const root of tree) {
        map[root.id] = isEditing
          ? buildEditBranchCollapsedKey(root, editExpandedIds)
          : buildBranchCollapsedKey(root, collapsedIds);
      }
      return map;
    }, [collapsedIds, editExpandedIds, isEditing, tree]);

    const keyExtractor = useCallback((item: CategoryDto) => String(item.id), []);

    const renderRootBranch = useCallback<SortableGridRenderItem<CategoryDto>>(
      ({ item, index }) => (
        <CategoryTreeBranch
          category={item}
          depth={0}
          parentName={null}
          isLastRoot={index === tree.length - 1}
          isLastInList={index === tree.length - 1}
          branchCollapsedKey={collapsedKeyByRoot[item.id] ?? ''}
          isSearching={isSearching}
          isEditing={isEditing}
          inSortableGrid={useSortable}
          editProgress={editProgress}
          isDragging={isDragging}
          activeSelectedId={activeSelectedId}
          accentColor={accentColor}
          colors={colors}
          onSelect={onSelect}
          onAddSubcategory={onAddSubcategory}
          onToggleCollapse={onToggleCollapse}
        />
      ),
      [
        accentColor,
        activeSelectedId,
        collapsedKeyByRoot,
        colors,
        editProgress,
        isDragging,
        isEditing,
        isSearching,
        onAddSubcategory,
        onSelect,
        onToggleCollapse,
        tree.length,
        useSortable,
      ],
    );

    if (tree.length === 0) return null;

    const tabModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;

    return (
      <View
        style={[
          styles.cardBlock,
          {
            backgroundColor: tabModalPalette.block,
            borderColor: tabModalPalette.blockBorder,
          },
          !isActive && styles.hiddenTab,
        ]}
      >
        {useSortable ? (
          <Sortable.Grid
            columns={1}
            data={tree}
            keyExtractor={keyExtractor}
            renderItem={renderRootBranch}
            customHandle
            sortEnabled={isActive}
            stackingOrder="asc"
            itemEntering={null}
            itemExiting={null}
            itemsLayoutTransitionMode={tabLayoutReady ? 'all' : 'reorder'}
            dimensionsAnimationType={tabLayoutReady ? 'worklet' : 'none'}
            overflow="visible"
            hapticsEnabled
            overDrag="vertical"
            dragActivationDelay={0}
            dropAnimationDuration={220}
            activeItemScale={1.01}
            activeItemOpacity={1}
            activeItemShadowOpacity={0.14}
            scrollableRef={scrollableRef}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onActiveItemDropped={onActiveItemDropped}
          />
        ) : (
          tree.map((root, index) => (
            <CategoryTreeBranch
              key={root.id}
              category={root}
              depth={0}
              parentName={null}
              isLastInList={index === tree.length - 1}
              branchCollapsedKey={collapsedKeyByRoot[root.id] ?? ''}
              isSearching={isSearching}
              isEditing={isEditing}
              inSortableGrid={false}
              editProgress={editProgress}
              isDragging={false}
              activeSelectedId={activeSelectedId}
              accentColor={accentColor}
              colors={colors}
              onSelect={onSelect}
              onAddSubcategory={onAddSubcategory}
              onToggleCollapse={onToggleCollapse}
            />
          ))
        )}
      </View>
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
  const [isDragging, setIsDragging] = useState(false);
  const reorderChainRef = useRef<Promise<void>>(Promise.resolve());
  const editProgress = useSharedValue(0);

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

  const isIncome = localCategoryType === 'income';
  const activeApiType: EditableCategoryType = isIncome ? 'INCOME' : 'EXPENSE';
  const includeHidden = isEditing;

  // Keep both trees warm in parallel so Expense <-> Income switches synchronously from cache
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

  const handleDragStart = useCallback<DragStartCallback>(() => {
    setIsDragging(true);
  }, []);

  const handleActiveItemDropped = useCallback<ActiveItemDroppedCallback>(() => {
    setIsDragging(false);
  }, []);

  const reorderCategoriesMutation = useReorderCategoriesMutation();

  const persistReorder = useCallback(
    (data: CategoryDto[], fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || data.length === 0) return;

      const items = data.map((cat, index) => ({
        id: cat.id,
        sortOrder: index + 1,
      }));

      // Serialize rapid back-to-back drags so the latest order always wins cleanly
      reorderChainRef.current = reorderChainRef.current
        .then(async () => {
          await reorderCategoriesMutation.mutateAsync(items);
        })
        .catch((e: unknown) => {
          const msg =
            e instanceof Error ? e.message : 'Не удалось сохранить порядок категорий';
          showToast({ message: msg, tone: 'error' });
        });
    },
    [reorderCategoriesMutation, showToast],
  );

  const handleReorderExpense = useCallback<SortableGridDragEndCallback<CategoryDto>>(
    ({ data, fromIndex, toIndex }) => {
      persistReorder(data, fromIndex, toIndex);
    },
    [persistReorder],
  );

  const handleReorderIncome = useCallback<SortableGridDragEndCallback<CategoryDto>>(
    ({ data, fromIndex, toIndex }) => {
      persistReorder(data, fromIndex, toIndex);
    },
    [persistReorder],
  );

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onAdd: handleOpenCreate,
        onEdit: () => setIsEditing(prev => !prev),
        isEditing,
        saveAccentColor,
      }),
    [colors.textMain, handleOpenCreate, isEditing, router, saveAccentColor],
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
              isDragging={isDragging}
              collapsedIds={collapsedIds}
              editExpandedIds={editExpandedIds}
              editProgress={editProgress}
              activeSelectedId={activeSelectedId}
              accentColor={accentColor}
              colors={colors}
              scrollableRef={scrollableRef}
              onSelect={handleSelect}
              onAddSubcategory={handleAddSubcategory}
              onToggleCollapse={handleToggleCollapse}
              onDragStart={handleDragStart}
              onDragEnd={handleReorderExpense}
              onActiveItemDropped={handleActiveItemDropped}
            />
          ) : null}

          {mountedTabs.income ? (
            <CategoryTabList
              tree={visibleIncomeTree}
              isActive={isIncome}
              isEditing={isEditing}
              isSearching={isSearching}
              isDragging={isDragging}
              collapsedIds={collapsedIds}
              editExpandedIds={editExpandedIds}
              editProgress={editProgress}
              activeSelectedId={activeSelectedId}
              accentColor={accentColor}
              colors={colors}
              scrollableRef={scrollableRef}
              onSelect={handleSelect}
              onAddSubcategory={handleAddSubcategory}
              onToggleCollapse={handleToggleCollapse}
              onDragStart={handleDragStart}
              onDragEnd={handleReorderIncome}
              onActiveItemDropped={handleActiveItemDropped}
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
  visibleClip: {
    opacity: 1,
  },
  sortableCurtainClip: {
    height: 0,
    overflow: 'visible',
  },
  collapsedClip: {
    height: 0,
    overflow: 'hidden',
  },
  branchWrap: {
    width: '100%',
  },
  hiddenTab: {
    display: 'none',
  },
  collapsibleInnerPinned: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 18,
  },
  rowDivider: {
    position: 'absolute',
    left: 64,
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
    gap: 12,
    minWidth: 0,
    marginRight: 8,
  },
  iconBadgeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeRing: {
    position: 'absolute',
    right: -2,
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
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionBtn: {
    width: 32,
    height: 32,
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
