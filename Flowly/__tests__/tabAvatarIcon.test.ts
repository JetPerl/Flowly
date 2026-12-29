import {
  buildTabAvatarCacheKey,
  computeCoverCropRect,
} from '@/features/profile/domain/tabAvatarIcon';

describe('tabAvatarIcon helpers', () => {
  describe('buildTabAvatarCacheKey', () => {
    it('returns deterministic .png filename keyed by uri, initials, theme, and selection', () => {
      const base = buildTabAvatarCacheKey({
        avatarUri: 'file:///avatar.jpg',
        initials: 'ab',
        isDark: true,
        selected: false,
      });
      const sameNormalized = buildTabAvatarCacheKey({
        avatarUri: ' file:///avatar.jpg ',
        initials: 'AB',
        isDark: true,
        selected: false,
      });
      const differentTheme = buildTabAvatarCacheKey({
        avatarUri: 'file:///avatar.jpg',
        initials: 'AB',
        isDark: false,
        selected: false,
      });
      const differentSelected = buildTabAvatarCacheKey({
        avatarUri: 'file:///avatar.jpg',
        initials: 'AB',
        isDark: true,
        selected: true,
      });
      const differentInitials = buildTabAvatarCacheKey({
        avatarUri: 'file:///avatar.jpg',
        initials: 'CD',
        isDark: true,
        selected: false,
      });

      expect(base).toMatch(/^tab_avatar_v4_[0-9a-f]{8}\.png$/);
      expect(sameNormalized).toBe(base);
      expect(differentTheme).not.toBe(base);
      expect(differentSelected).not.toBe(base);
      expect(differentInitials).not.toBe(base);
    });
  });

  describe('computeCoverCropRect', () => {
    it('centers a square crop for landscape, portrait, and square images', () => {
      expect(computeCoverCropRect(400, 200)).toEqual({
        x: 100,
        y: 0,
        width: 200,
        height: 200,
      });
      expect(computeCoverCropRect(300, 500)).toEqual({
        x: 0,
        y: 100,
        width: 300,
        height: 300,
      });
      expect(computeCoverCropRect(256, 256)).toEqual({
        x: 0,
        y: 0,
        width: 256,
        height: 256,
      });
    });

    it('guards against invalid dimensions', () => {
      expect(computeCoverCropRect(0, -10)).toEqual({
        x: 0,
        y: 0,
        width: 0,
        height: 0,
      });
    });
  });
});

