export const SLIDE_DISSOLVE_HALF_SPAN = 0.85;

/**
 * Worklet-safe smoothstep parallel cross-dissolve driven by `BalanceSlider`'s
 * continuous `slideProgress`. At midpoint (0.50) both slides sit at ~0.37 opacity
 * so outgoing and incoming content overlap smoothly without dipping to empty.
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

