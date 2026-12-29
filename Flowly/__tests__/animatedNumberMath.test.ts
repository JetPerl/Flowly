import {
  ANIMATED_NUMBER_DURATION_MS,
  buildSlideAnimationResetKey,
  easeOutCubic,
  hasFractionalCents,
  interpolateAnimatedNumber,
  shouldAnimateNumberChange,
} from '../src/screens/main/domain/animatedNumberMath';

describe('animatedNumberMath', () => {
  describe('ANIMATED_NUMBER_DURATION_MS', () => {
    it('uses 520ms duration', () => {
      expect(ANIMATED_NUMBER_DURATION_MS).toBe(520);
    });
  });

  describe('easeOutCubic', () => {
    it('clamps below 0 and above 1', () => {
      expect(easeOutCubic(-0.5)).toBe(0);
      expect(easeOutCubic(0)).toBe(0);
      expect(easeOutCubic(1)).toBe(1);
      expect(easeOutCubic(1.5)).toBe(1);
    });

    it('matches cubic-out curve at midpoint', () => {
      expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
    });
  });

  describe('interpolateAnimatedNumber', () => {
    it('returns exact endpoints at boundaries', () => {
      expect(interpolateAnimatedNumber(100, 250, -0.2)).toBe(100);
      expect(interpolateAnimatedNumber(100, 250, 0)).toBe(100);
      expect(interpolateAnimatedNumber(100, 250, 1)).toBe(250);
      expect(interpolateAnimatedNumber(100, 250, 1.4)).toBe(250);
    });

    it('interpolates smoothly for both increases and decreases', () => {
      expect(interpolateAnimatedNumber(100, 200, 0.5)).toBeCloseTo(187.5, 6);
      expect(interpolateAnimatedNumber(200, 100, 0.5)).toBeCloseTo(112.5, 6);
    });
  });

  describe('shouldAnimateNumberChange', () => {
    it('returns false when either value is null or non-finite', () => {
      expect(shouldAnimateNumberChange(null, 100, 'a', 'a')).toBe(false);
      expect(shouldAnimateNumberChange(100, null, 'a', 'a')).toBe(false);
      expect(shouldAnimateNumberChange(null, null, 'a', 'a')).toBe(false);
      expect(shouldAnimateNumberChange(Number.NaN, 100, 'a', 'a')).toBe(false);
      expect(shouldAnimateNumberChange(100, Number.POSITIVE_INFINITY, 'a', 'a')).toBe(false);
    });

    it('returns false when reset key changes', () => {
      expect(shouldAnimateNumberChange(100, 200, 'acc:USD', 'acc:EUR')).toBe(false);
      expect(shouldAnimateNumberChange(100, 200, 'all:USD', 'acc1:USD')).toBe(false);
    });

    it('returns false for sub-cent changes', () => {
      expect(shouldAnimateNumberChange(100, 100, 'a', 'a')).toBe(false);
      expect(shouldAnimateNumberChange(100, 100.004, 'a', 'a')).toBe(false);
    });

    it('returns true for meaningful changes with the same reset key', () => {
      expect(shouldAnimateNumberChange(100, 100.01, 'a', 'a')).toBe(true);
      expect(shouldAnimateNumberChange(100, 150.25, 'a', 'a')).toBe(true);
      expect(shouldAnimateNumberChange(150.25, 0, 'a', 'a')).toBe(true);
      expect(shouldAnimateNumberChange(0, 50, undefined, undefined)).toBe(true);
    });
  });

  describe('hasFractionalCents', () => {
    it('returns false for whole numbers and sub-cent noise', () => {
      expect(hasFractionalCents(0)).toBe(false);
      expect(hasFractionalCents(120)).toBe(false);
      expect(hasFractionalCents(-45)).toBe(false);
      expect(hasFractionalCents(120.004)).toBe(false);
    });

    it('returns true when fractional cents are present', () => {
      expect(hasFractionalCents(120.5)).toBe(true);
      expect(hasFractionalCents(-45.01)).toBe(true);
      expect(hasFractionalCents(0.005)).toBe(true);
    });
  });

  describe('buildSlideAnimationResetKey', () => {
    it('changes key when exchange rates finish loading to suppress spurious startup animation', () => {
      const beforeRates = buildSlideAnimationResetKey('all', 'BYN', false);
      const afterRates = buildSlideAnimationResetKey('all', 'BYN', true);
      const afterRatesAgain = buildSlideAnimationResetKey('all', 'BYN', true);

      expect(beforeRates).not.toBe(afterRates);
      expect(afterRates).toBe(afterRatesAgain);
      expect(
        shouldAnimateNumberChange(100, 125.5, beforeRates, afterRates),
      ).toBe(false);
      expect(
        shouldAnimateNumberChange(125.5, 150, afterRates, afterRatesAgain),
      ).toBe(true);
    });
  });
});
