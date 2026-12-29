import {
  pickImmediateAvatarUri,
  resolveAvatarUrl,
} from '@/avatar/avatarResolution';

const API_BASE = 'https://api.flowly.app';
const isLocalUri = (uri: string) =>
  uri.startsWith('file://') || uri.startsWith('content://') || uri.startsWith('ph://');

describe('avatarResolution', () => {
  describe('resolveAvatarUrl', () => {
    it('resolves relative paths, keeps absolute/file URLs, and rejects empties', () => {
      expect(resolveAvatarUrl('/api/v1/users/avatar.jpg', API_BASE)).toBe(
        'https://api.flowly.app/api/v1/users/avatar.jpg',
      );
      expect(resolveAvatarUrl('users/avatar.jpg', `${API_BASE}/`)).toBe(
        'https://api.flowly.app/users/avatar.jpg',
      );
      expect(resolveAvatarUrl('https://cdn.example.com/a.png', API_BASE)).toBe(
        'https://cdn.example.com/a.png',
      );
      expect(resolveAvatarUrl('file:///tmp/avatar.jpg', API_BASE)).toBe(
        'file:///tmp/avatar.jpg',
      );
      expect(resolveAvatarUrl('   ', API_BASE)).toBeNull();
      expect(resolveAvatarUrl(null, API_BASE)).toBeNull();
    });
  });

  describe('pickImmediateAvatarUri', () => {
    it('falls back to serverAvatarUrl and prunes missing file:// storedUri after logout', () => {
      const result = pickImmediateAvatarUri({
        serverAvatarUrl: 'https://api.flowly.app/api/v1/users/avatar.jpg',
        cachedLocalUri: null,
        storedUri: 'file:///docs/media-cache/remote_abc123.jpg',
        isLocalUri,
        fileExists: () => false,
      });

      expect(result).toEqual({
        immediateUri: 'https://api.flowly.app/api/v1/users/avatar.jpg',
        shouldPruneStored: true,
        needsRemoteDownload: true,
      });
    });

    it('uses valid cachedLocalUri immediately without re-downloading', () => {
      const result = pickImmediateAvatarUri({
        serverAvatarUrl: 'https://api.flowly.app/api/v1/users/avatar.jpg',
        cachedLocalUri: 'file:///docs/media-cache/remote_abc123.jpg',
        storedUri: null,
        isLocalUri,
        fileExists: uri => uri === 'file:///docs/media-cache/remote_abc123.jpg',
      });

      expect(result).toEqual({
        immediateUri: 'file:///docs/media-cache/remote_abc123.jpg',
        shouldPruneStored: false,
        needsRemoteDownload: false,
      });
    });

    it('keeps valid local storedUri while scheduling remote download when cache index is empty', () => {
      const result = pickImmediateAvatarUri({
        serverAvatarUrl: 'https://api.flowly.app/api/v1/users/avatar.jpg',
        cachedLocalUri: null,
        storedUri: 'file:///docs/media-cache/avatar_local.jpg',
        isLocalUri,
        fileExists: uri => uri === 'file:///docs/media-cache/avatar_local.jpg',
      });

      expect(result).toEqual({
        immediateUri: 'file:///docs/media-cache/avatar_local.jpg',
        shouldPruneStored: false,
        needsRemoteDownload: true,
      });
    });

    it('returns null and prunes stale storedUri when serverAvatarUrl is absent', () => {
      const result = pickImmediateAvatarUri({
        serverAvatarUrl: null,
        cachedLocalUri: null,
        storedUri: 'file:///docs/media-cache/remote_deleted.jpg',
        isLocalUri,
        fileExists: () => false,
      });

      expect(result).toEqual({
        immediateUri: null,
        shouldPruneStored: true,
        needsRemoteDownload: false,
      });
    });
  });
});

