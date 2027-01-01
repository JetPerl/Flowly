import {
  MOTION_BEZIER,
  MOTION_DURATION,
  MOTION_SPRING,
} from '@/shared/theme/motionTokens';

describe('shared/theme/motionTokens', () => {
  it('defines strictly increasing positive motion durations', () => {
    const ordered = [
      MOTION_DURATION.instant,
      MOTION_DURATION.fast,
      MOTION_DURATION.normal,
      MOTION_DURATION.collapse,
      MOTION_DURATION.standard,
      MOTION_DURATION.expand,
      MOTION_DURATION.emphasis,
      MOTION_DURATION.ambientTone,
    ];

    for (let i = 0; i < ordered.length; i += 1) {
      expect(ordered[i]).toBeGreaterThan(0);
      if (i > 0) {
        expect(ordered[i]).toBeGreaterThan(ordered[i - 1]);
      }
    }
  });

  it('defines valid cubic bezier control points', () => {
    for (const tuple of Object.values(MOTION_BEZIER)) {
      expect(tuple).toHaveLength(4);
      const [x1, , x2] = tuple;
      expect(x1).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(1);
      expect(x2).toBeGreaterThanOrEqual(0);
      expect(x2).toBeLessThanOrEqual(1);
    }
  });

  it('defines positive spring physics parameters', () => {
    for (const spring of Object.values(MOTION_SPRING)) {
      expect(spring.damping).toBeGreaterThan(0);
      expect(spring.stiffness).toBeGreaterThan(0);
      expect(spring.mass).toBeGreaterThan(0);
    }
  });
});

