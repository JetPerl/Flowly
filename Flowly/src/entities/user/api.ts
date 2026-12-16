import { httpRequest } from '@/services/http';
import type { UpdateUserProfileRequest, UserProfile } from '@/types/auth';

export async function fetchCurrentUser(signal?: AbortSignal): Promise<UserProfile> {
  return httpRequest<UserProfile>('/users/me', { signal });
}

export async function updateCurrentUser(
  payload: UpdateUserProfileRequest,
): Promise<UserProfile> {
  return httpRequest<UserProfile>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

