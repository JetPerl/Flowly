import { httpRequest } from '@/services/http';
import type {
  OperationCreateRequest,
  OperationPageResponse,
  OperationPatchRequest,
  OperationResponse,
} from '@/types/operation';

export interface GetOperationsParams {
  accountId?: number;
  limit?: number;
  cursor?: string | null;
}

export async function getOperations(
  params: GetOperationsParams = {},
  signal?: AbortSignal,
): Promise<OperationPageResponse> {
  const query = new URLSearchParams();
  if (params.accountId != null) {
    query.append('accountId', String(params.accountId));
  }
  if (params.limit != null) {
    query.append('limit', String(params.limit));
  }
  if (params.cursor) {
    query.append('cursor', params.cursor);
  }

  const qs = query.toString();
  const endpoint = `/operations${qs ? `?${qs}` : ''}`;
  return httpRequest<OperationPageResponse>(endpoint, { signal });
}

export async function getOperationById(
  id: number | string,
  signal?: AbortSignal,
): Promise<OperationResponse> {
  return httpRequest<OperationResponse>(`/operations/${id}`, { signal });
}

export async function createOperation(
  data: OperationCreateRequest,
  idempotencyKey?: string,
): Promise<OperationResponse> {
  return httpRequest<OperationResponse>('/operations', {
    method: 'POST',
    body: JSON.stringify(data),
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
}

export async function patchOperation(
  id: number | string,
  data: OperationPatchRequest,
): Promise<OperationResponse> {
  return httpRequest<OperationResponse>(`/operations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteOperation(id: number | string): Promise<void> {
  return httpRequest<void>(`/operations/${id}`, {
    method: 'DELETE',
  });
}

