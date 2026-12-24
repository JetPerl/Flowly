export type AccountType =
  | 'REGULAR'
  | 'CARD'
  | 'CASH'
  | 'SAVINGS'
  | 'CRYPTO'
  | 'INVESTMENT';

export interface AccountResponse {
  id: number;
  name: string;
  currency: string;
  balance: number;
  type: AccountType;
  color: string | null;
  icon: string | null;
  sortOrder?: number | null;
}

export interface AccountSortOrderItem {
  id: number;
  sortOrder: number;
}

export interface AccountReorderRequest {
  items: AccountSortOrderItem[];
}

export interface AccountCreateRequest {
  name: string;
  balance: number;
  currency: string;
  type: AccountType;
  color: string;
  icon: string;
}

export interface AccountUpdateRequest {
  name?: string | null;
  balance?: number | null;
  currency?: string | null;
  type?: AccountType | null;
  color?: string | null;
  icon?: string | null;
}
