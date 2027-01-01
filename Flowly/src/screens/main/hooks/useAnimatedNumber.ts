import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Easing,
  cancelAnimation,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  ANIMATED_NUMBER_DURATION_MS,
  shouldAnimateNumberChange,
} from '../domain/animatedNumberMath';

/**
 * Animates numeric values on the Reanimated UI thread with display-level
 * quantization so React only re-renders leaf `<Text>` nodes when visible digits change.
 *
 * - `isActive === false` defers animation (preserving the prior displayed value so the
 *   roll plays visibly when returning to the screen).
 * - `animate === false` (while `isActive === true`) snaps immediately (e.g. off-screen slides).
 */
export function useAnimatedNumber(
  target: number | null,
  resetKey?: string,
  durationMs: number = ANIMATED_NUMBER_DURATION_MS,
  isActive: boolean = true,
  quantizeStep: number = 0.01,
  animate: boolean = true,
): number | null {
  const reducedMotion = Boolean(useReducedMotion());
  const safeStep =
    Number.isFinite(quantizeStep) && quantizeStep > 0 ? quantizeStep : 0.01;

  const [displayed, setDisplayed] = useState<number | null>(target);
  const displayedRef = useRef<number | null>(target);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  const animatedSV = useSharedValue<number>(
    target !== null && Number.isFinite(target) ? target : 0,
  );
  const isActiveSV = useSharedValue(isActive ? 1 : 0);
  const stepSV = useSharedValue(safeStep);
  const lastEmittedSV = useSharedValue<number>(
    target !== null && Number.isFinite(target)
      ? Math.round(target / safeStep) * safeStep
      : Number.NaN,
  );

  useEffect(() => {
    isActiveSV.value = isActive ? 1 : 0;
  }, [isActive, isActiveSV]);

  useEffect(() => {
    stepSV.value = safeStep;
  }, [safeStep, stepSV]);

  useEffect(() => {
    return () => {
      cancelAnimation(animatedSV);
    };
  }, [animatedSV]);

  const commitValue = useCallback((nextValue: number) => {
    displayedRef.current = nextValue;
    setDisplayed(prev => (prev === nextValue ? prev : nextValue));
  }, []);

  useAnimatedReaction(
    () => {
      if (isActiveSV.value < 0.5) return Number.NaN;
      const step = stepSV.value;
      return Math.round(animatedSV.value / step) * step;
    },
    (quantized, prevQuantized) => {
      if (!Number.isFinite(quantized)) return;
      if (quantized === prevQuantized || quantized === lastEmittedSV.value) {
        return;
      }
      lastEmittedSV.value = quantized;
      scheduleOnRN(commitValue, quantized);
    },
    [commitValue],
  );

  useEffect(() => {
    const from = displayedRef.current;
    const prevResetKey = prevResetKeyRef.current;

    if (
      reducedMotion ||
      !animate ||
      durationMs <= 0 ||
      !shouldAnimateNumberChange(from, target, prevResetKey, resetKey) ||
      from === null ||
      target === null
    ) {
      cancelAnimation(animatedSV);
      prevResetKeyRef.current = resetKey;
      displayedRef.current = target;
      const nextNum = target !== null && Number.isFinite(target) ? target : 0;
      animatedSV.value = nextNum;
      lastEmittedSV.value =
        target !== null && Number.isFinite(target)
          ? Math.round(target / safeStep) * safeStep
          : Number.NaN;
      setDisplayed(prev => (prev === target ? prev : target));
      return;
    }

    // Defer animation while screen is unfocused (e.g. transaction modal closing)
    // so the full tween plays visibly once the user returns to the main screen.
    if (!isActive) {
      return;
    }

    prevResetKeyRef.current = resetKey;
    animatedSV.value = from;
    lastEmittedSV.value = Math.round(from / safeStep) * safeStep;
    animatedSV.value = withTiming(
      target,
      {
        duration: durationMs,
        easing: Easing.out(Easing.cubic),
      },
      finished => {
        if (finished) {
          lastEmittedSV.value = target;
          scheduleOnRN(commitValue, target);
        }
      },
    );
  }, [
    animate,
    animatedSV,
    commitValue,
    durationMs,
    isActive,
    lastEmittedSV,
    reducedMotion,
    resetKey,
    safeStep,
    target,
  ]);

  return displayed;
}
