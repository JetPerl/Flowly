import {
  CHART_SAMPLE_COUNT,
  buildMonotoneAreaPath,
  buildMonotoneSplinePath,
  buildVerticalBarPath,
  computeAmbientGlowPosition,
  computeBarScale,
  computeDonutArcAngles,
  computeMonotoneTangents,
  describeDonutArcPath,
  evaluateMonotoneSplineY,
  niceCeil,
  resampleValues,
} from '@/features/reports/domain/reportChartMath';

describe('reportChartMath', () => {
  describe('resampleValues', () => {
    it('handles empty and single-element arrays', () => {
      expect(resampleValues([], 5)).toEqual([0, 0, 0, 0, 0]);
      expect(resampleValues([42], 4)).toEqual([42, 42, 42, 42]);
    });

    it('upsamples and downsamples linearly preserving endpoints', () => {
      const up = resampleValues([0, 100], 5);
      expect(up).toEqual([0, 25, 50, 75, 100]);

      const down = resampleValues([0, 10, 20, 30, 40], 3);
      expect(down).toEqual([0, 20, 40]);

      expect(resampleValues([1, 2, 3])).toHaveLength(CHART_SAMPLE_COUNT);
    });
  });

  describe('monotone cubic spline', () => {
    const xs = [0, 20, 40, 60, 80, 100];
    const ys = [200, 180, 80, 80, 80, 20];

    it('keeps flat plateaus flat and prevents overshoot', () => {
      const tangents = computeMonotoneTangents(xs, ys);
      expect(tangents[2]).toBe(0);
      expect(tangents[3]).toBe(0);
      expect(tangents[4]).toBe(0);

      for (let x = 0; x <= 100; x += 2) {
        const y = evaluateMonotoneSplineY(xs, ys, tangents, x);
        expect(y).toBeGreaterThanOrEqual(20 - 1e-6);
        expect(y).toBeLessThanOrEqual(200 + 1e-6);
      }

      for (let x = 40; x <= 80; x += 4) {
        expect(evaluateMonotoneSplineY(xs, ys, tangents, x)).toBeCloseTo(80, 5);
      }
    });

    it('matches every control vertex and clamps out-of-range x', () => {
      const tangents = computeMonotoneTangents(xs, ys);
      for (let i = 0; i < xs.length; i += 1) {
        expect(evaluateMonotoneSplineY(xs, ys, tangents, xs[i])).toBeCloseTo(
          ys[i],
          6,
        );
      }
      expect(evaluateMonotoneSplineY(xs, ys, tangents, -50)).toBe(ys[0]);
      expect(evaluateMonotoneSplineY(xs, ys, tangents, 500)).toBe(ys[ys.length - 1]);
    });

    it('builds valid SVG line and closed area paths', () => {
      const tangents = computeMonotoneTangents(xs, ys);
      const linePath = buildMonotoneSplinePath(xs, ys, tangents);
      expect(linePath.startsWith('M 0.00 200.00')).toBe(true);
      expect(linePath.match(/ C /g)?.length).toBe(xs.length - 1);

      const areaPath = buildMonotoneAreaPath(xs, ys, 220, tangents);
      expect(areaPath.startsWith(linePath)).toBe(true);
      expect(areaPath.endsWith('L 100.00 220.00 L 0.00 220.00 Z')).toBe(true);
    });
  });

  describe('donut chart math', () => {
    it('returns full circle for a single positive segment and empty for invalid input', () => {
      expect(computeDonutArcAngles([], 110, 11, 6)).toEqual([]);
      expect(computeDonutArcAngles([{ key: 'a', amount: 0 }], 110, 11, 6)).toEqual([]);

      const single = computeDonutArcAngles([{ key: 'only', amount: 250 }], 110, 11, 6);
      expect(single).toEqual([
        {
          key: 'only',
          startAngle: -90,
          endAngle: 269.9,
          midAngle: 90,
          sweepAngle: 359.9,
        },
      ]);
    });

    it('computes cap-compensated non-overlapping gaps for multiple segments', () => {
      const radius = 112;
      const strokeWidth = 11;
      const visualGapPx = 6;
      const expectedTrimDeg = ((strokeWidth + visualGapPx) / (2 * Math.PI * radius)) * 360;

      const layouts = computeDonutArcAngles(
        [
          { key: 'a', amount: 50 },
          { key: 'b', amount: 30 },
          { key: 'c', amount: 20 },
        ],
        radius,
        strokeWidth,
        visualGapPx,
      );

      expect(layouts).toHaveLength(3);
      for (let i = 0; i < layouts.length; i += 1) {
        const curr = layouts[i];
        const next = layouts[(i + 1) % layouts.length];
        expect(curr.sweepAngle).toBeGreaterThan(0);
        const rawGap =
          i < layouts.length - 1
            ? next.startAngle - curr.endAngle
            : next.startAngle + 360 - curr.endAngle;
        expect(rawGap).toBeCloseTo(expectedTrimDeg, 4);
      }
    });

    it('preserves identical gaps for skewed slices with consecutive small segments', () => {
      const radius = 144;
      const strokeWidth = 12;
      const visualGapPx = 7;
      const expectedGapDeg =
        ((strokeWidth + visualGapPx) / (2 * Math.PI * radius)) * 360;

      const layouts = computeDonutArcAngles(
        [
          { key: 's1', amount: 9913 },
          { key: 's2', amount: 581 },
          { key: 's3', amount: 444 },
          { key: 's4', amount: 219 },
          { key: 's5', amount: 145 },
          { key: 's6', amount: 797 },
        ],
        radius,
        strokeWidth,
        visualGapPx,
      );

      expect(layouts).toHaveLength(6);
      for (let i = 0; i < layouts.length; i += 1) {
        const curr = layouts[i];
        const next = layouts[(i + 1) % layouts.length];
        expect(curr.sweepAngle).toBeGreaterThan(0);
        const gap =
          i < layouts.length - 1
            ? next.startAngle - curr.endAngle
            : next.startAngle + 360 - curr.endAngle;
        expect(gap).toBeCloseTo(expectedGapDeg, 4);
      }
    });

    it('clamps ultra-tiny slices to minSweepDeg while keeping gaps identical', () => {
      const radius = 112;
      const strokeWidth = 11;
      const visualGapPx = 6;
      const expectedGapDeg =
        ((strokeWidth + visualGapPx) / (2 * Math.PI * radius)) * 360;

      const layouts = computeDonutArcAngles(
        [
          { key: 'major', amount: 99.9 },
          { key: 'tiny1', amount: 0.05 },
          { key: 'tiny2', amount: 0.05 },
        ],
        radius,
        strokeWidth,
        visualGapPx,
      );

      expect(layouts).toHaveLength(3);
      const [major, tiny1, tiny2] = layouts;
      expect(tiny1.sweepAngle).toBeCloseTo(0.6, 5);
      expect(tiny2.sweepAngle).toBeCloseTo(0.6, 5);
      expect(major.sweepAngle + tiny1.sweepAngle + tiny2.sweepAngle).toBeCloseTo(
        360 - 3 * expectedGapDeg,
        4,
      );

      for (let i = 0; i < layouts.length; i += 1) {
        const curr = layouts[i];
        const next = layouts[(i + 1) % layouts.length];
        const gap =
          i < layouts.length - 1
            ? next.startAngle - curr.endAngle
            : next.startAngle + 360 - curr.endAngle;
        expect(gap).toBeCloseTo(expectedGapDeg, 4);
      }
    });

    it('describes SVG arcs, full-circle split, and collapses tiny sweeps', () => {
      expect(describeDonutArcPath(100, 100, 80, 0, 0)).toBe('');
      expect(describeDonutArcPath(100, 100, 80, 10, 10.04)).toBe('');

      const partial = describeDonutArcPath(100, 100, 80, -90, 0);
      expect(partial).toMatch(/^M 100\.00 20\.00 A 80 80 0 0 1 180\.00 100\.00$/);

      const large = describeDonutArcPath(100, 100, 80, -90, 180);
      expect(large).toContain('A 80 80 0 1 1');

      const full = describeDonutArcPath(100, 100, 80, -90, 269.9);
      expect(full.match(/ A /g)?.length).toBe(2);
    });

    it('computes ambient glow positions at cardinal angles', () => {
      const top = computeAmbientGlowPosition(100, 100, 100, -90, 0.5);
      expect(top.gx).toBeCloseTo(100, 5);
      expect(top.gy).toBeCloseTo(50, 5);

      const right = computeAmbientGlowPosition(100, 100, 100, 0, 0.42);
      expect(right.gx).toBeCloseTo(142, 5);
      expect(right.gy).toBeCloseTo(100, 5);

      const bottom = computeAmbientGlowPosition(100, 100, 100, 90, 0.5);
      expect(bottom.gx).toBeCloseTo(100, 5);
      expect(bottom.gy).toBeCloseTo(150, 5);
    });
  });

  describe('bar chart math', () => {
    it('rounds values up with niceCeil', () => {
      expect(niceCeil(0)).toBe(0);
      expect(niceCeil(-5)).toBe(0);
      expect(niceCeil(97.57)).toBe(100);
      expect(niceCeil(120)).toBe(120);
      expect(niceCeil(121)).toBe(150);
      expect(niceCeil(1320)).toBe(1500);
      expect(niceCeil(4800)).toBe(5000);
    });

    it('computes single-direction bar scale anchored at the bottom', () => {
      const scale = computeBarScale([40, 120, 95], false, 200, 12);
      expect(scale.maxPositive).toBe(150);
      expect(scale.maxNegative).toBe(0);
      expect(scale.zeroY).toBe(212);
      expect(scale.ticks).toHaveLength(8);
      expect(scale.ticks[0]).toEqual({ value: 150, y: 12, isZero: false });
      expect(scale.ticks[7]).toEqual({ value: 0, y: 212, isZero: true });
    });

    it('computes cashflow scale for mixed, positive-only, negative-only, and zero data', () => {
      const mixed = computeBarScale([120, -97.57], true, 200, 10);
      expect(mixed.maxPositive).toBe(150);
      expect(mixed.maxNegative).toBe(100);
      expect(mixed.zeroY).toBeCloseTo(10 + (150 / 250) * 200, 5);
      expect(mixed.ticks.some(t => t.isZero && Math.abs(t.y - mixed.zeroY) < 1e-6)).toBe(true);
      expect(mixed.ticks[0].value).toBe(150);
      expect(mixed.ticks[mixed.ticks.length - 1].value).toBe(-100);

      const posOnly = computeBarScale([100, 50], true, 200, 10);
      expect(posOnly.maxPositive).toBe(120);
      expect(posOnly.maxNegative).toBe(0);
      expect(posOnly.domainNeg).toBeCloseTo(24, 5);
      expect(posOnly.zeroY).toBeGreaterThan(150);

      const negOnly = computeBarScale([-80, -30], true, 200, 10);
      expect(negOnly.maxPositive).toBe(0);
      expect(negOnly.maxNegative).toBe(100);
      expect(negOnly.domainPos).toBeCloseTo(20, 5);
      expect(negOnly.zeroY).toBeLessThan(60);

      const allZero = computeBarScale([0, 0], true, 200, 10);
      expect(allZero.maxPositive).toBe(0);
      expect(allZero.maxNegative).toBe(0);
      expect(allZero.zeroY).toBe(110);
    });

    it('builds upward, downward, and collapsed bar paths', () => {
      expect(buildVerticalBarPath(10, 150, 20, 0, 4)).toBe('');
      expect(buildVerticalBarPath(10, 150, 20, 0.4, 4)).toBe('');
      expect(buildVerticalBarPath(10, 150, 0, 40, 4)).toBe('');

      const up = buildVerticalBarPath(10, 150, 20, 50, 4);
      expect(up.startsWith('M 10.00 150.00 L 10.00 104.00 Q 10.00 100.00 14.00 100.00')).toBe(true);
      expect(up.endsWith('L 30.00 150.00 Z')).toBe(true);

      const down = buildVerticalBarPath(10, 150, 20, -40, 4);
      expect(down.startsWith('M 10.00 150.00 L 30.00 150.00 L 30.00 186.00 Q 30.00 190.00 26.00 190.00')).toBe(true);
      expect(down.endsWith('Q 10.00 190.00 10.00 186.00 Z')).toBe(true);
    });
  });
});

