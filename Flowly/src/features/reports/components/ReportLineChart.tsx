import React, { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  CHART_SAMPLE_COUNT,
  buildMonotoneAreaPath,
  buildMonotoneSplinePath,
  computeMonotoneTangents,
  evaluateMonotoneSplineY,
  resampleValues,
} from '../domain/reportChartMath';
import {
  formatCompactAxisValue,
  formatReportAmount,
} from '../domain/reportSelectors';
import type { ReportLineSeries } from '../domain/reportTypes';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedLine = Animated.createAnimatedComponent(Line);

export interface ReportLineChartProps {
  series: ReportLineSeries;
  metricLabel: string;
  currencyCode: string;
  height?: number;
  accentColor?: string;
  initialWidth?: number;
  axisHorizontalInset?: number;
  showPeakBadge?: boolean;
  formatValue?: (value: number) => string;
  formatAxisValue?: (value: number) => string;
  slideSeries?: readonly ReportLineSeries[];
  slideProgress?: SharedValue<number>;
}

const PAD_TOP = 16;
const PAD_BOTTOM = 26;
const PAD_LEFT = 0;
const PAD_RIGHT = 0;
const GRID_CELL_WIDTH = 48;
const GRID_CELL_HEIGHT = 28;
const TOOLTIP_WIDTH = 186;
const TOOLTIP_HEIGHT = 58;
const MORPH_DURATION_MS = 280;
const MORPH_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const CURSOR_SPRING = { damping: 24, stiffness: 360, mass: 0.6 };

function buildSeriesYAndLabels(
  series: ReportLineSeries,
  plotHeight: number,
  baselineY: number,
  currencyCode: string,
  formatValue?: (value: number) => string,
): { ys: number[]; labels: string[] } {
  const pts = series.points;
  const rawValues = pts.map(p => p.value);
  const resampled = resampleValues(rawValues, CHART_SAMPLE_COUNT);
  const ys: number[] = new Array(CHART_SAMPLE_COUNT);

  if (series.minValue !== undefined) {
    const minVal = series.minValue;
    const maxVal = series.peakValue;
    const span = maxVal - minVal;
    if (span < 0.005) {
      const flatY =
        Math.abs(maxVal) < 0.005 ? baselineY : baselineY - plotHeight * 0.55;
      for (let i = 0; i < CHART_SAMPLE_COUNT; i += 1) {
        ys[i] = flatY;
      }
    } else {
      const padBottom = span * 0.14;
      const padTop = span * 0.1;
      const domainMin =
        minVal >= 0 ? Math.max(0, minVal - padBottom) : minVal - padBottom;
      const domainMax = maxVal + padTop;
      const domainSpan = Math.max(1e-6, domainMax - domainMin);
      for (let i = 0; i < CHART_SAMPLE_COUNT; i += 1) {
        ys[i] =
          baselineY - ((resampled[i] - domainMin) / domainSpan) * plotHeight;
      }
    }
  } else {
    const maxValue = series.peakValue > 0 ? series.peakValue * 1.04 : 1;
    for (let i = 0; i < CHART_SAMPLE_COUNT; i += 1) {
      ys[i] =
        series.peakValue > 0
          ? baselineY - (resampled[i] / maxValue) * plotHeight
          : baselineY;
    }
  }

  const labels = pts.map(pt =>
    `${pt.label}  ${
      formatValue ? formatValue(pt.value) : formatReportAmount(pt.value, currencyCode)
    }`,
  );

  return { ys, labels };
}

function resolveLiveYs(
  hasSlideSync: boolean,
  slideMatrix: number[][],
  slideProgressVal: number,
  prevYs: number[],
  nextYs: number[],
  morphProgress: number,
  pointCount: number,
): number[] {
  'worklet';

  const count = slideMatrix.length;
  if (hasSlideSync && count > 0) {
    const clamped = Math.max(0, Math.min(count - 1, slideProgressVal));
    const lo = Math.floor(clamped);
    const hi = Math.min(count - 1, lo + 1);
    const t = clamped - lo;
    const ysLo = slideMatrix[lo] ?? nextYs;
    const ysHi = slideMatrix[hi] ?? ysLo;
    const n = Math.min(pointCount, ysLo.length, ysHi.length);
    const out: number[] = new Array(n);
    for (let i = 0; i < n; i += 1) {
      out[i] = ysLo[i] + (ysHi[i] - ysLo[i]) * t;
    }
    return out;
  }

  const n = Math.min(pointCount, nextYs.length);
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = prevYs[i] ?? nextYs[i];
    out[i] = a + (nextYs[i] - a) * morphProgress;
  }
  return out;
}

const ScrubTooltipContent = memo(function ScrubTooltipContentInner({
  metricLabel,
  metaText,
  textPrimary,
  textSecondary,
}: {
  metricLabel: string;
  metaText: string;
  textPrimary: string;
  textSecondary: string;
}) {
  return (
    <View style={styles.tooltipInner}>
      <Text
        style={[styles.tooltipTitle, { color: textPrimary }]}
        numberOfLines={1}
      >
        {metricLabel}
      </Text>
      <Text
        style={[styles.tooltipMeta, { color: textSecondary }]}
        numberOfLines={1}
      >
        {metaText}
      </Text>
    </View>
  );
});

export const ReportLineChart: React.FC<ReportLineChartProps> = ({
  series,
  metricLabel,
  currencyCode,
  height = 288,
  accentColor,
  initialWidth,
  axisHorizontalInset = 14,
  showPeakBadge = true,
  formatValue,
  formatAxisValue,
  slideSeries,
  slideProgress,
}) => {
  const colors = useThemeColors();
  const reducedMotion = Boolean(useReducedMotion());
  const pagePalette = usePagePalette();
  const rawGradId = useId();
  const gradPrefix = rawGradId.replace(/[^a-zA-Z0-9_-]/g, '');
  const baseGradId = `report-line-base-${gradPrefix}`;
  const activeGradId = `report-line-active-${gradPrefix}`;
  const isDark = colors.isDark;

  const { width: windowWidth } = useWindowDimensions();
  const [chartWidth, setChartWidth] = useState(() =>
    typeof initialWidth === 'number' && initialWidth > 0
      ? initialWidth
      : windowWidth > 0
        ? windowWidth
        : 0,
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeSlideIdxForMeta, setActiveSlideIdxForMeta] = useState(0);

  const hasSlideSync = Boolean(
    slideProgress && slideSeries && slideSeries.length > 0,
  );
  const hasAnyPeak = hasSlideSync
    ? (slideSeries?.some(s => s.peakValue > 0) ?? false)
    : series.peakValue > 0;

  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const plotWidth = Math.max(120, chartWidth - PAD_LEFT - PAD_RIGHT);
  const baselineY = PAD_TOP + plotHeight;

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) {
      setChartWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
    }
  }, []);

  const { targetXs, targetYs, formattedMetaLabels, initialLinePath, initialAreaPath } =
    useMemo(() => {
      const xs: number[] = [];
      for (let i = 0; i < CHART_SAMPLE_COUNT; i += 1) {
        const ratio = i / (CHART_SAMPLE_COUNT - 1);
        xs.push(PAD_LEFT + ratio * plotWidth);
      }
      const { ys, labels } = buildSeriesYAndLabels(
        series,
        plotHeight,
        baselineY,
        currencyCode,
        formatValue,
      );

      const tangents = computeMonotoneTangents(xs, ys);
      const lPath = chartWidth > 0 ? buildMonotoneSplinePath(xs, ys, tangents) : '';
      const aPath =
        chartWidth > 0 ? buildMonotoneAreaPath(xs, ys, baselineY, tangents) : '';

      return {
        targetXs: xs,
        targetYs: ys,
        formattedMetaLabels: labels,
        initialLinePath: lPath,
        initialAreaPath: aPath,
      };
    }, [baselineY, chartWidth, currencyCode, formatValue, plotHeight, plotWidth, series]);

  const { slideYsMatrix, slideMetaLabels } = useMemo(() => {
    if (!hasSlideSync || !slideSeries) {
      return {
        slideYsMatrix: [] as number[][],
        slideMetaLabels: [] as string[][],
      };
    }
    const matrix: number[][] = [];
    const meta: string[][] = [];
    for (const s of slideSeries) {
      const built = buildSeriesYAndLabels(
        s,
        plotHeight,
        baselineY,
        currencyCode,
        formatValue,
      );
      matrix.push(built.ys);
      meta.push(built.labels);
    }
    return { slideYsMatrix: matrix, slideMetaLabels: meta };
  }, [baselineY, currencyCode, formatValue, hasSlideSync, plotHeight, slideSeries]);

  // Shared values driving 120fps morphing and UI-thread scrubbing without SVG re-renders
  const fallbackSlideProgressSV = useSharedValue(0);
  const activeSlideProgressSV = slideProgress ?? fallbackSlideProgressSV;
  const hasSlideSyncSV = useSharedValue(hasSlideSync);
  const slideYsMatrixSV = useSharedValue<number[][]>(slideYsMatrix);
  const labelCountSV = useSharedValue(formattedMetaLabels.length);
  const slideLabelCountsSV = useSharedValue<number[]>(
    slideMetaLabels.map(arr => arr.length),
  );

  const xsSV = useSharedValue<number[]>(targetXs);
  const prevYsSV = useSharedValue<number[]>(targetYs);
  const nextYsSV = useSharedValue<number[]>(targetYs);
  const morphProgressSV = useSharedValue(1);
  const baselineYSV = useSharedValue(baselineY);
  const plotWidthSV = useSharedValue(plotWidth);
  const chartWidthSV = useSharedValue(chartWidth);
  const committedYsRef = React.useRef<number[] | null>(null);

  const isActiveSV = useSharedValue(0);
  const isPinnedTapSV = useSharedValue(0);
  const activeOpacitySV = useSharedValue(0);
  const currentXSV = useSharedValue(PAD_LEFT + plotWidth);
  const currentYSV = useSharedValue(
    targetYs[targetYs.length - 1] ?? baselineY,
  );
  const currentIndexSV = useSharedValue(
    Math.max(0, formattedMetaLabels.length - 1),
  );
  const lastHapticMsRef = React.useRef(0);
  const dotPulseScaleSV = useSharedValue(1);
  const dotPulseOpacitySV = useSharedValue(0.46);
  const revealProgressSV = useSharedValue(0);
  const hasStartedRevealRef = React.useRef(false);

  useEffect(() => {
    hasSlideSyncSV.value = hasSlideSync;
    slideYsMatrixSV.value = slideYsMatrix;
    labelCountSV.value = formattedMetaLabels.length;
    slideLabelCountsSV.value = slideMetaLabels.map(arr => arr.length);
  }, [
    formattedMetaLabels.length,
    hasSlideSync,
    hasSlideSyncSV,
    labelCountSV,
    slideLabelCountsSV,
    slideMetaLabels,
    slideYsMatrix,
    slideYsMatrixSV,
  ]);

  useEffect(() => {
    if (chartWidth <= 0 || hasStartedRevealRef.current) return;
    hasStartedRevealRef.current = true;
    revealProgressSV.value = withTiming(1, {
      duration: 620,
      easing: Easing.out(Easing.cubic),
    });
  }, [chartWidth, revealProgressSV]);

  useEffect(() => {
    xsSV.value = targetXs;
    baselineYSV.value = baselineY;
    plotWidthSV.value = plotWidth;
    chartWidthSV.value = chartWidth;

    if (hasSlideSync) {
      committedYsRef.current = targetYs;
      prevYsSV.value = targetYs;
      nextYsSV.value = targetYs;
      morphProgressSV.value = 1;
      return;
    }

    isPinnedTapSV.value = 0;
    isActiveSV.value = 0;
    activeOpacitySV.value = 0;

    const committed = committedYsRef.current;
    const isYsUnchanged =
      committed !== null &&
      committed.length === targetYs.length &&
      targetYs.every((v, i) => Math.abs(v - committed[i]) < 1e-4);

    if (committed === null || isYsUnchanged) {
      committedYsRef.current = targetYs;
      prevYsSV.value = targetYs;
      nextYsSV.value = targetYs;
      morphProgressSV.value = 1;
      currentXSV.value = PAD_LEFT + plotWidth;
      currentYSV.value = targetYs[targetYs.length - 1] ?? baselineY;
      return;
    }

    const p = morphProgressSV.value;
    const prevArr = prevYsSV.value;
    const nextArr = nextYsSV.value;
    const snapshot: number[] = new Array(targetYs.length);
    for (let i = 0; i < targetYs.length; i += 1) {
      const a = prevArr[i] ?? targetYs[i];
      const b = nextArr[i] ?? targetYs[i];
      snapshot[i] = a + (b - a) * p;
    }

    committedYsRef.current = targetYs;
    prevYsSV.value = snapshot;
    nextYsSV.value = targetYs;
    morphProgressSV.value = 0;
    morphProgressSV.value = withTiming(1, {
      duration: MORPH_DURATION_MS,
      easing: MORPH_EASING,
    });
  }, [
    baselineY,
    baselineYSV,
    chartWidth,
    chartWidthSV,
    currentXSV,
    currentYSV,
    hasSlideSync,
    morphProgressSV,
    nextYsSV,
    plotWidth,
    plotWidthSV,
    prevYsSV,
    targetXs,
    targetYs,
    xsSV,
    isActiveSV,
    isPinnedTapSV,
    activeOpacitySV,
  ]);

  // Subtle breathing pulse on live end dot (equivalent to LineChart.Dot pulse)
  useEffect(() => {
    if (chartWidth <= 0 || !hasAnyPeak || reducedMotion) {
      cancelAnimation(dotPulseScaleSV);
      cancelAnimation(dotPulseOpacitySV);
      dotPulseOpacitySV.value = 0;
      return;
    }
    dotPulseScaleSV.value = 1;
    dotPulseOpacitySV.value = 0.5;
    dotPulseScaleSV.value = withRepeat(
      withSequence(
        withTiming(2.1, { duration: 1100, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 0 }),
        withTiming(1, { duration: 900 }),
      ),
      -1,
      false,
    );
    dotPulseOpacitySV.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 1100, easing: Easing.out(Easing.quad) }),
        withTiming(0.5, { duration: 0 }),
        withTiming(0.5, { duration: 900 }),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(dotPulseScaleSV);
      cancelAnimation(dotPulseOpacitySV);
    };
  }, [chartWidth, dotPulseOpacitySV, dotPulseScaleSV, hasAnyPeak, reducedMotion]);

  const triggerIndexFeedback = useCallback((idx: number, slideIdx: number) => {
    setActiveIndex(idx);
    if (slideIdx >= 0) {
      setActiveSlideIdxForMeta(slideIdx);
    }
    const now = Date.now();
    if (now - lastHapticMsRef.current >= 40) {
      lastHapticMsRef.current = now;
      Haptics.selectionAsync().catch(() => {});
    }
  }, []);

  useAnimatedReaction(
    () => {
      if (isActiveSV.value <= 0.5) return -1;
      const idx = currentIndexSV.value;
      const slideIdx = hasSlideSyncSV.value
        ? Math.max(
            0,
            Math.min(
              slideYsMatrixSV.value.length - 1,
              Math.round(activeSlideProgressSV.value),
            ),
          )
        : -1;
      return (slideIdx + 1) * 10000 + idx;
    },
    (nextKey, prevKey) => {
      if (nextKey >= 0 && nextKey !== prevKey) {
        const idx = nextKey % 10000;
        const slideIdx = Math.floor(nextKey / 10000) - 1;
        scheduleOnRN(triggerIndexFeedback, idx, slideIdx);
      }
    },
    [triggerIndexFeedback],
  );

  useAnimatedReaction(
    () => activeSlideProgressSV.value,
    (next, prev) => {
      if (
        hasSlideSyncSV.value &&
        prev !== null &&
        Math.abs(next - prev) > 0.01 &&
        isPinnedTapSV.value > 0.5
      ) {
        isPinnedTapSV.value = 0;
        isActiveSV.value = 0;
        activeOpacitySV.value = withTiming(0, { duration: 120 });
      }
    },
    [
      activeOpacitySV,
      activeSlideProgressSV,
      hasSlideSyncSV,
      isActiveSV,
      isPinnedTapSV,
    ],
  );

  const updateScrubPosition = useCallback(
    (touchX: number) => {
      'worklet';

      const xs = xsSV.value;
      if (xs.length < 2) return;
      if (revealProgressSV.value < 1) {
        revealProgressSV.value = withTiming(1, { duration: 120 });
      }
      const clampedX = Math.max(
        PAD_LEFT,
        Math.min(PAD_LEFT + plotWidthSV.value, touchX),
      );
      const ys = resolveLiveYs(
        hasSlideSyncSV.value,
        slideYsMatrixSV.value,
        activeSlideProgressSV.value,
        prevYsSV.value,
        nextYsSV.value,
        morphProgressSV.value,
        xs.length,
      );
      const tangents = computeMonotoneTangents(xs, ys);
      currentXSV.value = clampedX;
      currentYSV.value = evaluateMonotoneSplineY(xs, ys, tangents, clampedX);
      const ratio = (clampedX - PAD_LEFT) / Math.max(1, plotWidthSV.value);
      const slideIdx = hasSlideSyncSV.value
        ? Math.max(
            0,
            Math.min(
              slideLabelCountsSV.value.length - 1,
              Math.round(activeSlideProgressSV.value),
            ),
          )
        : -1;
      const activeCount =
        hasSlideSyncSV.value && slideIdx >= 0
          ? (slideLabelCountsSV.value[slideIdx] ?? xs.length)
          : labelCountSV.value;
      const safeMaxIdx = Math.max(0, activeCount - 1);
      currentIndexSV.value = Math.max(
        0,
        Math.min(safeMaxIdx, Math.round(ratio * safeMaxIdx)),
      );
    },
    [
      activeSlideProgressSV,
      currentIndexSV,
      currentXSV,
      currentYSV,
      hasSlideSyncSV,
      labelCountSV,
      morphProgressSV,
      nextYsSV,
      plotWidthSV,
      prevYsSV,
      revealProgressSV,
      slideLabelCountsSV,
      slideYsMatrixSV,
      xsSV,
    ],
  );

  const pathsSV = useDerivedValue(() => {
    const xs = xsSV.value;
    const ys = resolveLiveYs(
      hasSlideSyncSV.value,
      slideYsMatrixSV.value,
      activeSlideProgressSV.value,
      prevYsSV.value,
      nextYsSV.value,
      morphProgressSV.value,
      xs.length,
    );
    const n = Math.min(xs.length, ys.length);
    if (n === 0) return { lineD: '', areaD: '', endY: baselineYSV.value };
    const tangents = computeMonotoneTangents(xs, ys);
    return {
      lineD: buildMonotoneSplinePath(xs, ys, tangents),
      areaD: buildMonotoneAreaPath(xs, ys, baselineYSV.value, tangents),
      endY: ys[n - 1] ?? baselineYSV.value,
    };
  });

  const peakDashAnimatedProps = useAnimatedProps(() => {
    const endY = pathsSV.value.endY;
    return {
      y1: endY,
      y2: endY,
      strokeOpacity: endY < baselineYSV.value - 0.5 ? 1 : 0,
    };
  });

  const baseAreaAnimatedProps = useAnimatedProps(() => ({
    d: pathsSV.value.areaD,
  }));

  const baseLineAnimatedProps = useAnimatedProps(() => ({
    d: pathsSV.value.lineD,
  }));

  const activeAreaAnimatedProps = useAnimatedProps(() => ({
    d: pathsSV.value.areaD,
  }));

  const activeLineAnimatedProps = useAnimatedProps(() => ({
    d: pathsSV.value.lineD,
  }));

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-5, 5])
        .failOffsetY([-14, 14])
        .onStart(event => {
          isPinnedTapSV.value = 0;
          updateScrubPosition(event.x);
          isActiveSV.value = 1;
          activeOpacitySV.value = withTiming(1, { duration: 130 });
        })
        .onUpdate(event => {
          updateScrubPosition(event.x);
          isActiveSV.value = 1;
          if (activeOpacitySV.value < 0.99) {
            activeOpacitySV.value = withTiming(1, { duration: 120 });
          }
        })
        .onFinalize(() => {
          if (isPinnedTapSV.value < 0.5) {
            isActiveSV.value = 0;
            activeOpacitySV.value = withTiming(0, { duration: 160 });
          }
        }),
    [activeOpacitySV, isActiveSV, isPinnedTapSV, updateScrubPosition],
  );

  const holdDragGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(100)
        .onStart(event => {
          isPinnedTapSV.value = 0;
          updateScrubPosition(event.x);
          isActiveSV.value = 1;
          activeOpacitySV.value = withTiming(1, { duration: 130 });
        })
        .onUpdate(event => {
          updateScrubPosition(event.x);
        })
        .onFinalize(() => {
          if (isPinnedTapSV.value < 0.5) {
            isActiveSV.value = 0;
            activeOpacitySV.value = withTiming(0, { duration: 160 });
          }
        }),
    [activeOpacitySV, isActiveSV, isPinnedTapSV, updateScrubPosition],
  );

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onEnd((event, success) => {
          if (!success) return;
          if (
            isPinnedTapSV.value > 0.5 &&
            Math.abs(event.x - currentXSV.value) <= 22
          ) {
            isPinnedTapSV.value = 0;
            isActiveSV.value = 0;
            activeOpacitySV.value = withTiming(0, { duration: 150 });
            return;
          }
          updateScrubPosition(event.x);
          isPinnedTapSV.value = 1;
          isActiveSV.value = 1;
          activeOpacitySV.value = withTiming(1, { duration: 130 });
        }),
    [
      activeOpacitySV,
      currentXSV,
      isActiveSV,
      isPinnedTapSV,
      updateScrubPosition,
    ],
  );

  const composedGesture = useMemo(
    () => Gesture.Race(panGesture, holdDragGesture, tapGesture),
    [holdDragGesture, panGesture, tapGesture],
  );

  // Dual-layer active/inactive split clip (wagmi-charts pattern) with mount reveal
  // Uses GPU counter-translation instead of animating `width` to avoid per-frame Yoga relayout.
  const dotScaleSV = useDerivedValue(() =>
    withSpring(isActiveSV.value > 0.5 ? 1 : 0.65, CURSOR_SPRING),
  );

  const baseLayerRevealOuterStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const clipX = Math.max(0, Math.min(cw, cw * revealProgressSV.value));
    return {
      opacity: interpolate(activeOpacitySV.value, [0, 1], [1, 0.34]),
      transform: [{ translateX: clipX - cw }],
    };
  });

  const baseLayerRevealInnerStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const clipX = Math.max(0, Math.min(cw, cw * revealProgressSV.value));
    return {
      transform: [{ translateX: cw - clipX }],
    };
  });

  const activeClipOuterStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const clipX = Math.max(0, Math.min(cw, currentXSV.value));
    return {
      opacity: activeOpacitySV.value,
      transform: [{ translateX: clipX - cw }],
    };
  });

  const activeClipInnerStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const clipX = Math.max(0, Math.min(cw, currentXSV.value));
    return {
      transform: [{ translateX: cw - clipX }],
    };
  });

  const crosshairLineStyle = useAnimatedStyle(() => ({
    opacity: activeOpacitySV.value,
    transform: [{ translateX: currentXSV.value }],
  }));

  const crosshairDotStyle = useAnimatedStyle(() => ({
    opacity: activeOpacitySV.value,
    transform: [
      { translateX: currentXSV.value - 9 },
      { translateY: currentYSV.value - 9 },
      { scale: dotScaleSV.value },
    ],
  }));

  const endDotStyle = useAnimatedStyle(() => {
    const xs = xsSV.value;
    const lastIdx = xs.length - 1;
    if (lastIdx < 0) return { opacity: 0 };
    const x = xs[lastIdx];
    const y = pathsSV.value.endY;
    const clampedDotX = Math.max(0, Math.min(chartWidthSV.value - 8, x - 4));
    const revealEndAlpha = interpolate(
      revealProgressSV.value,
      [0.78, 1],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const revealEndScale = interpolate(
      revealProgressSV.value,
      [0.78, 1],
      [0.4, 1],
      Extrapolation.CLAMP,
    );
    return {
      opacity:
        interpolate(activeOpacitySV.value, [0, 1], [1, 0.25]) * revealEndAlpha,
      transform: [
        { translateX: clampedDotX },
        { translateY: y - 4 },
        { scale: revealEndScale },
      ],
    };
  });

  const endDotPulseStyle = useAnimatedStyle(() => {
    const hasPeak = pathsSV.value.endY < baselineYSV.value - 0.5 ? 1 : 0;
    return {
      opacity:
        hasPeak *
        dotPulseOpacitySV.value *
        interpolate(activeOpacitySV.value, [0, 1], [1, 0]) *
        interpolate(
          revealProgressSV.value,
          [0.85, 1],
          [0, 1],
          Extrapolation.CLAMP,
        ),
      transform: [{ scale: dotPulseScaleSV.value }],
    };
  });

  const peakBadgeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      revealProgressSV.value,
      [0.68, 1],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          revealProgressSV.value,
          [0.68, 1],
          [4, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const tooltipAnimatedStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const x = currentXSV.value;
    const y = currentYSV.value;
    const flipLeft = x > cw * 0.54;
    const tx = flipLeft
      ? Math.max(8, x - TOOLTIP_WIDTH - 14)
      : Math.min(Math.max(8, cw - TOOLTIP_WIDTH - 8), x + 14);
    const ty = Math.max(
      PAD_TOP + 8,
      Math.min(baselineYSV.value - TOOLTIP_HEIGHT - 10, y - TOOLTIP_HEIGHT / 2),
    );
    return {
      opacity: activeOpacitySV.value,
      transform: [{ translateX: tx }, { translateY: ty }],
    };
  });

  const lineColor = accentColor ?? (isDark ? '#FFFFFF' : '#111827');
  const gridStroke = isDark
    ? 'rgba(255, 255, 255, 0.11)'
    : 'rgba(15, 23, 42, 0.07)';
  const peakDashStroke = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 23, 42, 0.12)';
  const peakBadgeBg = isDark
    ? 'rgba(44, 44, 48, 0.90)'
    : 'rgba(255, 255, 255, 0.94)';
  const peakBadgeBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.10)';
  const tooltipBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 23, 42, 0.10)';
  const tooltipBgAndroid = isDark
    ? 'rgba(28, 28, 32, 0.92)'
    : 'rgba(255, 255, 255, 0.95)';
  const tooltipVeilIos = isDark
    ? 'rgba(24, 24, 28, 0.42)'
    : 'rgba(255, 255, 255, 0.56)';
  const crosshairColor = isDark
    ? 'rgba(255, 255, 255, 0.68)'
    : 'rgba(17, 24, 39, 0.48)';
  const haloBg = isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(17, 24, 39, 0.16)';

  const endYStatic = targetYs[targetYs.length - 1] ?? baselineY;
  const hSteps = Math.max(7, Math.round(plotHeight / GRID_CELL_HEIGHT));
  const vSteps = Math.max(7, Math.round(chartWidth / GRID_CELL_WIDTH));
  const activeSlideLabels =
    hasSlideSync &&
    activeSlideIdxForMeta >= 0 &&
    activeSlideIdxForMeta < slideMetaLabels.length
      ? slideMetaLabels[activeSlideIdxForMeta]
      : null;
  const activeMetaText =
    activeSlideLabels?.[activeIndex] ??
    formattedMetaLabels[activeIndex] ??
    formattedMetaLabels[formattedMetaLabels.length - 1] ??
    '';

  const stopTopOpacity = isDark ? '0.36' : '0.16';
  const stopMidOpacity = isDark ? '0.14' : '0.05';

  return (
    <GestureDetector gesture={composedGesture}>
      <View onLayout={handleLayout} style={[styles.container, { height }]}>
        {chartWidth > 0 ? (
          <>
            {/* Background grid + peak horizontal dashed line */}
            <Svg
              width={chartWidth}
              height={height}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            >
              {Array.from({ length: hSteps + 1 }).map((_, idx) => {
                const y = PAD_TOP + (plotHeight / hSteps) * idx;
                return (
                  <Line
                    key={`h-${idx}`}
                    x1={0}
                    y1={y}
                    x2={chartWidth}
                    y2={y}
                    stroke={gridStroke}
                    strokeWidth={StyleSheet.hairlineWidth}
                  />
                );
              })}

              {Array.from({ length: Math.max(0, vSteps - 1) }).map((_, idx) => {
                const x = (chartWidth / vSteps) * (idx + 1);
                return (
                  <Line
                    key={`v-${idx}`}
                    x1={x}
                    y1={PAD_TOP}
                    x2={x}
                    y2={baselineY}
                    stroke={gridStroke}
                    strokeWidth={StyleSheet.hairlineWidth}
                  />
                );
              })}

              {hasAnyPeak ? (
                <AnimatedLine
                  x1={PAD_LEFT}
                  y1={endYStatic}
                  x2={chartWidth}
                  y2={endYStatic}
                  stroke={peakDashStroke}
                  strokeWidth={StyleSheet.hairlineWidth}
                  strokeDasharray="3 4"
                  animatedProps={peakDashAnimatedProps}
                />
              ) : null}
            </Svg>

            {/* Base full-width line + 3-stop gradient (reveals left-to-right on mount, dims while scrubbing) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activeClipLayer,
                { width: chartWidth, height },
                baseLayerRevealOuterStyle,
              ]}
            >
              <Animated.View
                style={[{ width: chartWidth, height }, baseLayerRevealInnerStyle]}
              >
                <Svg width={chartWidth} height={height}>
                  <Defs>
                    <SvgLinearGradient id={baseGradId} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={lineColor} stopOpacity={stopTopOpacity} />
                      <Stop offset="0.46" stopColor={lineColor} stopOpacity={stopMidOpacity} />
                      <Stop offset="1" stopColor={lineColor} stopOpacity="0" />
                    </SvgLinearGradient>
                  </Defs>
                  <AnimatedPath
                    d={initialAreaPath}
                    fill={`url(#${baseGradId})`}
                    animatedProps={baseAreaAnimatedProps}
                  />
                  <AnimatedPath
                    d={initialLinePath}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    animatedProps={baseLineAnimatedProps}
                  />
                </Svg>
              </Animated.View>
            </Animated.View>

            {/* Active clipped foreground line + 3-stop gradient (0 .. currentX) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activeClipLayer,
                { width: chartWidth, height },
                activeClipOuterStyle,
              ]}
            >
              <Animated.View
                style={[{ width: chartWidth, height }, activeClipInnerStyle]}
              >
                <Svg width={chartWidth} height={height}>
                  <Defs>
                    <SvgLinearGradient id={activeGradId} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={lineColor} stopOpacity={isDark ? '0.44' : '0.22'} />
                      <Stop offset="0.46" stopColor={lineColor} stopOpacity={isDark ? '0.18' : '0.07'} />
                      <Stop offset="1" stopColor={lineColor} stopOpacity="0" />
                    </SvgLinearGradient>
                  </Defs>
                  <AnimatedPath
                    d={initialAreaPath}
                    fill={`url(#${activeGradId})`}
                    animatedProps={activeAreaAnimatedProps}
                  />
                  <AnimatedPath
                    d={initialLinePath}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={2.25}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    animatedProps={activeLineAnimatedProps}
                  />
                </Svg>
              </Animated.View>
            </Animated.View>

            {/* Live pulsing endpoint dot */}
            <Animated.View
              pointerEvents="none"
              style={[styles.endDotWrap, endDotStyle]}
            >
              <Animated.View
                style={[
                  styles.endDotPulse,
                  { backgroundColor: lineColor },
                  endDotPulseStyle,
                ]}
              />
              <View
                style={[styles.endDotCore, { backgroundColor: lineColor }]}
              />
            </Animated.View>

            {/* Vertical crosshair line */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.crosshairLine,
                {
                  top: PAD_TOP,
                  height: plotHeight,
                  backgroundColor: crosshairColor,
                },
                crosshairLineStyle,
              ]}
            />

            {/* Glowing cursor dot tracking exact curve Y */}
            <Animated.View
              pointerEvents="none"
              style={[styles.crosshairDotWrap, crosshairDotStyle]}
            >
              <View
                style={[styles.crosshairHalo, { backgroundColor: haloBg }]}
              />
              <View
                style={[
                  styles.crosshairCore,
                  {
                    backgroundColor: lineColor,
                    borderColor: isDark ? '#0B0D10' : '#FFFFFF',
                  },
                ]}
              />
            </Animated.View>

            {/* Floating translucent scrub tooltip */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.tooltipOuter,
                {
                  width: TOOLTIP_WIDTH,
                  borderColor: tooltipBorder,
                },
                tooltipAnimatedStyle,
              ]}
            >
              {Platform.OS === 'ios' ? (
                <>
                  <BlurView
                    intensity={55}
                    tint={
                      isDark
                        ? 'systemChromeMaterialDark'
                        : 'systemChromeMaterialLight'
                    }
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: tooltipVeilIos },
                    ]}
                  />
                </>
              ) : (
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: tooltipBgAndroid },
                  ]}
                />
              )}
              <ScrubTooltipContent
                metricLabel={metricLabel}
                metaText={activeMetaText}
                textPrimary={pagePalette.textPrimary}
                textSecondary={pagePalette.textSecondary}
              />
            </Animated.View>
          </>
        ) : null}

        {showPeakBadge &&
        chartWidth > 0 &&
        (series.minValue !== undefined
          ? Math.abs(series.total) > 1e-6
          : series.peakValue > 0) ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.peakBadge,
              {
                top: Math.max(4, endYStatic - 12),
                right: axisHorizontalInset > 0 ? 12 : 6,
                backgroundColor: peakBadgeBg,
                borderColor: peakBadgeBorder,
              },
              peakBadgeAnimatedStyle,
            ]}
          >
            <Text
              style={[
                styles.peakBadgeText,
                { color: pagePalette.textSecondary },
              ]}
            >
              {(formatAxisValue ?? formatCompactAxisValue)(
                series.minValue !== undefined ? series.total : series.peakValue,
              )}
            </Text>
          </Animated.View>
        ) : null}

        <View
          pointerEvents="none"
          style={[
            styles.axisRow,
            { left: axisHorizontalInset, right: axisHorizontalInset },
          ]}
        >
          <Text
            style={[styles.axisLabel, { color: pagePalette.textSecondary }]}
          >
            {series.xStartLabel}
          </Text>
          <Text
            style={[styles.axisLabel, { color: pagePalette.textSecondary }]}
          >
            {series.xEndLabel}
          </Text>
        </View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
  },
  activeClipLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  endDotWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 8,
    height: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endDotPulse: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  endDotCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  crosshairLine: {
    position: 'absolute',
    left: 0,
    width: 1.25,
  },
  crosshairDotWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crosshairHalo: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  crosshairCore: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.5,
  },
  peakBadge: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  peakBadgeText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  tooltipOuter: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  tooltipInner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tooltipTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  tooltipMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  axisRow: {
    position: 'absolute',
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  axisLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
