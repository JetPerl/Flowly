import { useEffect, useRef, useState } from 'react';
import {
  ANIMATED_NUMBER_DURATION_MS,
  interpolateAnimatedNumber,
  shouldAnimateNumberChange,
} from '../domain/animatedNumberMath';

export function useAnimatedNumber(
  target: number | null,
  resetKey?: string,
  durationMs: number = ANIMATED_NUMBER_DURATION_MS,
  isActive: boolean = true,
): number | null {
  const [displayed, setDisplayed] = useState<number | null>(target);
  const displayedRef = useRef<number | null>(target);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const from = displayedRef.current;
    const prevResetKey = prevResetKeyRef.current;

    if (
      durationMs <= 0 ||
      !shouldAnimateNumberChange(from, target, prevResetKey, resetKey) ||
      from === null ||
      target === null
    ) {
      prevResetKeyRef.current = resetKey;
      displayedRef.current = target;
      setDisplayed(target);
      return undefined;
    }

    // Defer animation while screen is unfocused (e.g. transaction modal closing)
    // so the full tween plays visibly once the user returns to the main screen.
    if (!isActive) {
      return undefined;
    }

    prevResetKeyRef.current = resetKey;
    let startTime: number | null = null;

    const step = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const progress = (timestamp - startTime) / durationMs;

      if (progress >= 1) {
        rafRef.current = null;
        displayedRef.current = target;
        setDisplayed(target);
        return;
      }

      const nextValue = interpolateAnimatedNumber(from, target, progress);
      displayedRef.current = nextValue;
      setDisplayed(nextValue);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, resetKey, durationMs, isActive]);

  return displayed;
}

