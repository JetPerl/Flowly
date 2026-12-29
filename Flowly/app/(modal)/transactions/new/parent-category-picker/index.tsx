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
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  findCategoryInTree,
  getCategorySubtreeHeight,
  MAX_CATEGORY_DEPTH,
} from '@/components/crud/entityConstants';
import { useCategoriesListQuery } from '@/entities/category/queries';
import { usePickerSessionStore } from '@/features/pickers';
import {
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
  type ThemeColors,
} from '@/shared/theme';
import {
  PickerListSkeleton,
  SearchEmptyStateCard,
  createModalHeaderButtons,
} from '@/shared/ui';
import type { CategoryDto, EditableCategoryType } from '@/types/category';

const DEFAULT_ACCENT = '#2BAF8C';
const TRANSITION_DURATION_MS = 220;
const TRANSITION_EASING = Easing.out(Easing.cubic);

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

function pruneParentCandidates(
  nodes: CategoryDto[],
  excludeSubtreeId: number | null,
  maxAllowedDepth: number,
  depth = 0,
): CategoryDto[] {
  if (depth >= maxAllowedDepth) return [];
  const result: CategoryDto[] = [];
  for (const node of nodes) {
    if (excludeSubtreeId !== null && node.id === excludeSubtreeId) {
      continue;
    }
    const nextChildren = Array.isArray(node.children)
      ? pruneParentCandidates(node.children, excludeSubtreeId, maxAllowedDepth, depth + 1)
      : [];
    result.push({
      ...node,
      children: nextChildren,
    });
  }
  return result;
}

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

function isIdInCollapsedKey(collapsedKey: string, id: number): boolean {
  return collapsedKey.length > 0 && collapsedKey.includes(`,${id},`);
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

const CollapsibleChildren: React.FC<{
  expanded: boolean;
  children: React.ReactNode;
}> = memo(({ expanded, children }) => {
  const progress = useSharedValue(expanded ? 1 : 0);
  const contentHeight = useSharedValue(0);
  const hasMeasured = useSharedValue(false);
  const hasEverCollapsedRef = useRef(!expanded);

  if (!expanded) {
    hasEverCollapsedRef.current = true;
  }

  useEffect(() => {
    progress.value = withTiming(expanded ? 1 : 0, {
      duration: TRANSITION_DURATION_MS,
      easing: TRANSITION_EASING,
    });
  }, [expanded, progress]);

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

interface ParentCategoryBranchProps {
  category: CategoryDto;
  depth: number;
  isLastInList?: boolean;
  branchCollapsedKey: string;
  isSearching: boolean;
  selectedParentId: number | null;
  colors: ThemeColors;
  onSelect: (category: CategoryDto) => void;
  onToggleCollapse: (id: number) => void;
}

const ParentCategoryBranch: React.FC<ParentCategoryBranchProps> = memo(
  ({
    category,
    depth,
    isLastInList = false,
    branchCollapsedKey,
    isSearching,
    selectedParentId,
    colors,
    onSelect,
    onToggleCollapse,
  }) => {
    const handleRowPress = useCallback(
      () => onSelect(category),
      [category, onSelect],
    );

    const handleCaretPress = useCallback(
      () => onToggleCollapse(category.id),
      [category.id, onToggleCollapse],
    );

    const branchModalPalette = colors.isDark ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
    const cardBg = branchModalPalette.block;
    const selectedRowBg = branchModalPalette.selectedRow;
    const children = Array.isArray(category.children) ? category.children : [];
    const hasChildren = children.length > 0;
    const isExpanded =
      isSearching || !isIdInCollapsedKey(branchCollapsedKey, category.id);
    const isSelected = selectedParentId === category.id;
    const showDivider =
      !isSelected && !(isLastInList && (!hasChildren || !isExpanded));
    const badgeRingColor = isSelected
      ? colors.isDark
        ? branchModalPalette.blockElevated
        : selectedRowBg
      : cardBg;
    const iconCircleBg = getCategoryCircleBg(
      category.color,
      colors.isDark,
      colors.iconSurface,
    );
    const rowMarginLeft = depth === 0 ? 0 : 28 + (depth - 1) * 24;

    return (
      <View style={[styles.branchWrap, { backgroundColor: cardBg }]}>
        <View
          style={[
            styles.categoryRow,
            rowMarginLeft > 0 && { marginLeft: rowMarginLeft },
            isSelected && { backgroundColor: selectedRowBg },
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
                <View style={[styles.selectedBadgeRing, { backgroundColor: badgeRingColor }]}>
                  <View style={[styles.selectedBadgeInner, { backgroundColor: colors.textMain }]}>
                    <FontAwesome6 name="check" size={8.5} color={cardBg} />
                  </View>
                </View>
              ) : null}
            </View>
            <View style={styles.titleRow}>
              <Text
                style={[styles.sheetItemText, { color: colors.textMain }]}
                numberOfLines={1}
              >
                {category.name}
              </Text>
            </View>
          </TouchableOpacity>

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
          {showDivider ? (
            <View
              pointerEvents="none"
              style={[styles.rowDivider, { backgroundColor: colors.divider }]}
            />
          ) : null}
        </View>

        {hasChildren ? (
          <CollapsibleChildren expanded={isExpanded}>
            {children.map((child, idx) => (
              <ParentCategoryBranch
                key={child.id}
                category={child}
                depth={depth + 1}
                isLastInList={isLastInList && idx === children.length - 1}
                branchCollapsedKey={branchCollapsedKey}
                isSearching={isSearching}
                selectedParentId={selectedParentId}
                colors={colors}
                onSelect={onSelect}
                onToggleCollapse={onToggleCollapse}
              />
            ))}
          </CollapsibleChildren>
        ) : null}
      </View>
    );
  },
);

export default function ParentCategoryPickerModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const categoryType: EditableCategoryType =
    params.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const selectedParentId =
    typeof params.selectedParentId === 'string' && params.selectedParentId.trim()
      ? Number(params.selectedParentId)
      : null;
  const excludeCategoryId =
    typeof params.excludeCategoryId === 'string' && params.excludeCategoryId.trim()
      ? Number(params.excludeCategoryId)
      : null;
  const allowNone = params.allowNone !== '0';

  const resolveParentCategoryPicker = usePickerSessionStore(
    s => s.resolveParentCategoryPicker,
  );
  const cancelParentCategoryPicker = usePickerSessionStore(
    s => s.cancelParentCategoryPicker,
  );

  const [search, setSearch] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelParentCategoryPicker(sessionId);
    };
  }, [cancelParentCategoryPicker, sessionId]);

  const categoriesQuery = useCategoriesListQuery({
    type: categoryType,
    asTree: true,
    includeHidden: false,
  });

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
  }, [modalPalette.textPrimary, modalPalette.textSecondary, navigation]);

  const isSearching = search.trim().length > 0;

  const eligibleTree = useMemo<CategoryDto[]>(() => {
    const tree = Array.isArray(categoriesQuery.data) ? categoriesQuery.data : [];
    const validExcludeId =
      excludeCategoryId !== null && Number.isFinite(excludeCategoryId)
        ? excludeCategoryId
        : null;
    const currentNode =
      validExcludeId !== null ? findCategoryInTree(tree, validExcludeId) : null;
    const subtreeHeight = currentNode ? getCategorySubtreeHeight(currentNode) : 1;
    // Parent at depth `d` has root-depth `d + 1`; require `d + 1 + subtreeHeight <= MAX_CATEGORY_DEPTH`
    const maxParentDepthExclusive = Math.max(0, MAX_CATEGORY_DEPTH - subtreeHeight);

    const pruned = pruneParentCandidates(tree, validExcludeId, maxParentDepthExclusive);
    return isSearching ? filterCategoryTree(pruned, search) : pruned;
  }, [categoriesQuery.data, excludeCategoryId, isSearching, search]);

  const collapsedKeyByRoot = useMemo(() => {
    const map: Record<number, string> = {};
    for (const root of eligibleTree) {
      map[root.id] = buildBranchCollapsedKey(root, collapsedIds);
    }
    return map;
  }, [collapsedIds, eligibleTree]);

  const handleToggleCollapse = useCallback((id: number) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectNone = useCallback(() => {
    if (sessionId) {
      resolveParentCategoryPicker(sessionId, null);
    }
    router.back();
  }, [resolveParentCategoryPicker, router, sessionId]);

  const handleSelectParent = useCallback(
    (category: CategoryDto) => {
      if (sessionId) {
        resolveParentCategoryPicker(sessionId, {
          id: category.id,
          name: category.name,
          icon: category.icon,
          color: category.color,
        });
      }
      router.back();
    },
    [resolveParentCategoryPicker, router, sessionId],
  );

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
      }),
    [colors.textMain, router],
  );

  const accentColor = colors.income || DEFAULT_ACCENT;
  const modalBg = modalPalette.background;
  const cardBg = modalPalette.block;
  const selectedRowBg = modalPalette.selectedRow;
  const showNoneRow = allowNone && !isSearching;
  const hasAnyOptions = showNoneRow || eligibleTree.length > 0;
  const noneSelected = selectedParentId === null;
  const noneBadgeRingColor = noneSelected
    ? colors.isDark
      ? modalPalette.blockElevated
      : selectedRowBg
    : cardBg;

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Родительская категория',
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

      {categoriesQuery.isLoading && eligibleTree.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.listContent}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <PickerListSkeleton rows={6} showSubtitle={false} />
        </ScrollView>
      ) : categoriesQuery.isError && !hasAnyOptions ? (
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
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.listContent}
          indicatorStyle={colors.isDark ? 'white' : 'black'}
        >
          {!hasAnyOptions ? (
            isSearching ? (
              <SearchEmptyStateCard query={search} variant="modal" />
            ) : (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                  Подходящие категории не найдены
                </Text>
              </View>
            )
          ) : (
            <View
              style={[
                styles.cardBlock,
                {
                  backgroundColor: cardBg,
                  borderColor: modalPalette.blockBorder,
                },
              ]}
            >
              {showNoneRow ? (
                <TouchableOpacity
                  style={[
                    styles.categoryRow,
                    noneSelected && { backgroundColor: selectedRowBg },
                  ]}
                  activeOpacity={0.7}
                  onPress={handleSelectNone}
                >
                  <View style={styles.sheetItemLeft}>
                    <View style={styles.iconBadgeHost}>
                      <View
                        style={[
                          styles.iconCircle,
                          { backgroundColor: colors.iconSurface },
                        ]}
                      >
                        <View
                          style={[
                            styles.dashedCircle,
                            { borderColor: modalPalette.textSecondary },
                          ]}
                        />
                      </View>
                      {noneSelected ? (
                        <View
                          style={[
                            styles.selectedBadgeRing,
                            { backgroundColor: noneBadgeRingColor },
                          ]}
                        >
                          <View
                            style={[
                              styles.selectedBadgeInner,
                              { backgroundColor: colors.textMain },
                            ]}
                          >
                            <FontAwesome6 name="check" size={8.5} color={cardBg} />
                          </View>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.titleRow}>
                      <Text
                        style={[styles.sheetItemText, { color: colors.textMain }]}
                        numberOfLines={1}
                      >
                        Нет
                      </Text>
                    </View>
                  </View>
                  {!noneSelected && eligibleTree.length > 0 ? (
                    <View
                      pointerEvents="none"
                      style={[styles.rowDivider, { backgroundColor: colors.divider }]}
                    />
                  ) : null}
                </TouchableOpacity>
              ) : null}

              {eligibleTree.map((root, idx) => (
                <ParentCategoryBranch
                  key={root.id}
                  category={root}
                  depth={0}
                  isLastInList={idx === eligibleTree.length - 1}
                  branchCollapsedKey={collapsedKeyByRoot[root.id] ?? ''}
                  isSearching={isSearching}
                  selectedParentId={selectedParentId}
                  colors={colors}
                  onSelect={handleSelectParent}
                  onToggleCollapse={handleToggleCollapse}
                />
              ))}
            </View>
          )}
        </ScrollView>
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
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 10,
    paddingBottom: 28,
  },
  cardBlock: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
  },
  visibleClip: {
    opacity: 1,
  },
  collapsedClip: {
    height: 0,
    overflow: 'hidden',
  },
  collapsibleInnerPinned: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  branchWrap: {
    width: '100%',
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
  actionBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dashedCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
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
