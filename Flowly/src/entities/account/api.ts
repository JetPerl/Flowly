import { httpRequest } from '@/services/http';
import type {
  AccountCreateRequest,
  AccountResponse,
  AccountUpdateRequest,
} from '@/types/account';

export async function getAccounts(signal?: AbortSignal): Promise<AccountResponse[]> {
  return httpRequest<AccountResponse[]>('/accounts', { signal });
}

export async function getAccountById(
  id: number,
  signal?: AbortSignal,
): Promise<AccountResponse> {
  return httpRequest<AccountResponse>(`/accounts/${id}`, { signal });
}

export async function createAccount(
  data: AccountCreateRequest,
): Promise<AccountResponse> {
  return httpRequest<AccountResponse>('/accounts', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAccount(
  id: number,
  data: AccountUpdateRequest,
): Promise<AccountResponse> {
  return httpRequest<AccountResponse>(`/accounts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteAccount(id: number): Promise<void> {
  return httpRequest<void>(`/accounts/${id}`, {
    method: 'DELETE',
  });
}
