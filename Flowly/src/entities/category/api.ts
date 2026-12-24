import { httpRequest } from '@/services/http';
import type {
  CategoryCreateRequest,
  CategoryDto,
  CategorySortOrderItem,
  CategoryType,
  CategoryUpdateRequest,
} from '@/types/category';

export interface GetCategoriesOptions {
  includeHidden?: boolean;
  asTree?: boolean;
}

export async function getCategories(
  type?: CategoryType,
  signal?: AbortSignal,
  options?: GetCategoriesOptions,
): Promise<CategoryDto[]> {
  const params = new URLSearchParams();
  if (type) {
    params.append('type', type);
  }
  if (options?.includeHidden) {
    params.append('includeHidden', 'true');
  }
  if (options?.asTree) {
    params.append('asTree', 'true');
  }
  const qs = params.toString();
  return httpRequest<CategoryDto[]>(`/categories${qs ? `?${qs}` : ''}`, { signal });
}

export async function getCategoryById(
  id: number,
  signal?: AbortSignal,
): Promise<CategoryDto> {
  return httpRequest<CategoryDto>(`/categories/${id}`, { signal });
}

export async function createCategory(
  data: CategoryCreateRequest,
  idempotencyKey?: string,
): Promise<CategoryDto> {
  return httpRequest<CategoryDto>('/categories', {
    method: 'POST',
    body: JSON.stringify(data),
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
}

export async function updateCategory(
  id: number,
  data: CategoryUpdateRequest,
): Promise<CategoryDto> {
  return httpRequest<CategoryDto>(`/categories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function reorderCategories(
  items: CategorySortOrderItem[],
): Promise<void> {
  return httpRequest<void>('/categories/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ items }),
  });
}

export async function resetCategory(id: number): Promise<CategoryDto> {
  return httpRequest<CategoryDto>(`/categories/${id}/reset`, {
    method: 'POST',
  });
}

export async function deleteCategory(id: number): Promise<void> {
  return httpRequest<void>(`/categories/${id}`, {
    method: 'DELETE',
  });
}
