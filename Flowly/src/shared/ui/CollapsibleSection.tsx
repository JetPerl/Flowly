import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  MOTION_CSS_EASING,
  MOTION_DURATION,
  MOTION_EASING,
} from '@/shared/theme';

export const COLLAPSIBLE_EXPAND_DURATION_MS = MOTION_DURATION.expand;
export const COLLAPSIBLE_COLLAPSE_DURATION_MS = MOTION_DURATION.collapse;
export const COLLAPSIBLE_RESIZE_DURATION_MS = MOTION_DURATION.normal;
export const COLLAPSIBLE_EASING = MOTION_EASING.standard;

export interface CollapsibleSectionProps {
  expanded: boolean;
  /** Defer mounting children until expanded for the first time. */
  lazy?: boolean;
  /** Unmount lazy children after the collapse animation finishes. */
  unmountOnCollapse?: boolean;
  /** Snap open/closed state immediately without animating when this key changes. */
  resetKey?: string | number;
  expandDurationMs?: number;
  collapseDurationMs?: number;
  resizeDurationMs?: number;
  /** Vertical slide offset applied to the INNER content (never the clipping outer view). */
  contentSlidePx?: number;
  /** Optional hairline divider rendered at the top of the expanded block and faded smoothly. */
  topDividerColor?: string;
  topDividerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = memo(
  function CollapsibleSectionInner({
    expanded,
    lazy = false,
    unmountOnCollapse = false,
    resetKey,
    expandDurationMs = COLLAPSIBLE_EXPAND_DURATION_MS,
    collapseDurationMs = COLLAPSIBLE_COLLAPSE_DURATION_MS,
    resizeDurationMs = COLLAPSIBLE_RESIZE_DURATION_MS,
    contentSlidePx = 8,
    topDividerColor,
    topDividerStyle,
    style,
    contentStyle,
    children,
  }) {
    const reducedMotion = Boolean(useReducedMotion());
    const shouldLazyUnmount = lazy && unmountOnCollapse;

    const [mounted, setMounted] = useState(!lazy || expanded);
    const [hasMeasured, setHasMeasured] = useState(false);

    const expandedRef = useRef(expanded);
    expandedRef.current = expanded;
    const measuredHeightRef = useRef(0);
    const hasMeasuredRef = useRef(false);
    const pendingExpandRef = useRef(false);
    const toggleGenRef = useRef(0);
    const prevResetKeyRef = useRef(resetKey);

    const heightSV = useSharedValue(0);
    const progressSV = useSharedValue(expanded ? 1 : 0);
    const hasMeasuredSV = useSharedValue(false);
    const initialExpandedSV = useSharedValue(expanded);
    const initialExpandedRef = useRef(expanded);

    useEffect(() => {
      return () => {
        cancelAnimation(heightSV);
        cancelAnimation(progressSV);
      };
    }, [heightSV, progressSV]);

    const handleCollapseComplete = useCallback((gen: number) => {
      if (gen !== toggleGenRef.current || expandedRef.current) return;
      measuredHeightRef.current = 0;
      hasMeasuredRef.current = false;
      hasMeasuredSV.value = false;
      initialExpandedSV.value = false;
      initialExpandedRef.current = false;
      setHasMeasured(false);
      setMounted(false);
    }, [hasMeasuredSV, initialExpandedSV]);

    useEffect(() => {
      const effectiveExpandMs = reducedMotion ? 0 : expandDurationMs;
      const effectiveCollapseMs = reducedMotion ? 0 : collapseDurationMs;

      if (prevResetKeyRef.current !== resetKey) {
        prevResetKeyRef.current = resetKey;
        toggleGenRef.current += 1;
        cancelAnimation(heightSV);
        cancelAnimation(progressSV);
        pendingExpandRef.current = false;

        if (expanded) {
          if (!hasMeasuredRef.current) {
            initialExpandedRef.current = true;
            initialExpandedSV.value = true;
          }
          if (!mounted) {
            setMounted(true);
          }
          progressSV.value = 1;
          if (hasMeasuredRef.current && measuredHeightRef.current > 0) {
            heightSV.value = measuredHeightRef.current;
          }
        } else {
          progressSV.value = 0;
          if (shouldLazyUnmount && mounted) {
            measuredHeightRef.current = 0;
            hasMeasuredRef.current = false;
            hasMeasuredSV.value = false;
            initialExpandedSV.value = false;
            initialExpandedRef.current = false;
            setHasMeasured(false);
            setMounted(false);
          }
        }
        return;
      }

      const gen = (toggleGenRef.current += 1);

      if (expanded) {
        if (!mounted) {
          pendingExpandRef.current = true;
          progressSV.value = 0;
          setMounted(true);
          return;
        }
        if (hasMeasuredRef.current) {
          pendingExpandRef.current = false;
          if (effectiveExpandMs <= 0) {
            progressSV.value = 1;
          } else {
            progressSV.value = withTiming(1, {
              duration: effectiveExpandMs,
              easing: COLLAPSIBLE_EASING,
            });
          }
        } else {
          pendingExpandRef.current = true;
        }
      } else {
        pendingExpandRef.current = false;
        if (!mounted) {
          return;
        }
        if (effectiveCollapseMs <= 0) {
          cancelAnimation(progressSV);
          progressSV.value = 0;
          if (shouldLazyUnmount) {
            measuredHeightRef.current = 0;
            hasMeasuredRef.current = false;
            hasMeasuredSV.value = false;
            initialExpandedSV.value = false;
            initialExpandedRef.current = false;
            setHasMeasured(false);
            setMounted(false);
          }
        } else {
          progressSV.value = withTiming(
            0,
            {
              duration: effectiveCollapseMs,
              easing: COLLAPSIBLE_EASING,
            },
            finished => {
              if (finished && shouldLazyUnmount) {
                scheduleOnRN(handleCollapseComplete, gen);
              }
            },
          );
        }
      }
    }, [
      collapseDurationMs,
      expandDurationMs,
      expanded,
      handleCollapseComplete,
      hasMeasuredSV,
      heightSV,
      initialExpandedSV,
      mounted,
      progressSV,
      reducedMotion,
      resetKey,
      shouldLazyUnmount,
    ]);

    const handleInnerLayout = useCallback(
      (event: LayoutChangeEvent) => {
        const nextHeight = event.nativeEvent.layout.height;
        if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;

        const prevHeight = measuredHeightRef.current;
        const heightChanged = Math.abs(nextHeight - prevHeight) > 0.5;
        measuredHeightRef.current = nextHeight;

        if (!hasMeasuredRef.current) {
          hasMeasuredRef.current = true;
          heightSV.value = nextHeight;
          hasMeasuredSV.value = true;
          setHasMeasured(true);

          if (pendingExpandRef.current && expandedRef.current) {
            pendingExpandRef.current = false;
            const effectiveExpandMs = reducedMotion ? 0 : expandDurationMs;
            if (effectiveExpandMs <= 0) {
              progressSV.value = 1;
            } else {
              progressSV.value = withTiming(1, {
                duration: effectiveExpandMs,
                easing: COLLAPSIBLE_EASING,
              });
            }
          }
          return;
        }

        if (pendingExpandRef.current && expandedRef.current) {
          pendingExpandRef.current = false;
          heightSV.value = nextHeight;
          const effectiveExpandMs = reducedMotion ? 0 : expandDurationMs;
          if (effectiveExpandMs <= 0) {
            progressSV.value = 1;
          } else {
            progressSV.value = withTiming(1, {
              duration: effectiveExpandMs,
              easing: COLLAPSIBLE_EASING,
            });
          }
          return;
        }

        if (!heightChanged) return;

        if (expandedRef.current && !reducedMotion && resizeDurationMs > 0) {
          heightSV.value = withTiming(nextHeight, {
            duration: resizeDurationMs,
            easing: COLLAPSIBLE_EASING,
          });
        } else {
          heightSV.value = nextHeight;
        }
      },
      [
        expandDurationMs,
        hasMeasuredSV,
        heightSV,
        progressSV,
        reducedMotion,
        resizeDurationMs,
      ],
    );

    const outerAnimatedStyle = useAnimatedStyle(() => {
      if (!hasMeasuredSV.value) {
        if (initialExpandedSV.value) {
          return { opacity: 1 };
        }
        return { height: 0, opacity: 0 };
      }
      return {
        height: heightSV.value * progressSV.value,
        opacity: interpolate(
          progressSV.value,
          [0, 0.25, 1],
          [0, 0.45, 1],
          Extrapolation.CLAMP,
        ),
      };
    });

    const innerAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        {
          translateY: interpolate(
            progressSV.value,
            [0, 1],
            [-contentSlidePx, 0],
            Extrapolation.CLAMP,
          ),
        },
      ],
    }));

    const dividerAnimatedStyle = useAnimatedStyle(() => ({
      opacity: interpolate(
        progressSV.value,
        [0, 0.25, 1],
        [0, 1, 1],
        Extrapolation.CLAMP,
      ),
    }));

    if (!mounted) {
      return null;
    }

    const useRelativeInitialMeasure = !hasMeasured && initialExpandedRef.current;

    return (
      <Animated.View
        pointerEvents={expanded ? 'auto' : 'none'}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? 'yes' : 'no-hide-descendants'}
        style={[styles.clip, style, outerAnimatedStyle]}
      >
        <Animated.View
          onLayout={handleInnerLayout}
          style={[
            useRelativeInitialMeasure ? styles.innerRelative : styles.innerAbsolute,
            contentStyle,
            innerAnimatedStyle,
          ]}
        >
          {topDividerColor ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.defaultDivider,
                { backgroundColor: topDividerColor },
                topDividerStyle,
                dividerAnimatedStyle,
              ]}
            />
          ) : null}
          {children}
        </Animated.View>
      </Animated.View>
    );
  },
);

export interface AnimatedChevronProps {
  expanded: boolean;
  size?: number;
  color: string;
  durationMs?: number;
  style?: StyleProp<ViewStyle>;
}

export const AnimatedChevron: React.FC<AnimatedChevronProps> = memo(
  function AnimatedChevronInner({
    expanded,
    size = 18,
    color,
    durationMs = COLLAPSIBLE_RESIZE_DURATION_MS,
    style,
  }) {
    const reducedMotion = Boolean(useReducedMotion());

    return (
      <Animated.View
        style={[
          styles.chevronWrap,
          style,
          {
            transform: [{ rotate: expanded ? '180deg' : '0deg' }],
            transitionProperty: 'transform',
            transitionDuration: reducedMotion ? 0 : durationMs,
            transitionTimingFunction: MOTION_CSS_EASING.standard,
          },
        ]}
      >
        <Ionicons name="chevron-down" size={size} color={color} />
      </Animated.View>
    );
  },
);

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  innerAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  innerRelative: {
    position: 'relative',
  },
  defaultDivider: {
    height: StyleSheet.hairlineWidth,
  },
  chevronWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
