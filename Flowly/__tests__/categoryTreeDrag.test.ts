import {
  CATEGORY_ROW_HEIGHT,
  buildReorderedSiblingItems,
  computeDragTargetSlot,
  computeSiblingShiftY,
  computeSiblingSlotGeometry,
  flattenVisibleCategoryTree,
} from '@/features/categories/domain/categoryTreeDrag';
import type { CategoryDto } from '@/types/category';

function makeCat(
  id: number,
  name: string,
  children: CategoryDto[] = [],
  overrides: Partial<CategoryDto> = {},
): CategoryDto {
  return {
    id,
    name,
    type: 'EXPENSE',
    parentId: null,
    icon: null,
    color: null,
    children,
    ...overrides,
  };
}

const sampleTree: CategoryDto[] = [
  makeCat(1, 'Еда', [
    makeCat(11, 'Продукты', [makeCat(111, 'Овощи')], { parentId: 1 }),
    makeCat(12, 'Кафе', [], { parentId: 1 }),
    makeCat(13, 'Доставка', [], { parentId: 1 }),
  ]),
  makeCat(2, 'Транспорт', [makeCat(21, 'Метро', [], { parentId: 2 })]),
  makeCat(3, 'Дом'),
];

describe('categoryTreeDrag', () => {
  describe('flattenVisibleCategoryTree', () => {
    it('omits collapsed children in edit mode by default and expands only editExpandedIds', () => {
      const collapsed = flattenVisibleCategoryTree(sampleTree, {
        isEditing: true,
        isSearching: false,
        collapsedIds: new Set(),
        editExpandedIds: new Set(),
      });
      expect(collapsed.map(r => r.category.id)).toEqual([1, 2, 3]);
      expect(collapsed[0].subtreeCount).toBe(1);
      expect(collapsed[0].siblingIds).toEqual([1, 2, 3]);
      expect(collapsed[2].isLastInList).toBe(true);

      const expandedOne = flattenVisibleCategoryTree(sampleTree, {
        isEditing: true,
        isSearching: false,
        collapsedIds: new Set(),
        editExpandedIds: new Set([1]),
      });
      expect(expandedOne.map(r => r.category.id)).toEqual([1, 11, 12, 13, 2, 3]);

      const foodRow = expandedOne[0];
      expect(foodRow.subtreeEndIndex).toBe(3);
      expect(foodRow.subtreeCount).toBe(4);
      expect(foodRow.siblingSubtreeCounts).toEqual([4, 1, 1]);
      expect(foodRow.groupStartIndex).toBe(0);
      expect(foodRow.groupEndIndex).toBe(5);

      const childRow = expandedOne[2];
      expect(childRow.depth).toBe(1);
      expect(childRow.parentId).toBe(1);
      expect(childRow.siblingSlot).toBe(1);
      expect(childRow.siblingCount).toBe(3);
      expect(childRow.groupStartIndex).toBe(1);
      expect(childRow.groupEndIndex).toBe(3);
      expect(childRow.siblingIds).toEqual([11, 12, 13]);
      expect(childRow.siblingSubtreeCounts).toEqual([1, 1, 1]);
    });

    it('expands all nodes by default in browse mode unless in collapsedIds', () => {
      const rows = flattenVisibleCategoryTree(sampleTree, {
        isEditing: false,
        isSearching: false,
        collapsedIds: new Set([11]),
        editExpandedIds: new Set(),
      });
      expect(rows.map(r => r.category.id)).toEqual([1, 11, 12, 13, 2, 21, 3]);
      expect(rows[0].siblingSubtreeCounts).toEqual([4, 2, 1]);
    });

    it('expands all matching nodes while searching regardless of collapsed state', () => {
      const rows = flattenVisibleCategoryTree(sampleTree, {
        isEditing: true,
        isSearching: true,
        collapsedIds: new Set([1, 2]),
        editExpandedIds: new Set(),
      });
      expect(rows.map(r => r.category.id)).toEqual([1, 11, 111, 12, 13, 2, 21, 3]);
    });
  });

  describe('computeDragTargetSlot & computeSiblingShiftY', () => {
    it('handles variable subtree heights strictly within sibling bounds', () => {
      // Roots with counts [4, 2, 1] -> total 7 rows
      const counts = [4, 2, 1];
      const geo = computeSiblingSlotGeometry(0, counts, CATEGORY_ROW_HEIGHT);
      expect(geo.fromTop).toBe(0);
      expect(geo.minOffset).toBe(0);
      expect(geo.slotTops).toEqual([0, 2 * CATEGORY_ROW_HEIGHT, 3 * CATEGORY_ROW_HEIGHT]);
      expect(geo.maxOffset).toBe(3 * CATEGORY_ROW_HEIGHT);

      // Overscroll upward clamps with gentle rubber band
      const up = computeDragTargetSlot(-100, 0, counts, CATEGORY_ROW_HEIGHT);
      expect(up.clampedY).toBe(0);
      expect(up.visualY).toBeCloseTo(-18, 5);
      expect(up.targetSlot).toBe(0);

      // Drag past second root (height 2 rows -> midpoint 1 row)
      const mid = computeDragTargetSlot(CATEGORY_ROW_HEIGHT + 5, 0, counts, CATEGORY_ROW_HEIGHT);
      expect(mid.targetSlot).toBe(1);
      expect(mid.targetRestY).toBe(2 * CATEGORY_ROW_HEIGHT);

      // Drag to last slot
      const end = computeDragTargetSlot(500, 0, counts, CATEGORY_ROW_HEIGHT);
      expect(end.targetSlot).toBe(2);
      expect(end.clampedY).toBe(3 * CATEGORY_ROW_HEIGHT);

      // Shift check: dragged subtree rows (0..3) stay 0, slot 1 rows (4..5) shift up by -4 rows
      expect(computeSiblingShiftY(0, 0, 4, 0, 1, 0, 6, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
      expect(computeSiblingShiftY(3, 0, 4, 0, 1, 0, 6, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
      expect(computeSiblingShiftY(4, 0, 4, 0, 1, 0, 6, counts, CATEGORY_ROW_HEIGHT)).toBe(
        -4 * CATEGORY_ROW_HEIGHT,
      );
      expect(computeSiblingShiftY(5, 0, 4, 0, 1, 0, 6, counts, CATEGORY_ROW_HEIGHT)).toBe(
        -4 * CATEGORY_ROW_HEIGHT,
      );
      expect(computeSiblingShiftY(6, 0, 4, 0, 1, 0, 6, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
    });

    it('never shifts rows outside the parent sibling group', () => {
      // Child group inside root 1 occupies indices 1..3 with counts [1, 1, 1]
      const counts = [1, 1, 1];
      // Drag child index 3 (slot 2) to slot 0
      expect(computeSiblingShiftY(0, 3, 1, 2, 0, 1, 3, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
      expect(computeSiblingShiftY(1, 3, 1, 2, 0, 1, 3, counts, CATEGORY_ROW_HEIGHT)).toBe(
        CATEGORY_ROW_HEIGHT,
      );
      expect(computeSiblingShiftY(2, 3, 1, 2, 0, 1, 3, counts, CATEGORY_ROW_HEIGHT)).toBe(
        CATEGORY_ROW_HEIGHT,
      );
      expect(computeSiblingShiftY(3, 3, 1, 2, 0, 1, 3, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
      expect(computeSiblingShiftY(4, 3, 1, 2, 0, 1, 3, counts, CATEGORY_ROW_HEIGHT)).toBe(0);
    });
  });

  describe('buildReorderedSiblingItems', () => {
    it('moves forward, backward, and ignores no-op moves', () => {
      expect(buildReorderedSiblingItems([11, 12, 13], 0, 2)).toEqual([
        { id: 12, sortOrder: 1 },
        { id: 13, sortOrder: 2 },
        { id: 11, sortOrder: 3 },
      ]);
      expect(buildReorderedSiblingItems([11, 12, 13], 2, 0)).toEqual([
        { id: 13, sortOrder: 1 },
        { id: 11, sortOrder: 2 },
        { id: 12, sortOrder: 3 },
      ]);
      expect(buildReorderedSiblingItems([11, 12, 13], 1, 1)).toEqual([]);
      expect(buildReorderedSiblingItems([11], 0, 0)).toEqual([]);
    });
  });
});
