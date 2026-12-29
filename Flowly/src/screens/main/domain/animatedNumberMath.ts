export const ANIMATED_NUMBER_DURATION_MS = 520;

const NUMBER_EPSILON = 0.005;

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

export function interpolateAnimatedNumber(
  from: number,
  to: number,
  progress: number,
): number {
  if (progress <= 0) {
    return from;
  }
  if (progress >= 1) {
    return to;
  }
  return from + (to - from) * easeOutCubic(progress);
}

export function shouldAnimateNumberChange(
  prev: number | null,
  next: number | null,
  prevResetKey?: string,
  nextResetKey?: string,
): boolean {
  if (prev === null || next === null) {
    return false;
  }
  if (!Number.isFinite(prev) || !Number.isFinite(next)) {
    return false;
  }
  if (prevResetKey !== nextResetKey) {
    return false;
  }
  return Math.abs(next - prev) >= NUMBER_EPSILON;
}

export function hasFractionalCents(value: number): boolean {
  const abs = Math.abs(value);
  return Math.abs(abs - Math.round(abs)) >= NUMBER_EPSILON;
}

export function buildSlideAnimationResetKey(
  slideKey: string,
  currency: string,
  hasRatesLoaded: boolean,
): string {
  return `${slideKey}:${currency}:${hasRatesLoaded ? 'r1' : 'r0'}`;
}

