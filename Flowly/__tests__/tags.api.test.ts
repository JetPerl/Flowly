import {
  createTag,
  deleteTag,
  getTagById,
  getTags,
  resetTag,
  updateTag,
} from '@/entities/tag/api';
import { httpRequest } from '@/services/http';

jest.mock('@/services/http', () => ({
  httpRequest: jest.fn(),
}));

const mockHttpRequest = httpRequest as jest.MockedFunction<typeof httpRequest>;

describe('entities/tag/api', () => {
  beforeEach(() => {
    mockHttpRequest.mockReset();
  });

  it('fetches tags with optional includeHidden query param', async () => {
    mockHttpRequest.mockResolvedValueOnce([]);
    await getTags();
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags', { signal: undefined });

    mockHttpRequest.mockResolvedValueOnce([]);
    await getTags(true);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags?includeHidden=true', { signal: undefined });
  });

  it('fetches a tag by id', async () => {
    mockHttpRequest.mockResolvedValueOnce({ id: 7, name: 'Отпуск', color: '#10B981' });
    await getTagById(7);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags/7', { signal: undefined });
  });

  it('creates a tag via POST /tags', async () => {
    const payload = { name: 'Работа', color: '#3B82F6', icon: 'briefcase', sortOrder: 2 };
    mockHttpRequest.mockResolvedValueOnce({ id: 1, ...payload });
    await createTag(payload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  });

  it('updates a tag via PATCH /tags/:id', async () => {
    const payload = { name: 'Командировка', isHidden: true };
    mockHttpRequest.mockResolvedValueOnce({
      id: 3,
      name: 'Командировка',
      color: null,
      isHidden: true,
    });
    await updateTag(3, payload);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags/3', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  });

  it('resets a system tag via POST /tags/:id/reset', async () => {
    mockHttpRequest.mockResolvedValueOnce({ id: 2, name: 'Дом', color: null });
    await resetTag(2);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags/2/reset', {
      method: 'POST',
    });
  });

  it('deletes a custom tag via DELETE /tags/:id', async () => {
    mockHttpRequest.mockResolvedValueOnce(undefined);
    await deleteTag(9);
    expect(mockHttpRequest).toHaveBeenCalledWith('/tags/9', {
      method: 'DELETE',
    });
  });
});
