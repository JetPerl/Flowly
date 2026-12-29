import {
  SLIDE_DISSOLVE_HALF_SPAN,
  computeInterpolatedSlideHeight,
  computeSlideDissolveOpacity,
} from '@/screens/main/domain/slideTransitionMath';

describe('slideTransitionMath', () => {
  describe('computeSlideDissolveOpacity', () => {
    it('returns 1 when aligned with the active slide and 0 outside the half-span', () => {
      expect(computeSlideDissolveOpacity(0, 0)).toBe(1);
      expect(computeSlideDissolveOpacity(2, 2)).toBe(1);
      expect(computeSlideDissolveOpacity(SLIDE_DISSOLVE_HALF_SPAN, 0)).toBe(0);
      expect(computeSlideDissolveOpacity(1, 0)).toBe(0);
      expect(computeSlideDissolveOpacity(0, 1)).toBe(0);
    });

    it('cross-dissolves in parallel near midpoint without dipping to empty', () => {
      const outgoing = computeSlideDissolveOpacity(0.5, 0);
      const incoming = computeSlideDissolveOpacity(0.5, 1);
      expect(outgoing).toBeCloseTo(incoming, 6);
      expect(outgoing).toBeGreaterThan(0.3);
      expect(outgoing).toBeLessThan(0.45);

      const quarter = computeSlideDissolveOpacity(0.25, 0);
      expect(quarter).toBeGreaterThan(0.75);
      expect(quarter).toBeLessThan(0.85);
    });

    it('keeps identical adjacent slides at full opacity without fading or double-rendering', () => {
      const signatures = ['A', 'empty', 'empty', 'B'];

      for (const progress of [1.0, 1.25, 1.49]) {
        expect(computeSlideDissolveOpacity(progress, 0, signatures)).toBe(0);
        expect(computeSlideDissolveOpacity(progress, 1, signatures)).toBe(1);
        expect(computeSlideDissolveOpacity(progress, 2, signatures)).toBe(0);
        expect(computeSlideDissolveOpacity(progress, 3, signatures)).toBe(0);
      }

      for (const progress of [1.5, 1.75, 1.9999]) {
        expect(computeSlideDissolveOpacity(progress, 0, signatures)).toBe(0);
        expect(computeSlideDissolveOpacity(progress, 1, signatures)).toBe(0);
        expect(computeSlideDissolveOpacity(progress, 2, signatures)).toBe(1);
        expect(computeSlideDissolveOpacity(progress, 3, signatures)).toBe(0);
      }

      const midFirst = [
        computeSlideDissolveOpacity(0.5, 0, signatures),
        computeSlideDissolveOpacity(0.5, 1, signatures),
      ];
      expect(midFirst[0]).toBeCloseTo(midFirst[1], 6);
      expect(midFirst[0]).toBeGreaterThan(0.3);
      expect(midFirst[0]).toBeLessThan(0.45);

      const midLast = [
        computeSlideDissolveOpacity(2.5, 2, signatures),
        computeSlideDissolveOpacity(2.5, 3, signatures),
      ];
      expect(midLast[0]).toBeCloseTo(midLast[1], 6);
      expect(midLast[0]).toBeGreaterThan(0.3);
      expect(midLast[0]).toBeLessThan(0.45);

      expect(computeSlideDissolveOpacity(-0.2, 0, signatures)).toBe(1);
      expect(computeSlideDissolveOpacity(3.2, 3, signatures)).toBe(1);
    });
  });

  describe('computeInterpolatedSlideHeight', () => {
    it('interpolates smoothly between adjacent measured slide heights and clamps overscroll', () => {
      const heights = [360, 120, 280];

      expect(computeInterpolatedSlideHeight(0, heights, 3, 200)).toBe(360);
      expect(computeInterpolatedSlideHeight(-0.4, heights, 3, 200)).toBe(360);
      expect(computeInterpolatedSlideHeight(0.5, heights, 3, 200)).toBe(240);
      expect(computeInterpolatedSlideHeight(1, heights, 3, 200)).toBe(120);
      expect(computeInterpolatedSlideHeight(2, heights, 3, 200)).toBe(280);
      expect(computeInterpolatedSlideHeight(2.6, heights, 3, 200)).toBe(280);
    });

    it('falls back safely when heights are missing or slideCount is 0', () => {
      expect(computeInterpolatedSlideHeight(0, [], 0, 180)).toBe(180);
      expect(computeInterpolatedSlideHeight(0.5, [0, 0], 2, 180)).toBe(180);
      expect(computeInterpolatedSlideHeight(0.5, [300, 0], 2, 180)).toBe(300);
    });
  });
});

