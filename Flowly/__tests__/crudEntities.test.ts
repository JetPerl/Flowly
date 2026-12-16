import {
  createAccount,
  deleteAccount,
  getAccountById,
  getAccounts,
  updateAccount,
} from '@/entities/account/api';
import {
  createCategory,
  deleteCategory,
  getCategories,
  getCategoryById,
  resetCategory,
  updateCategory,
} from '@/entities/category/api';
import {
  findCategoryInTree,
  flattenCategoryTree,
  getCategorySubtreeHeight,
} from '@/components/crud/entityConstants';
import { httpRequest } from '@/services/http';
import type { CategoryDto } from '@/types/category';

jest.mock('@/services/http', () => ({
  httpRequest: jest.fn(),
}));

const mockHttpRequest = httpRequest as jest.MockedFunction<typeof httpRequest>;

describe('entities/account/api', () => {
  beforeEach(() => {
    mockHttpRequest.mockReset();
  });

  it('fetches accounts list and single account by id', async () => {
    mockHttpRequest.mockResolvedValueOnce([]);
    await getAccounts();
    expect(mockHttpRequest).toHaveBeenCalledWith('/accounts', { signal: undefined });

    mockHttpRequest.mockResolvedValueOnce({ id: 4, name: 'Карта' });
    await getAccountById(4);
    expect(mockHttpRequest).toHaveBeenCalledWith('/accounts/4', { signal: undefined });
  });

  it('creates, updates, and deletes an account', async () => {
    const createPayload = {
      name: 'Основная карта',
      balance: 1500,
      currency: 'BYN',
      type: 'CARD' as const,
      color: '#1AB78D',
      icon: 'card',
    };
    mockHttpRequest.mockResolvedValueOnce({ id: 10, ...createPayload });
    await createAccount(createPayload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/accounts', {
      method: 'POST',
      body: JSON.stringify(createPayload),
    });

    const updatePayload = { name: 'Зарплатная', currency: 'USD' };
    mockHttpRequest.mockResolvedValueOnce({ id: 10, ...createPayload, ...updatePayload });
    await updateAccount(10, updatePayload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/accounts/10', {
      method: 'PATCH',
      body: JSON.stringify(updatePayload),
    });

    mockHttpRequest.mockResolvedValueOnce(undefined);
    await deleteAccount(10);
    expect(mockHttpRequest).toHaveBeenCalledWith('/accounts/10', {
      method: 'DELETE',
    });
  });
});

describe('entities/category/api', () => {
  beforeEach(() => {
    mockHttpRequest.mockReset();
  });

  it('fetches categories with type, includeHidden, and asTree query params', async () => {
    mockHttpRequest.mockResolvedValueOnce([]);
    await getCategories('EXPENSE', undefined, { includeHidden: true, asTree: true });
    expect(mockHttpRequest).toHaveBeenCalledWith(
      '/categories?type=EXPENSE&includeHidden=true&asTree=true',
      { signal: undefined },
    );

    mockHttpRequest.mockResolvedValueOnce([]);
    await getCategories();
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories', { signal: undefined });
  });

  it('supports getById, create, update, reset, and delete', async () => {
    mockHttpRequest.mockResolvedValueOnce({ id: 5, name: 'Кофе' });
    await getCategoryById(5);
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories/5', { signal: undefined });

    const createPayload = {
      name: 'Кофе',
      type: 'EXPENSE' as const,
      parentId: 2,
      icon: 'coffee',
      color: '#9A6D48',
      sortOrder: null,
    };
    mockHttpRequest.mockResolvedValueOnce({ id: 12, ...createPayload });
    await createCategory(createPayload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories', {
      method: 'POST',
      body: JSON.stringify(createPayload),
    });

    const updatePayload = { isHidden: true };
    mockHttpRequest.mockResolvedValueOnce({ id: 12, isHidden: true });
    await updateCategory(12, updatePayload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories/12', {
      method: 'PATCH',
      body: JSON.stringify(updatePayload),
    });

    mockHttpRequest.mockResolvedValueOnce({ id: 12, isCustomized: false, isHidden: false });
    await resetCategory(12);
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories/12/reset', {
      method: 'POST',
    });

    mockHttpRequest.mockResolvedValueOnce(undefined);
    await deleteCategory(12);
    expect(mockHttpRequest).toHaveBeenCalledWith('/categories/12', {
      method: 'DELETE',
    });
  });
});

describe('category tree helpers', () => {
  const sampleTree: CategoryDto[] = [
    {
      id: 1,
      name: 'Продукты питания',
      type: 'EXPENSE',
      icon: 'food',
      color: '#EB5528',
      children: [
        {
          id: 2,
          name: 'Мясо',
          type: 'EXPENSE',
          parentId: 1,
          icon: 'meat',
          color: '#EB5528',
          children: [
            {
              id: 3,
              name: 'Стейки',
              type: 'EXPENSE',
              parentId: 2,
              icon: 'meat',
              color: '#EB5528',
              children: [],
            },
          ],
        },
        {
          id: 4,
          name: 'Сладости',
          type: 'EXPENSE',
          parentId: 1,
          icon: 'sweets',
          color: '#EB5528',
          children: [],
        },
      ],
    },
    {
      id: 10,
      name: 'Дом',
      type: 'EXPENSE',
      icon: 'home-1',
      color: '#CFA783',
      children: [],
    },
  ];

  it('computes subtree height and finds nodes in tree', () => {
    const root = findCategoryInTree(sampleTree, 1);
    expect(root?.name).toBe('Продукты питания');
    expect(getCategorySubtreeHeight(root!)).toBe(3);

    const leaf = findCategoryInTree(sampleTree, 4);
    expect(getCategorySubtreeHeight(leaf!)).toBe(1);
  });

  it('flattens tree respecting collapsed parents, search expansion, and excluded subtrees', () => {
    const collapsed = flattenCategoryTree(sampleTree, {
      collapsedIds: new Set([1]),
    });
    expect(collapsed.map(n => n.category.id)).toEqual([1, 10]);

    const searched = flattenCategoryTree(sampleTree, {
      collapsedIds: new Set([1]),
      searchQuery: 'стейк',
    });
    expect(searched.map(n => n.category.id)).toEqual([1, 2, 3]);

    const excluded = flattenCategoryTree(sampleTree, {
      excludeSubtreeId: 2,
    });
    expect(excluded.map(n => n.category.id)).toEqual([1, 4, 10]);
  });
});

