import { httpRequest } from '@/services/http';
import type { TagCreateRequest, TagDto, TagUpdateRequest } from '@/types/tag';

export async function getTags(
  includeHidden = false,
  signal?: AbortSignal,
): Promise<TagDto[]> {
  const query = includeHidden ? '?includeHidden=true' : '';
  return httpRequest<TagDto[]>(`/tags${query}`, { signal });
}

export async function getTagById(id: number, signal?: AbortSignal): Promise<TagDto> {
  return httpRequest<TagDto>(`/tags/${id}`, { signal });
}

export async function createTag(
  data: TagCreateRequest,
  idempotencyKey?: string,
): Promise<TagDto> {
  return httpRequest<TagDto>('/tags', {
    method: 'POST',
    body: JSON.stringify(data),
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
}

export async function updateTag(id: number, data: TagUpdateRequest): Promise<TagDto> {
  return httpRequest<TagDto>(`/tags/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function resetTag(id: number): Promise<TagDto> {
  return httpRequest<TagDto>(`/tags/${id}/reset`, {
    method: 'POST',
  });
}

export async function deleteTag(id: number): Promise<void> {
  return httpRequest<void>(`/tags/${id}`, {
    method: 'DELETE',
  });
}

