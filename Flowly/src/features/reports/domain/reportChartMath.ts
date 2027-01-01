export const CHART_SAMPLE_COUNT = 72;

/**
 * Linearly resamples a numeric series to a fixed number of samples so two
 * datasets with different lengths can morph smoothly without topology jumps.
 */
export function resampleValues(
  values: readonly number[],
  targetCount: number = CHART_SAMPLE_COUNT,
): number[] {
  const safeCount = Math.max(2, Math.trunc(targetCount));
  if (values.length === 0) {
    return Array.from({ length: safeCount }, () => 0);
  }
  if (values.length === 1) {
    const only = Number.isFinite(values[0]) ? values[0] : 0;
    return Array.from({ length: safeCount }, () => only);
  }
  if (values.length === safeCount) {
    return values.map(v => (Number.isFinite(v) ? v : 0));
  }

  const lastIdx = values.length - 1;
  const out: number[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const pos = (i / (safeCount - 1)) * lastIdx;
    const lo = Math.floor(pos);
    const hi = Math.min(lastIdx, lo + 1);
    const t = pos - lo;
    const vLo = Number.isFinite(values[lo]) ? values[lo] : 0;
    const vHi = Number.isFinite(values[hi]) ? values[hi] : 0;
    out.push(vLo + (vHi - vLo) * t);
  }
  return out;
}

/**
 * Worklet-safe Fritsch–Carlson monotone cubic Hermite tangents (equivalent to
 * `d3.curveMonotoneX`). Flat plateaus stay perfectly flat and cumulative curves
 * never overshoot above their maximum or dip below their previous value.
 */
export function computeMonotoneTangents(
  xs: readonly number[],
  ys: readonly number[],
): number[] {
  'worklet';

  const n = Math.min(xs.length, ys.length);
  if (n === 0) return [];
  if (n === 1) return [0];

  const slopes: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    const dx = xs[i + 1] - xs[i];
    slopes[i] = Math.abs(dx) > 1e-9 ? (ys[i + 1] - ys[i]) / dx : 0;
  }

  const tangents: number[] = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    const sPrev = slopes[i - 1];
    const sNext = slopes[i];
    if (sPrev * sNext <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (sPrev + sNext) * 0.5;
    }
  }

  for (let i = 0; i < n - 1; i += 1) {
    const s = slopes[i];
    if (Math.abs(s) <= 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = tangents[i] / s;
    const b = tangents[i + 1] / s;
    const magSq = a * a + b * b;
    if (magSq > 9) {
      const scale = 3 / Math.sqrt(magSq);
      tangents[i] = scale * a * s;
      tangents[i + 1] = scale * b * s;
    }
  }

  return tangents;
}

/**
 * Worklet-safe SVG cubic Bézier path string using monotone Hermite tangents.
 * Control points are trisected uniformly in `x`, making `x(t)` linear in `t`
 * so `evaluateMonotoneSplineY` solves `Y` in O(1) closed form.
 */
export function buildMonotoneSplinePath(
  xs: readonly number[],
  ys: readonly number[],
  tangents?: readonly number[],
): string {
  'worklet';

  const n = Math.min(xs.length, ys.length);
  if (n === 0) return '';
  if (n === 1) {
    return `M ${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`;
  }

  const m =
    tangents && tangents.length >= n
      ? tangents
      : computeMonotoneTangents(xs, ys);

  let d = `M ${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const x0 = xs[i];
    const y0 = ys[i];
    const x1 = xs[i + 1];
    const y1 = ys[i + 1];
    const thirdDx = (x1 - x0) / 3;
    const cp1x = x0 + thirdDx;
    const cp1y = y0 + m[i] * thirdDx;
    const cp2x = x1 - thirdDx;
    const cp2y = y1 - m[i + 1] * thirdDx;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return d;
}

/**
 * Worklet-safe closed SVG area path extending the monotone spline down to `baselineY`.
 */
export function buildMonotoneAreaPath(
  xs: readonly number[],
  ys: readonly number[],
  baselineY: number,
  tangents?: readonly number[],
): string {
  'worklet';

  const n = Math.min(xs.length, ys.length);
  if (n === 0) return '';
  const line = buildMonotoneSplinePath(xs, ys, tangents);
  return `${line} L ${xs[n - 1].toFixed(2)} ${baselineY.toFixed(2)} L ${xs[0].toFixed(2)} ${baselineY.toFixed(2)} Z`;
}

/**
 * Worklet-safe O(1) curve evaluation matching `buildMonotoneSplinePath`.
 * Because `cp1x = x0 + dx/3` and `cp2x = x1 - dx/3`, `t = (targetX - x0) / dx`
 * is exact without root-finding, eliminating cursor jitter at 120fps.
 */
export function evaluateMonotoneSplineY(
  xs: readonly number[],
  ys: readonly number[],
  tangents: readonly number[],
  targetX: number,
): number {
  'worklet';

  const n = Math.min(xs.length, ys.length);
  if (n === 0) return 0;
  if (n === 1) return ys[0];
  if (targetX <= xs[0]) return ys[0];
  if (targetX >= xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= targetX) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const x0 = xs[lo];
  const x1 = xs[hi];
  const dx = x1 - x0;
  if (Math.abs(dx) <= 1e-9) return ys[lo];

  const t = (targetX - x0) / dx;
  const oneMinusT = 1 - t;
  const y0 = ys[lo];
  const y1 = ys[hi];
  const m0 = tangents[lo] ?? 0;
  const m1 = tangents[hi] ?? 0;
  const thirdDx = dx / 3;
  const cp1y = y0 + m0 * thirdDx;
  const cp2y = y1 - m1 * thirdDx;

  return (
    oneMinusT * oneMinusT * oneMinusT * y0 +
    3 * oneMinusT * oneMinusT * t * cp1y +
    3 * oneMinusT * t * t * cp2y +
    t * t * t * y1
  );
}

export interface DonutArcLayout {
  key: string;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  sweepAngle: number;
}

/**
 * Computes clockwise arc angles (starting at -90°, 12 o'clock) with
 * stroke-cap-compensated visual gaps so round linecaps never overlap neighbors.
 */
export function computeDonutArcAngles(
  segments: readonly { key: string; amount: number }[],
  radius: number,
  strokeWidth: number,
  visualGapPx: number = 6,
): DonutArcLayout[] {
  const valid = segments.map(seg => ({
    key: seg.key,
    amount: Number.isFinite(seg.amount) ? Math.max(0, seg.amount) : 0,
  }));
  const positive = valid.filter(seg => seg.amount > 0);
  if (positive.length === 0) return [];

  if (positive.length === 1) {
    return [
      {
        key: positive[0].key,
        startAngle: -90,
        endAngle: 269.9,
        midAngle: 90,
        sweepAngle: 359.9,
      },
    ];
  }

  const n = positive.length;
  const circumference = 2 * Math.PI * Math.max(1, radius);
  const idealGapDeg = ((strokeWidth + Math.max(0, visualGapPx)) / circumference) * 360;
  const gapDeg = Math.min(idealGapDeg, (360 * 0.72) / n);
  const availableDeg = Math.max(0, 360 - n * gapDeg);
  const minSweepDeg = Math.min(0.6, availableDeg / (n * 2));

  const sweeps: number[] = new Array(n).fill(0);
  const locked: boolean[] = new Array(n).fill(false);
  let remainingDeg = availableDeg;
  let freeAmount = positive.reduce((sum, seg) => sum + seg.amount, 0);

  let changed = true;
  while (changed && freeAmount > 0 && remainingDeg > 0) {
    changed = false;
    for (let i = 0; i < n; i += 1) {
      if (locked[i]) continue;
      const share = (positive[i].amount / freeAmount) * remainingDeg;
      if (share < minSweepDeg) {
        locked[i] = true;
        sweeps[i] = minSweepDeg;
        remainingDeg -= minSweepDeg;
        freeAmount -= positive[i].amount;
        changed = true;
      }
    }
  }

  for (let i = 0; i < n; i += 1) {
    if (locked[i]) continue;
    sweeps[i] =
      freeAmount > 0 ? (positive[i].amount / freeAmount) * remainingDeg : 0;
  }

  const layouts: DonutArcLayout[] = [];
  let cursor = -90 + gapDeg * 0.5;
  for (let i = 0; i < n; i += 1) {
    const sweepAngle = Math.max(0, sweeps[i]);
    const startAngle = cursor;
    const endAngle = startAngle + sweepAngle;
    const midAngle = startAngle + sweepAngle * 0.5;

    layouts.push({
      key: positive[i].key,
      startAngle,
      endAngle,
      midAngle,
      sweepAngle,
    });
    cursor = endAngle + gapDeg;
  }

  return layouts;
}

/**
 * Worklet-safe SVG arc path builder for donut chart slices.
 * Handles full circles via two 180° half-arcs and collapses tiny sweeps to ''.
 */
export function describeDonutArcPath(
  cx: number,
  cy: number,
  radius: number,
  startAngleDeg: number,
  endAngleDeg: number,
): string {
  'worklet';

  const sweep = endAngleDeg - startAngleDeg;
  if (!Number.isFinite(sweep) || sweep <= 0.05 || radius <= 0) {
    return '';
  }

  const startRad = (startAngleDeg * Math.PI) / 180;
  const sx = cx + radius * Math.cos(startRad);
  const sy = cy + radius * Math.sin(startRad);

  if (sweep >= 359.5) {
    const midRad = ((startAngleDeg + 180) * Math.PI) / 180;
    const mx = cx + radius * Math.cos(midRad);
    const my = cy + radius * Math.sin(midRad);
    return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius} ${radius} 0 1 1 ${mx.toFixed(2)} ${my.toFixed(2)} A ${radius} ${radius} 0 1 1 ${sx.toFixed(2)} ${sy.toFixed(2)}`;
  }

  const endRad = (endAngleDeg * Math.PI) / 180;
  const ex = cx + radius * Math.cos(endRad);
  const ey = cy + radius * Math.sin(endRad);
  const largeArc = sweep > 180 ? '1' : '0';
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

/**
 * Computes the center of a soft ambient glow blob shifted from the ring center
 * toward a slice's midpoint angle.
 */
export function computeAmbientGlowPosition(
  cx: number,
  cy: number,
  radius: number,
  midAngleDeg: number,
  radialFactor: number = 0.42,
): { gx: number; gy: number } {
  'worklet';

  const rad = (midAngleDeg * Math.PI) / 180;
  const offset = radius * radialFactor;
  return {
    gx: cx + offset * Math.cos(rad),
    gy: cy + offset * Math.sin(rad),
  };
}

export interface BarScaleTick {
  value: number;
  y: number;
  isZero: boolean;
}

export interface BarScaleLayout {
  maxPositive: number;
  maxNegative: number;
  domainPos: number;
  domainNeg: number;
  zeroY: number;
  ticks: BarScaleTick[];
}

const NICE_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * Rounds a positive value up to the nearest visually pleasing axis bound
 * (1 / 1.2 / 1.5 / 2 / 2.5 / 3 / 4 / 5 / 6 / 8 / 10 × 10^n).
 */
export function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const exp = Math.floor(Math.log10(value));
  const base = Math.pow(10, exp);
  const norm = value / base;
  for (let i = 0; i < NICE_STEPS.length; i += 1) {
    if (NICE_STEPS[i] >= norm - 1e-9) {
      return NICE_STEPS[i] * base;
    }
  }
  return 10 * base;
}

/**
 * Computes nice Y-axis bounds, zero-baseline coordinate, and synchronized
 * horizontal grid ticks for single-direction and signed cashflow bar charts.
 */
export function computeBarScale(
  values: readonly number[],
  isCashflow: boolean,
  plotHeight: number,
  padTop: number,
): BarScaleLayout {
  const safePlotH = Math.max(1, plotHeight);
  let rawPos = 0;
  let rawNeg = 0;

  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    if (v > rawPos) rawPos = v;
    if (isCashflow && v < 0 && Math.abs(v) > rawNeg) {
      rawNeg = Math.abs(v);
    }
  }

  if (!isCashflow) {
    const maxPositive = rawPos > 0 ? niceCeil(rawPos * 1.02) : 0;
    const domainPos = maxPositive > 0 ? maxPositive : 1;
    const zeroY = padTop + safePlotH;
    const ticks: BarScaleTick[] = [];
    const divisions = 7;
    for (let idx = 0; idx <= divisions; idx += 1) {
      ticks.push({
        value: maxPositive * (1 - idx / divisions),
        y: padTop + (safePlotH / divisions) * idx,
        isZero: idx === divisions,
      });
    }
    return {
      maxPositive,
      maxNegative: 0,
      domainPos,
      domainNeg: 0,
      zeroY,
      ticks,
    };
  }

  const maxPositive = rawPos > 0 ? niceCeil(rawPos * 1.02) : 0;
  const maxNegative = rawNeg > 0 ? niceCeil(rawNeg * 1.02) : 0;

  let domainPos: number;
  let domainNeg: number;
  if (maxPositive === 0 && maxNegative === 0) {
    domainPos = 1;
    domainNeg = 1;
  } else if (maxNegative === 0) {
    domainPos = maxPositive;
    domainNeg = maxPositive * 0.2;
  } else if (maxPositive === 0) {
    domainPos = maxNegative * 0.2;
    domainNeg = maxNegative;
  } else {
    domainPos = maxPositive;
    domainNeg = maxNegative;
  }

  const zeroY = padTop + (domainPos / (domainPos + domainNeg)) * safePlotH;
  const ticks: BarScaleTick[] = [];

  const posSpan = zeroY - padTop;
  const posDivs = Math.max(1, Math.round(posSpan / 36));
  for (let i = 0; i < posDivs; i += 1) {
    const ratio = 1 - i / posDivs;
    ticks.push({
      value: maxPositive * ratio,
      y: padTop + posSpan * (i / posDivs),
      isZero: false,
    });
  }

  ticks.push({ value: 0, y: zeroY, isZero: true });

  const negSpan = padTop + safePlotH - zeroY;
  const negDivs = Math.max(1, Math.round(negSpan / 36));
  for (let i = 1; i <= negDivs; i += 1) {
    const ratio = i / negDivs;
    ticks.push({
      value: -maxNegative * ratio,
      y: zeroY + negSpan * ratio,
      isZero: false,
    });
  }

  return {
    maxPositive,
    maxNegative,
    domainPos,
    domainNeg,
    zeroY,
    ticks,
  };
}

/**
 * Worklet-safe SVG path builder for vertical bars anchored at `zeroY`.
 * Positive `signedHeight` grows upward (top corners rounded);
 * negative `signedHeight` grows downward (bottom corners rounded).
 */
export function buildVerticalBarPath(
  x: number,
  zeroY: number,
  width: number,
  signedHeight: number,
  radius: number,
): string {
  'worklet';

  const absH = Math.abs(signedHeight);
  if (!Number.isFinite(absH) || absH <= 0.5 || width <= 0) {
    return '';
  }

  const r = Math.min(Math.max(0, radius), width * 0.5, absH);
  const right = x + width;

  if (signedHeight > 0) {
    const y = zeroY - absH;
    return `M ${x.toFixed(2)} ${zeroY.toFixed(2)} L ${x.toFixed(2)} ${(y + r).toFixed(2)} Q ${x.toFixed(2)} ${y.toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)} L ${(right - r).toFixed(2)} ${y.toFixed(2)} Q ${right.toFixed(2)} ${y.toFixed(2)} ${right.toFixed(2)} ${(y + r).toFixed(2)} L ${right.toFixed(2)} ${zeroY.toFixed(2)} Z`;
  }

  const bottom = zeroY + absH;
  return `M ${x.toFixed(2)} ${zeroY.toFixed(2)} L ${right.toFixed(2)} ${zeroY.toFixed(2)} L ${right.toFixed(2)} ${(bottom - r).toFixed(2)} Q ${right.toFixed(2)} ${bottom.toFixed(2)} ${(right - r).toFixed(2)} ${bottom.toFixed(2)} L ${(x + r).toFixed(2)} ${bottom.toFixed(2)} Q ${x.toFixed(2)} ${bottom.toFixed(2)} ${x.toFixed(2)} ${(bottom - r).toFixed(2)} Z`;
}

/**
 * Worklet-safe SVG path builder for a vertical segment inside a stacked bar.
 * Non-top segments overlap upward by 0.4px to prevent hairline anti-aliasing seams.
 */
export function buildStackedSegmentPath(
  x: number,
  yBottom: number,
  width: number,
  height: number,
  topRadius: number,
): string {
  'worklet';

  if (!Number.isFinite(height) || height <= 0.25 || width <= 0) {
    return '';
  }

  if (topRadius > 0) {
    return buildVerticalBarPath(x, yBottom, width, height, topRadius);
  }

  const yTop = yBottom - height - 0.4;
  const right = x + width;
  return `M ${x.toFixed(2)} ${yBottom.toFixed(2)} L ${x.toFixed(2)} ${yTop.toFixed(2)} L ${right.toFixed(2)} ${yTop.toFixed(2)} L ${right.toFixed(2)} ${yBottom.toFixed(2)} Z`;
}

