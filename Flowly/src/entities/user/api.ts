import { ApiError, apiMultipartRequest, httpRequest } from '@/services/http';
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

export async function uploadUserAvatar(localUri: string): Promise<UserProfile> {
  const rawName = localUri.split('/').pop() || 'avatar.jpg';
  const filename = rawName.includes('.') ? rawName : `${rawName}.jpg`;
  const fileRes = await fetch(localUri);
  if (!fileRes.ok) {
    throw new ApiError({
      kind: 'unknown',
      status: fileRes.status,
      message: 'Не удалось прочитать выбранное изображение. Попробуйте выбрать его снова.',
      retryable: false,
    });
  }
  const blob = await fileRes.blob();

  return apiMultipartRequest<UserProfile>(
    '/users/me/avatar',
    () => {
      const formData = new FormData();
      formData.append('file', blob, filename);
      return formData;
    },
    false,
    undefined,
    {
      fallbackErrorMessage: 'Не удалось загрузить аватар. Попробуйте ещё раз.',
      timeoutErrorMessage: 'Загрузка аватара заняла слишком много времени.',
      networkErrorMessage:
        'Не удалось загрузить аватар. Проверьте подключение к интернету и попробуйте снова.',
    },
  );
}

export async function deleteUserAvatar(): Promise<UserProfile> {
  return httpRequest<UserProfile>('/users/me/avatar', {
    method: 'DELETE',
    fallbackErrorMessage: 'Не удалось удалить аватар. Попробуйте ещё раз.',
  });
}
