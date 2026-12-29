import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  computeInterpolatedSlideHeight,
  computeSlideDissolveOpacity,
} from '../domain/slideTransitionMath';

const FULL_MOUNT_LIMIT = 3;
const HEIGHT_TRANSITION_DURATION_MS = 260;
const HEIGHT_TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);

export interface SlideDissolveContainerProps {
  slideProgress: SharedValue<number>;
  activeIndex: number;
  slideKeys: readonly string[];
  contentSignatures?: readonly string[];
  renderSlide: (index: number) => React.ReactNode;
  animateHeight?: boolean;
  contentAlign?: 'stretch' | 'flex-end';
  style?: StyleProp<ViewStyle>;
}

interface SlideLayerProps {
  index: number;
  slideProgress: SharedValue<number>;
  signaturesSV: SharedValue<string[]>;
  isActive: boolean;
  animateHeight: boolean;
  hasMeasured: boolean;
  contentAlign: 'stretch' | 'flex-end';
  onMeasureHeight?: (index: number, height: number) => void;
  children: React.ReactNode;
}

const SlideLayer = memo(function SlideLayerInner({
  index,
  slideProgress,
  signaturesSV,
  isActive,
  animateHeight,
  hasMeasured,
  contentAlign,
  onMeasureHeight,
  children,
}: SlideLayerProps) {
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (!onMeasureHeight) return;
      const height = event.nativeEvent.layout.height;
      if (Number.isFinite(height) && height > 0) {
        onMeasureHeight(index, height);
      }
    },
    [index, onMeasureHeight],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: computeSlideDissolveOpacity(
      slideProgress.value,
      index,
      signaturesSV.value.length > 0 ? signaturesSV.value : undefined,
    ),
  }), [index]);

  const positionStyle = animateHeight
    ? hasMeasured || !isActive
      ? styles.absoluteStretch
      : undefined
    : isActive
      ? undefined
      : contentAlign === 'flex-end'
        ? styles.absoluteEnd
        : styles.absoluteStretch;

  return (
    <Animated.View
      pointerEvents={isActive ? 'auto' : 'none'}
      onLayout={animateHeight ? handleLayout : undefined}
      style={[
        positionStyle,
        contentAlign === 'flex-end' ? styles.alignEnd : undefined,
        animatedStyle,
      ]}
    >
      {children}
    </Animated.View>
  );
});

export const SlideDissolveContainer: React.FC<SlideDissolveContainerProps> = ({
  slideProgress,
  activeIndex,
  slideKeys,
  contentSignatures,
  renderSlide,
  animateHeight = true,
  contentAlign = 'stretch',
  style,
}) => {
  const slideCount = slideKeys.length;
  const safeActiveIndex =
    slideCount > 0 ? Math.max(0, Math.min(activeIndex, slideCount - 1)) : 0;

  const [hasMeasured, setHasMeasured] = useState(false);

  const prevActiveIndexRef = useRef(safeActiveIndex);
  const activeIndexRef = useRef(safeActiveIndex);
  activeIndexRef.current = safeActiveIndex;

  const heightsRef = useRef<number[]>([]);
  const heightsSV = useSharedValue<number[]>([]);
  const activeHeightDeltaSV = useSharedValue(0);
  const signaturesSV = useSharedValue<string[]>(
    contentSignatures ? [...contentSignatures] : [],
  );
  const fallbackHeightSV = useSharedValue(0);
  const hasMeasuredRef = useRef(false);
  const hasMeasuredSV = useSharedValue(false);

  useEffect(() => {
    signaturesSV.value = contentSignatures ? [...contentSignatures] : [];
  }, [contentSignatures, signaturesSV]);

  useEffect(() => {
    prevActiveIndexRef.current = safeActiveIndex;
  }, [safeActiveIndex]);

  useEffect(() => {
    if (heightsRef.current.length > slideCount) {
      const next = heightsRef.current.slice(0, slideCount);
      heightsRef.current = next;
      heightsSV.value = next;
    }
  }, [heightsSV, slideCount]);

  const handleMeasureHeight = useCallback(
    (index: number, nextHeight: number) => {
      if (!animateHeight) return;
      const prev = heightsRef.current[index] ?? 0;
      const changed = Math.abs(nextHeight - prev) > 0.5;
      if (changed) {
        const nextHeights = heightsRef.current.slice();
        nextHeights[index] = nextHeight;
        heightsRef.current = nextHeights;
        heightsSV.value = nextHeights;
      }

      if (index === activeIndexRef.current || fallbackHeightSV.value <= 0) {
        fallbackHeightSV.value = nextHeight;
      }

      if (index === activeIndexRef.current) {
        if (!hasMeasuredRef.current) {
          hasMeasuredRef.current = true;
          hasMeasuredSV.value = true;
          setHasMeasured(true);
        } else if (changed && prev > 0) {
          const currentVisualHeight = prev + activeHeightDeltaSV.value;
          activeHeightDeltaSV.value = currentVisualHeight - nextHeight;
          activeHeightDeltaSV.value = withTiming(0, {
            duration: HEIGHT_TRANSITION_DURATION_MS,
            easing: HEIGHT_TRANSITION_EASING,
          });
        }
      }
    },
    [activeHeightDeltaSV, animateHeight, fallbackHeightSV, hasMeasuredSV, heightsSV],
  );

  const mountedIndices = useMemo(() => {
    if (slideCount <= 0) return [];
    if (slideCount <= FULL_MOUNT_LIMIT) {
      return Array.from({ length: slideCount }, (_, idx) => idx);
    }

    const indexSet = new Set<number>();
    const addClamped = (idx: number) => {
      if (idx >= 0 && idx < slideCount) {
        indexSet.add(idx);
      }
    };
    addClamped(safeActiveIndex - 1);
    addClamped(safeActiveIndex);
    addClamped(safeActiveIndex + 1);
    addClamped(prevActiveIndexRef.current);

    return Array.from(indexSet).sort((a, b) => a - b);
  }, [safeActiveIndex, slideCount]);

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (!animateHeight || !hasMeasuredSV.value || fallbackHeightSV.value <= 0) {
      return {};
    }
    const baseHeight = computeInterpolatedSlideHeight(
      slideProgress.value,
      heightsSV.value,
      slideCount,
      fallbackHeightSV.value,
    );
    const isSettled =
      Math.abs(slideProgress.value - Math.round(slideProgress.value)) <= 0.01;
    const delta = isSettled ? activeHeightDeltaSV.value : 0;
    return {
      height: Math.max(0, baseHeight + delta),
    };
  }, [animateHeight, slideCount]);

  if (slideCount === 0) {
    return null;
  }

  return (
    <Animated.View
      style={[
        animateHeight ? styles.containerClip : styles.containerFlow,
        containerAnimatedStyle,
        style,
      ]}
    >
      {mountedIndices.map(index => (
        <SlideLayer
          key={slideKeys[index]}
          index={index}
          slideProgress={slideProgress}
          signaturesSV={signaturesSV}
          isActive={index === safeActiveIndex}
          animateHeight={animateHeight}
          hasMeasured={hasMeasured}
          contentAlign={contentAlign}
          onMeasureHeight={animateHeight ? handleMeasureHeight : undefined}
        >
          {renderSlide(index)}
        </SlideLayer>
      ))}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  containerClip: {
    position: 'relative',
    overflow: 'hidden',
  },
  containerFlow: {
    position: 'relative',
  },
  absoluteStretch: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  absoluteEnd: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
});

export default SlideDissolveContainer;

