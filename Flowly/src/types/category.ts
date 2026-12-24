export type CategoryType = 'INCOME' | 'EXPENSE' | 'TRANSFER';

export type EditableCategoryType = 'INCOME' | 'EXPENSE';

export interface CategoryDto {
  id: number;
  name: string;
  type: CategoryType;
  parentId?: number | null;
  icon: string | null;
  color: string | null;
  sortOrder?: number | null;
  isSystem?: boolean;
  isCustomized?: boolean;
  isHidden?: boolean;
  children?: CategoryDto[];
}

export interface CategoryCreateRequest {
  name: string;
  type: EditableCategoryType;
  parentId?: number | null;
  icon?: string | null;
  color?: string | null;
  sortOrder?: number | null;
}

export interface CategoryUpdateRequest {
  name?: string | null;
  parentId?: number | null;
  icon?: string | null;
  color?: string | null;
  sortOrder?: number | null;
  isHidden?: boolean | null;
}

export interface CategorySortOrderItem {
  id: number;
  sortOrder: number;
}

export interface CategoryReorderRequest {
  items: CategorySortOrderItem[];
}
