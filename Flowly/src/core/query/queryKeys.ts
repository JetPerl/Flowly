import type { GetOperationsParams } from '@/entities/operation/api';
import type { CategoryType } from '@/types/category';

export interface CategoriesQueryKeyParams {
  type?: CategoryType;
  includeHidden?: boolean;
  asTree?: boolean;
}

export const queryKeys = {
  user: {
    all: ['user'] as const,
    me: () => ['user', 'me'] as const,
  },
  accounts: {
    all: ['accounts'] as const,
    detail: (id: number) => ['accounts', 'detail', id] as const,
  },
  rates: {
    all: ['rates'] as const,
    history: (from: string, to: string, period: string) =>
      ['rates', 'history', from, to, period] as const,
  },
  currencies: {
    all: ['currencies'] as const,
    catalog: () => ['currencies', 'catalog'] as const,
    favorites: () => ['currencies', 'favorites'] as const,
  },
  converter: {
    all: ['converter'] as const,
    currencies: () => ['converter', 'currencies'] as const,
  },
  categories: {
    all: ['categories'] as const,
    byType: (type?: CategoryType) =>
      type ? (['categories', type] as const) : (['categories', 'ALL'] as const),
    list: ({ type, includeHidden = false, asTree = false }: CategoriesQueryKeyParams = {}) =>
      ['categories', 'list', { type: type ?? 'ALL', includeHidden, asTree }] as const,
    detail: (id: number) => ['categories', 'detail', id] as const,
  },
  tags: {
    all: ['tags'] as const,
    list: (includeHidden = false) => ['tags', 'list', { includeHidden }] as const,
    detail: (id: number) => ['tags', 'detail', id] as const,
  },
  operations: {
    all: ['operations'] as const,
    list: (params: GetOperationsParams = {}) => ['operations', 'list', params] as const,
    infinite: (params: Omit<GetOperationsParams, 'cursor'> = {}) =>
      ['operations', 'infinite', params] as const,
    detail: (id: number | string) => ['operations', 'detail', String(id)] as const,
  },
} as const;
