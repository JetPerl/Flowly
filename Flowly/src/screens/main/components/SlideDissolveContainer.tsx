import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MOTION_DURATION, MOTION_EASING } from '@/shared/theme';
import {
  SLIDE_DISSOLVE_SHIFT_PX,
  computeInterpolatedSlideHeight,
  computeSlideDissolveOpacity,
  computeSlideDissolveTranslateX,
} from '../domain/slideTransitionMath';

const FULL_MOUNT_LIMIT = 6;
const HEIGHT_TRANSITION_DURATION_MS = MOTION_DURATION.standard;
const HEIGHT_TRANSITION_EASING = MOTION_EASING.standard;

export interface SlideDissolveContainerProps {
  slideProgress: SharedValue<number>;
  activeIndex: number;
  slideKeys: readonly string[];
  contentSignatures?: readonly string[];
  renderSlide: (index: number, isActive: boolean) => React.ReactNode;
  animateHeight?: boolean;
  shiftPx?: number;
  contentAlign?: 'stretch' | 'flex-end';
  style?: StyleProp<ViewStyle>;
}

interface SlideLayerProps {
  index: number;
  slideProgress: SharedValue<number>;
  signaturesSV: SharedValue<string[]>;
  isActive: boolean;
  animateHeight: boolean;
  shiftPx: number;
  hasMeasured: boolean;
  contentAlign: 'stretch' | 'flex-end';
  onMeasureHeight?: (index: number, height: number) => void;
  renderSlide: (index: number, isActive: boolean) => React.ReactNode;
}

const SlideLayer = memo(function SlideLayerInner({
  index,
  slideProgress,
  signaturesSV,
  isActive,
  animateHeight,
  shiftPx,
  hasMeasured,
  contentAlign,
  onMeasureHeight,
  renderSlide,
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

  const animatedStyle = useAnimatedStyle(() => {
    const sigs = signaturesSV.value.length > 0 ? signaturesSV.value : undefined;
    const opacity = computeSlideDissolveOpacity(slideProgress.value, index, sigs);
    if (shiftPx > 0) {
      const translateX = computeSlideDissolveTranslateX(
        slideProgress.value,
        index,
        shiftPx,
        sigs,
      );
      return {
        opacity,
        transform: [{ translateX }],
      };
    }
    return { opacity };
  }, [index, shiftPx]);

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
      {renderSlide(index, isActive)}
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
  shiftPx = SLIDE_DISSOLVE_SHIFT_PX,
  contentAlign = 'stretch',
  style,
}) => {
  const slideCount = slideKeys.length;
  const safeActiveIndex =
    slideCount > 0 ? Math.max(0, Math.min(activeIndex, slideCount - 1)) : 0;

  const [hasMeasured, setHasMeasured] = useState(false);
  const [committedHeight, setCommittedHeight] = useState<number | undefined>(
    undefined,
  );

  const commitActiveHeight = useCallback((nextHeight: number) => {
    if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;
    const rounded = Math.ceil(nextHeight);
    setCommittedHeight(prev =>
      prev !== undefined && Math.abs(prev - rounded) <= 0.5 ? prev : rounded,
    );
  }, []);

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
    if (!animateHeight) return;
    const measured = heightsRef.current[safeActiveIndex];
    if (typeof measured === 'number' && measured > 0) {
      commitActiveHeight(measured);
    }
  }, [animateHeight, commitActiveHeight, safeActiveIndex, slideCount]);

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
          commitActiveHeight(nextHeight);
        } else if (
          changed &&
          prev > 0 &&
          Math.abs(slideProgress.value - index) <= 0.05
        ) {
          const currentVisualHeight = prev + activeHeightDeltaSV.value;
          activeHeightDeltaSV.value = currentVisualHeight - nextHeight;
          activeHeightDeltaSV.value = withTiming(
            0,
            {
              duration: HEIGHT_TRANSITION_DURATION_MS,
              easing: HEIGHT_TRANSITION_EASING,
            },
            finished => {
              if (finished) {
                scheduleOnRN(commitActiveHeight, nextHeight);
              }
            },
          );
        } else if (changed) {
          commitActiveHeight(nextHeight);
        }
      }
    },
    [
      activeHeightDeltaSV,
      animateHeight,
      commitActiveHeight,
      fallbackHeightSV,
      hasMeasuredSV,
      heightsSV,
      slideProgress,
    ],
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
    const distFromInteger = Math.abs(
      slideProgress.value - Math.round(slideProgress.value),
    );
    const deltaWeight = Math.max(0, 1 - distFromInteger / 0.15);
    const delta = activeHeightDeltaSV.value * deltaWeight;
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
        animateHeight && committedHeight !== undefined
          ? { height: committedHeight }
          : undefined,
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
          shiftPx={shiftPx}
          hasMeasured={hasMeasured}
          contentAlign={contentAlign}
          onMeasureHeight={animateHeight ? handleMeasureHeight : undefined}
          renderSlide={renderSlide}
        />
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

