import { createAppQueryClient, shouldRetryQuery } from '@/core/query/queryClient';
import { queryKeys } from '@/core/query/queryKeys';
import { ApiError } from '@/services/http/ApiError';

jest.mock('react-native', () => ({
  AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  DeviceEventEmitter: {
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    emit: jest.fn(),
  },
  Platform: { OS: 'ios' },
}));

describe('app/query policy & keys', () => {
  it('retries only retryable ApiErrors up to 2 failures', () => {
    const networkErr = new ApiError({ kind: 'network', message: 'offline' });
    const serverErr = new ApiError({ kind: 'server', status: 503, message: 'down' });
    const authErr = new ApiError({ kind: 'unauthorized', status: 401, message: 'unauth' });
    const validationErr = new ApiError({ kind: 'validation', status: 400, message: 'bad' });

    expect(shouldRetryQuery(0, networkErr)).toBe(true);
    expect(shouldRetryQuery(1, networkErr)).toBe(true);
    expect(shouldRetryQuery(2, networkErr)).toBe(false);

    expect(shouldRetryQuery(0, serverErr)).toBe(true);
    expect(shouldRetryQuery(0, authErr)).toBe(false);
    expect(shouldRetryQuery(0, validationErr)).toBe(false);
  });

  it('builds consistent hierarchical query keys for invalidation', () => {
    expect(queryKeys.operations.list({ limit: 100 })[0]).toBe(queryKeys.operations.all[0]);
    expect(queryKeys.operations.infinite({ limit: 20 })[0]).toBe(queryKeys.operations.all[0]);
    expect(queryKeys.operations.detail(42)[0]).toBe(queryKeys.operations.all[0]);

    expect(queryKeys.tags.list(false)[0]).toBe(queryKeys.tags.all[0]);
    expect(queryKeys.tags.detail(7)[0]).toBe(queryKeys.tags.all[0]);

    expect(queryKeys.categories.byType('INCOME')[0]).toBe(queryKeys.categories.all[0]);
    expect(queryKeys.user.me()[0]).toBe(queryKeys.user.all[0]);
  });

  it('creates a QueryClient with mutations retry disabled', () => {
    const qc = createAppQueryClient();
    expect(qc.getDefaultOptions().mutations?.retry).toBe(false);
    qc.clear();
  });
});
