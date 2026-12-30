import { MAX_CATEGORY_DEPTH } from '@/components/crud/entityConstants';
import type { CategoryDto, CategorySortOrderItem } from '@/types/category';

export const CATEGORY_ROW_HEIGHT = 68;

export interface FlatCategoryRow {
  category: CategoryDto;
  index: number;
  depth: number;
  parentId: number | null;
  parentName: string | null;
  hasChildren: boolean;
  isExpanded: boolean;
  isAncestorHidden: boolean;
  subtreeEndIndex: number;
  subtreeCount: number;
  siblingSlot: number;
  siblingCount: number;
  groupStartIndex: number;
  groupEndIndex: number;
  siblingSubtreeCounts: number[];
  siblingIds: number[];
  isLastInList: boolean;
}

export interface FlattenCategoryTreeOptions {
  isEditing: boolean;
  isSearching: boolean;
  collapsedIds: ReadonlySet<number>;
  editExpandedIds: ReadonlySet<number>;
  maxDepth?: number;
}

/**
 * Flattens only currently visible category nodes up to `maxDepth`, attaching
 * subtree-aware sibling bounds so any category (root or nested child) can be
 * dragged strictly within its parent's children list.
 */
export function flattenVisibleCategoryTree(
  roots: readonly CategoryDto[],
  options: FlattenCategoryTreeOptions,
): FlatCategoryRow[] {
  const {
    isEditing,
    isSearching,
    collapsedIds,
    editExpandedIds,
    maxDepth = MAX_CATEGORY_DEPTH,
  } = options;

  const rows: FlatCategoryRow[] = [];

  const visitSiblings = (
    nodes: readonly CategoryDto[],
    depth: number,
    parentId: number | null,
    parentName: string | null,
    isAncestorHidden: boolean,
  ): void => {
    if (nodes.length === 0 || depth >= maxDepth) return;

    const groupStartIndex = rows.length;
    const siblingRowIndices: number[] = [];
    const siblingSubtreeCounts: number[] = [];
    const siblingIds: number[] = [];

    for (const node of nodes) {
      const children = Array.isArray(node.children) ? node.children : [];
      const hasChildren = children.length > 0 && depth + 1 < maxDepth;
      const isExpanded = isSearching
        ? true
        : isEditing
          ? editExpandedIds.has(node.id)
          : !collapsedIds.has(node.id);
      const isHiddenSelf = Boolean(node.isHidden);
      const isEffectivelyHidden = isHiddenSelf || isAncestorHidden;

      const rowIndex = rows.length;
      const row: FlatCategoryRow = {
        category: node,
        index: rowIndex,
        depth,
        parentId,
        parentName,
        hasChildren,
        isExpanded,
        isAncestorHidden,
        subtreeEndIndex: rowIndex,
        subtreeCount: 1,
        siblingSlot: siblingRowIndices.length,
        siblingCount: 0,
        groupStartIndex,
        groupEndIndex: groupStartIndex,
        siblingSubtreeCounts: [],
        siblingIds: [],
        isLastInList: false,
      };
      rows.push(row);

      if (hasChildren && isExpanded) {
        visitSiblings(children, depth + 1, node.id, node.name, isEffectivelyHidden);
      }

      const subtreeEndIndex = rows.length - 1;
      const subtreeCount = subtreeEndIndex - rowIndex + 1;
      row.subtreeEndIndex = subtreeEndIndex;
      row.subtreeCount = subtreeCount;

      siblingRowIndices.push(rowIndex);
      siblingSubtreeCounts.push(subtreeCount);
      siblingIds.push(node.id);
    }

    const groupEndIndex = rows.length - 1;
    const siblingCount = siblingRowIndices.length;

    for (let slot = 0; slot < siblingCount; slot += 1) {
      const row = rows[siblingRowIndices[slot]];
      row.siblingSlot = slot;
      row.siblingCount = siblingCount;
      row.groupStartIndex = groupStartIndex;
      row.groupEndIndex = groupEndIndex;
      row.siblingSubtreeCounts = siblingSubtreeCounts;
      row.siblingIds = siblingIds;
    }
  };

  visitSiblings(roots, 0, null, null, false);

  if (rows.length > 0) {
    rows[rows.length - 1].isLastInList = true;
  }

  return rows;
}

export interface SiblingSlotGeometry {
  minOffset: number;
  maxOffset: number;
  fromTop: number;
  slotTops: number[];
}

export function computeSiblingSlotGeometry(
  fromSlot: number,
  siblingCounts: readonly number[],
  rowHeight: number = CATEGORY_ROW_HEIGHT,
): SiblingSlotGeometry {
  'worklet';

  const count = siblingCounts.length;
  if (count === 0) {
    return { minOffset: 0, maxOffset: 0, fromTop: 0, slotTops: [0] };
  }

  const safeFrom = Math.max(0, Math.min(fromSlot, count - 1));
  let fromTop = 0;
  for (let i = 0; i < safeFrom; i += 1) {
    fromTop += siblingCounts[i] * rowHeight;
  }

  const slotTops: number[] = [0];
  let acc = 0;
  for (let i = 0; i < count; i += 1) {
    if (i === safeFrom) continue;
    acc += siblingCounts[i] * rowHeight;
    slotTops.push(acc);
  }

  const minOffset = fromTop === 0 ? 0 : -fromTop;
  const maxOffset = slotTops[slotTops.length - 1] - fromTop;

  return { minOffset, maxOffset, fromTop, slotTops };
}

export interface DragTargetResult {
  clampedY: number;
  visualY: number;
  targetSlot: number;
  targetRestY: number;
}

export function computeDragTargetSlot(
  rawTranslateY: number,
  fromSlot: number,
  siblingCounts: readonly number[],
  rowHeight: number = CATEGORY_ROW_HEIGHT,
): DragTargetResult {
  'worklet';

  const count = siblingCounts.length;
  if (count <= 1) {
    return {
      clampedY: 0,
      visualY: rawTranslateY * 0.18,
      targetSlot: 0,
      targetRestY: 0,
    };
  }

  const { minOffset, maxOffset, fromTop, slotTops } = computeSiblingSlotGeometry(
    fromSlot,
    siblingCounts,
    rowHeight,
  );

  let clampedY = rawTranslateY;
  let visualY = rawTranslateY;
  if (rawTranslateY < minOffset) {
    clampedY = minOffset;
    visualY = minOffset + (rawTranslateY - minOffset) * 0.18;
  } else if (rawTranslateY > maxOffset) {
    clampedY = maxOffset;
    visualY = maxOffset + (rawTranslateY - maxOffset) * 0.18;
  }

  const currentTop = fromTop + clampedY;
  let targetSlot = 0;
  while (
    targetSlot < slotTops.length - 1 &&
    currentTop > (slotTops[targetSlot] + slotTops[targetSlot + 1]) * 0.5
  ) {
    targetSlot += 1;
  }

  const targetRestY = slotTops[targetSlot] - fromTop;

  return { clampedY, visualY, targetSlot, targetRestY };
}

export function computeSiblingShiftY(
  rowIndex: number,
  dragStartIndex: number,
  dragCount: number,
  fromSlot: number,
  targetSlot: number,
  groupStartIndex: number,
  groupEndIndex: number,
  siblingCounts: readonly number[],
  rowHeight: number = CATEGORY_ROW_HEIGHT,
): number {
  'worklet';

  if (
    rowIndex < groupStartIndex ||
    rowIndex > groupEndIndex ||
    fromSlot === targetSlot
  ) {
    return 0;
  }

  if (rowIndex >= dragStartIndex && rowIndex < dragStartIndex + dragCount) {
    return 0;
  }

  let cursor = groupStartIndex;
  let ownerSlot = -1;
  for (let k = 0; k < siblingCounts.length; k += 1) {
    const nextCursor = cursor + siblingCounts[k];
    if (rowIndex >= cursor && rowIndex < nextCursor) {
      ownerSlot = k;
      break;
    }
    cursor = nextCursor;
  }

  if (ownerSlot < 0) return 0;

  if (fromSlot < targetSlot && ownerSlot > fromSlot && ownerSlot <= targetSlot) {
    return -dragCount * rowHeight;
  }
  if (fromSlot > targetSlot && ownerSlot >= targetSlot && ownerSlot < fromSlot) {
    return dragCount * rowHeight;
  }

  return 0;
}

export function buildReorderedSiblingItems(
  siblingIds: readonly number[],
  fromSlot: number,
  toSlot: number,
): CategorySortOrderItem[] {
  if (
    siblingIds.length <= 1 ||
    fromSlot === toSlot ||
    fromSlot < 0 ||
    toSlot < 0 ||
    fromSlot >= siblingIds.length ||
    toSlot >= siblingIds.length
  ) {
    return [];
  }

  const next = siblingIds.slice();
  const [moved] = next.splice(fromSlot, 1);
  next.splice(toSlot, 0, moved);

  return next.map((id, idx) => ({
    id,
    sortOrder: idx + 1,
  }));
}

