import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import {
  StyleSheet,
  View,
  type DimensionValue,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeColors } from '@/shared/theme';
import { getSkeletonPalette, type SkeletonTone } from './skeletonColors';

const SHIMMER_DURATION_MS = 1350;

interface SkeletonGroupContextValue {
  progress: SharedValue<number>;
  reducedMotion: boolean;
  tone?: SkeletonTone;
}

const SkeletonGroupContext = createContext<SkeletonGroupContextValue | null>(
  null,
);

export interface SkeletonGroupProps {
  children: ReactNode;
  tone?: SkeletonTone;
  style?: StyleProp<ViewStyle>;
}

/**
 * Synchronizes the shimmer sweep phase across all descendant `<Skeleton>`
 * elements so a screen loads with one cohesive wave instead of flickering bars.
 */
export function SkeletonGroup({ children, tone, style }: SkeletonGroupProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(progress);
      progress.value = 0;
      return;
    }
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, {
        duration: SHIMMER_DURATION_MS,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      false,
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [progress, reducedMotion]);

  const contextValue = useMemo<SkeletonGroupContextValue>(
    () => ({ progress, reducedMotion, tone }),
    [progress, reducedMotion, tone],
  );

  return (
    <SkeletonGroupContext.Provider value={contextValue}>
      {style ? <View style={style}>{children}</View> : children}
    </SkeletonGroupContext.Provider>
  );
}

export interface SkeletonProps {
  width?: DimensionValue;
  height: number;
  borderRadius?: number;
  circle?: boolean;
  tone?: SkeletonTone;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({
  width,
  height,
  borderRadius = 8,
  circle = false,
  tone,
  style,
}: SkeletonProps) {
  const colors = useThemeColors();
  const group = useContext(SkeletonGroupContext);
  const localReducedMotion = Boolean(useReducedMotion());
  const fallbackProgress = useSharedValue(0);

  useEffect(() => {
    if (group || localReducedMotion) {
      cancelAnimation(fallbackProgress);
      fallbackProgress.value = 0;
      return;
    }
    fallbackProgress.value = 0;
    fallbackProgress.value = withRepeat(
      withTiming(1, {
        duration: SHIMMER_DURATION_MS,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      false,
    );
    return () => {
      cancelAnimation(fallbackProgress);
    };
  }, [fallbackProgress, group, localReducedMotion]);

  const resolvedWidth: DimensionValue = circle ? height : (width ?? '100%');
  const resolvedRadius = circle ? height / 2 : borderRadius;
  const effectiveTone = tone ?? group?.tone ?? 'surface';
  const effectiveReducedMotion = group
    ? group.reducedMotion
    : localReducedMotion;
  const activeProgress = group ? group.progress : fallbackProgress;
  const palette = getSkeletonPalette(colors.isDark, effectiveTone);

  const measuredWidth = useSharedValue(
    typeof resolvedWidth === 'number' ? resolvedWidth : 160,
  );

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const nextWidth = e.nativeEvent.layout.width;
      if (nextWidth > 0) {
        measuredWidth.value = nextWidth;
      }
    },
    [measuredWidth],
  );

  const shimmerStyle = useAnimatedStyle(() => {
    const w = measuredWidth.value;
    const band = Math.max(96, w * 0.65);
    const tx = -band + activeProgress.value * (w + band * 2);
    return {
      width: band,
      transform: [{ translateX: tx }],
    };
  });

  return (
    <View
      onLayout={handleLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.base,
        {
          width: resolvedWidth,
          height,
          borderRadius: resolvedRadius,
          backgroundColor: palette.base,
        },
        style,
      ]}
    >
      {!effectiveReducedMotion ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.shimmerBand, shimmerStyle]}
        >
          <LinearGradient
            colors={[palette.edge, palette.highlight, palette.edge]}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0.25 }}
            end={{ x: 1, y: 0.75 }}
            style={styles.fill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  shimmerBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  fill: {
    flex: 1,
  },
});

