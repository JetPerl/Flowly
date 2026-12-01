import { apiRequest } from './client';
import type { UpdateUserProfileRequest, UserProfile } from '../types/auth';

export async function fetchCurrentUser(): Promise<UserProfile> {
  return apiRequest<UserProfile>('/users/me');
}

export async function updateCurrentUser(
  payload: UpdateUserProfileRequest,
): Promise<UserProfile> {
  return apiRequest<UserProfile>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
