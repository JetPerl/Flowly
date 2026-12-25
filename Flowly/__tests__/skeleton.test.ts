import {
  computeShimmerOffset,
  getSkeletonPalette,
} from '../src/shared/ui/skeletonColors';

describe('skeletonColors', () => {
  describe('getSkeletonPalette', () => {
    it('returns white translucent hero palette regardless of theme', () => {
      const dark = getSkeletonPalette(true, 'hero');
      const light = getSkeletonPalette(false, 'hero');

      expect(dark).toEqual({
        base: 'rgba(255, 255, 255, 0.16)',
        highlight: 'rgba(255, 255, 255, 0.34)',
        edge: 'rgba(255, 255, 255, 0)',
      });
      expect(light).toEqual(dark);
    });

    it('returns distinct modal palettes for dark and light themes', () => {
      const dark = getSkeletonPalette(true, 'modal');
      const light = getSkeletonPalette(false, 'modal');

      expect(dark.base).toBe('rgba(255, 255, 255, 0.08)');
      expect(dark.highlight).toBe('rgba(255, 255, 255, 0.18)');
      expect(light.base).toBe('rgba(15, 23, 42, 0.075)');
      expect(light.highlight).toBe('rgba(255, 255, 255, 0.65)');
      expect(dark.edge).toBe('rgba(255, 255, 255, 0)');
      expect(light.edge).toBe('rgba(255, 255, 255, 0)');
    });

    it('defaults to surface tone with dark/light palettes', () => {
      const dark = getSkeletonPalette(true);
      const light = getSkeletonPalette(false);

      expect(dark).toEqual(getSkeletonPalette(true, 'surface'));
      expect(light).toEqual(getSkeletonPalette(false, 'surface'));
      expect(dark.base).toBe('rgba(255, 255, 255, 0.08)');
      expect(light.base).toBe('rgba(15, 23, 42, 0.07)');
    });
  });

  describe('computeShimmerOffset', () => {
    it('starts completely off-left and ends completely off-right', () => {
      const width = 200;
      const bandWidth = 100;

      expect(computeShimmerOffset(0, width, bandWidth)).toBe(-100);
      expect(computeShimmerOffset(0.5, width, bandWidth)).toBe(100);
      expect(computeShimmerOffset(1, width, bandWidth)).toBe(300);
    });

    it('scales linearly with container width and band width', () => {
      expect(computeShimmerOffset(0.25, 160, 120)).toBe(-120 + 0.25 * 400);
      expect(computeShimmerOffset(0.75, 160, 120)).toBe(-120 + 0.75 * 400);
    });
  });
});

