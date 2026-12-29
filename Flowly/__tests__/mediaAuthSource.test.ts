jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: 'file:///docs' },
}));
jest.mock('@/api/config', () => ({
  API_BASE_URL: 'http://localhost:8080',
}));
jest.mock('@/services/http/tokenStore', () => ({
  getAuthToken: jest.fn(() => Promise.resolve('test-jwt')),
}));

import { buildAuthorizedImageSource } from '@/core/offline/mediaCache';

describe('buildAuthorizedImageSource', () => {
  it('attaches Bearer header only to remote HTTP(S) URLs when token is present', () => {
    expect(buildAuthorizedImageSource(null, 'tok')).toBeNull();
    expect(buildAuthorizedImageSource('', 'tok')).toBeNull();
    expect(buildAuthorizedImageSource('file:///cache/receipt.jpg', 'tok')).toEqual({
      uri: 'file:///cache/receipt.jpg',
    });
    expect(buildAuthorizedImageSource('http://localhost:8080/api/v1/media/123', null)).toEqual({
      uri: 'http://localhost:8080/api/v1/media/123',
    });
    expect(buildAuthorizedImageSource('http://localhost:8080/api/v1/media/123', 'abc')).toEqual({
      uri: 'http://localhost:8080/api/v1/media/123',
      headers: { Authorization: 'Bearer abc' },
    });
    expect(buildAuthorizedImageSource('https://api.flowly.app/api/v1/media/123', 'xyz')).toEqual({
      uri: 'https://api.flowly.app/api/v1/media/123',
      headers: { Authorization: 'Bearer xyz' },
    });
  });
});
