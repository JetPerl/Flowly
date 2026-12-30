export const SLIDE_DISSOLVE_HALF_SPAN = 0.54;
export const SLIDE_DISSOLVE_SHIFT_PX = 14;

/**
 * Worklet-safe smoothstep sequential cross-dissolve driven by `BalanceSlider`'s
 * continuous `slideProgress`. Tightening the half-span to 0.54 keeps outgoing
 * and incoming text from overlapping at midpoint (opacity ~0.016 at 0.5) while
 * staying responsive during slow drags.
 */
export function computeSlideDissolveOpacity(
  slideProgress: number,
  slideIndex: number,
  contentSignatures?: readonly string[],
): number {
  'worklet';

  let effectiveProgress = slideProgress;
  if (contentSignatures && contentSignatures.length > 0) {
    const maxIndex = contentSignatures.length - 1;
    const clamped = Math.max(0, Math.min(slideProgress, maxIndex));
    effectiveProgress = clamped;

    const lo = Math.floor(clamped);
    const hi = Math.min(lo + 1, maxIndex);
    if (lo !== hi && contentSignatures[lo] === contentSignatures[hi]) {
      const winner = clamped - lo < 0.5 ? lo : hi;
      return slideIndex === winner ? 1 : 0;
    }
  }

  const dist = Math.abs(effectiveProgress - slideIndex);
  if (dist <= 0) return 1;
  if (dist >= SLIDE_DISSOLVE_HALF_SPAN) return 0;

  const t = 1 - dist / SLIDE_DISSOLVE_HALF_SPAN;
  return t * t * (3 - 2 * t);
}

/**
 * Worklet-safe directional horizontal glide paired with `computeSlideDissolveOpacity`.
 * Dragging left (0 -> 1) slides outgoing slide 0 toward `-shiftPx` and incoming
 * slide 1 from `+shiftPx` toward `0`.
 */
export function computeSlideDissolveTranslateX(
  slideProgress: number,
  slideIndex: number,
  shiftPx: number = SLIDE_DISSOLVE_SHIFT_PX,
  contentSignatures?: readonly string[],
): number {
  'worklet';

  if (shiftPx === 0) return 0;

  let effectiveProgress = slideProgress;
  if (contentSignatures && contentSignatures.length > 0) {
    const maxIndex = contentSignatures.length - 1;
    const clamped = Math.max(0, Math.min(slideProgress, maxIndex));
    effectiveProgress = clamped;

    const lo = Math.floor(clamped);
    const hi = Math.min(lo + 1, maxIndex);
    if (lo !== hi && contentSignatures[lo] === contentSignatures[hi]) {
      return 0;
    }
  }

  const signedDist = slideIndex - effectiveProgress;
  const normalized = Math.max(-1, Math.min(1, signedDist / SLIDE_DISSOLVE_HALF_SPAN));
  return normalized * shiftPx;
}

/**
 * Worklet-safe smoothstep height interpolation between adjacent slides so the
 * Operations card expands/contracts continuously right with the user's finger.
 */
export function computeInterpolatedSlideHeight(
  slideProgress: number,
  heights: readonly number[],
  slideCount: number,
  fallbackHeight: number,
): number {
  'worklet';

  if (slideCount <= 0) return fallbackHeight;
  const maxIndex = slideCount - 1;
  const clamped = Math.max(0, Math.min(slideProgress, maxIndex));
  const lo = Math.floor(clamped);
  const hi = Math.min(lo + 1, maxIndex);
  const frac = clamped - lo;

  const rawLo = heights[lo];
  const rawHi = heights[hi];
  const hLo = rawLo > 0 ? rawLo : fallbackHeight;
  const hHi = rawHi > 0 ? rawHi : hLo;

  const eased = frac * frac * (3 - 2 * frac);
  return hLo + (hHi - hLo) * eased;
}

