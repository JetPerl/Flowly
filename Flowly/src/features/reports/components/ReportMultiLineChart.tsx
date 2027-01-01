import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Line, Path } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  CHART_SAMPLE_COUNT,
  buildMonotoneSplinePath,
  computeMonotoneTangents,
  evaluateMonotoneSplineY,
  resampleValues,
} from '../domain/reportChartMath';
import {
  formatCompactAxisValue,
  formatReportAmount,
  resolveDonutSegmentColor,
} from '../domain/reportSelectors';
import type { ReportMultiLineItem } from '../domain/reportTypes';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export interface ReportMultiLineChartProps {
  lines: readonly ReportMultiLineItem[];
  currencyCode: string;
  height?: number;
  axisHorizontalInset?: number;
}

const PAD_TOP = 16;
const PAD_BOTTOM = 26;
const GRID_CELL_WIDTH = 48;
const GRID_CELL_HEIGHT = 28;
const TOOLTIP_WIDTH = 176;
const MORPH_DURATION_MS = 280;
const MORPH_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const CURSOR_SPRING = { damping: 24, stiffness: 360, mass: 0.6 };

interface ComputedLineGeometry {
  key: string;
  label: string;
  color: string;
  ys: number[];
  initialPathD: string;
  endY: number;
  values: number[];
}

function interpolateLineYs(
  prevMatrix: number[][],
  nextMatrix: number[][],
  lineIdx: number,
  t: number,
  pointCount: number,
): number[] {
  'worklet';
  const nextRow = nextMatrix[lineIdx];
  if (!nextRow || nextRow.length === 0) return [];
  const prevRow = prevMatrix[lineIdx];
  const n = Math.min(pointCount, nextRow.length);
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = prevRow && i < prevRow.length ? prevRow[i] : nextRow[i];
    out[i] = a + (nextRow[i] - a) * t;
  }
  return out;
}

const AnimatedMultiLinePath = memo(function AnimatedMultiLinePathInner({
  lineIdx,
  color,
  initialPathD,
  xsSV,
  prevYsMatrixSV,
  nextYsMatrixSV,
  morphProgressSV,
}: {
  lineIdx: number;
  color: string;
  initialPathD: string;
  xsSV: SharedValue<number[]>;
  prevYsMatrixSV: SharedValue<number[][]>;
  nextYsMatrixSV: SharedValue<number[][]>;
  morphProgressSV: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => {
    const xs = xsSV.value;
    if (xs.length === 0) return { d: '' };
    const ys = interpolateLineYs(
      prevYsMatrixSV.value,
      nextYsMatrixSV.value,
      lineIdx,
      morphProgressSV.value,
      xs.length,
    );
    if (ys.length < 2) return { d: '' };
    const tangents = computeMonotoneTangents(xs, ys);
    return {
      d: buildMonotoneSplinePath(xs, ys, tangents),
    };
  });

  return (
    <AnimatedPath
      d={initialPathD}
      fill="none"
      stroke={color}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      animatedProps={animatedProps}
    />
  );
});

const AnimatedCurrencyEndDot = memo(function AnimatedCurrencyEndDotInner({
  lineIdx,
  color,
  isDark,
  plotWidthSV,
  chartWidthSV,
  baselineYSV,
  prevYsMatrixSV,
  nextYsMatrixSV,
  morphProgressSV,
  revealProgressSV,
  activeOpacitySV,
}: {
  lineIdx: number;
  color: string;
  isDark: boolean;
  plotWidthSV: SharedValue<number>;
  chartWidthSV: SharedValue<number>;
  baselineYSV: SharedValue<number>;
  prevYsMatrixSV: SharedValue<number[][]>;
  nextYsMatrixSV: SharedValue<number[][]>;
  morphProgressSV: SharedValue<number>;
  revealProgressSV: SharedValue<number>;
  activeOpacitySV: SharedValue<number>;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const nextRow = nextYsMatrixSV.value[lineIdx];
    const prevRow = prevYsMatrixSV.value[lineIdx];
    const lastIdx = nextRow ? nextRow.length - 1 : -1;
    const nextEnd = lastIdx >= 0 ? nextRow[lastIdx] : baselineYSV.value;
    const prevEnd =
      prevRow && prevRow.length > 0 ? prevRow[prevRow.length - 1] : nextEnd;
    const y = prevEnd + (nextEnd - prevEnd) * morphProgressSV.value;
    const clampedX = Math.max(
      0,
      Math.min(chartWidthSV.value - 8, plotWidthSV.value - 4),
    );
    const revealAlpha = interpolate(
      revealProgressSV.value,
      [0.78, 1],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const revealScale = interpolate(
      revealProgressSV.value,
      [0.78, 1],
      [0.4, 1],
      Extrapolation.CLAMP,
    );
    return {
      opacity:
        interpolate(activeOpacitySV.value, [0, 1], [1, 0.25]) * revealAlpha,
      transform: [
        { translateX: clampedX },
        { translateY: y - 4 },
        { scale: revealScale },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.endDot,
        {
          backgroundColor: color,
          borderColor: isDark ? '#0B0D10' : '#FFFFFF',
        },
        animatedStyle,
      ]}
    />
  );
});

const CurrencyLineCursorDot = memo(function CurrencyLineCursorDotInner({
  color,
  lineIdx,
  xsSV,
  prevYsMatrixSV,
  nextYsMatrixSV,
  morphProgressSV,
  currentXSV,
  activeOpacitySV,
  dotScaleSV,
  isDark,
  baselineYSV,
}: {
  color: string;
  lineIdx: number;
  xsSV: SharedValue<number[]>;
  prevYsMatrixSV: SharedValue<number[][]>;
  nextYsMatrixSV: SharedValue<number[][]>;
  morphProgressSV: SharedValue<number>;
  currentXSV: SharedValue<number>;
  activeOpacitySV: SharedValue<number>;
  dotScaleSV: SharedValue<number>;
  isDark: boolean;
  baselineYSV: SharedValue<number>;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const xs = xsSV.value;
    const x = currentXSV.value;
    const ys = interpolateLineYs(
      prevYsMatrixSV.value,
      nextYsMatrixSV.value,
      lineIdx,
      morphProgressSV.value,
      xs.length,
    );
    let y = baselineYSV.value;
    if (xs.length >= 2 && ys.length >= 2) {
      const tangents = computeMonotoneTangents(xs, ys);
      y = evaluateMonotoneSplineY(xs, ys, tangents, x);
    }
    return {
      opacity: activeOpacitySV.value,
      transform: [
        { translateX: x - 6 },
        { translateY: y - 6 },
        { scale: dotScaleSV.value },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.cursorDot,
        {
          backgroundColor: color,
          borderColor: isDark ? '#0B0D10' : '#FFFFFF',
        },
        animatedStyle,
      ]}
    />
  );
});

export const ReportMultiLineChart: React.FC<ReportMultiLineChartProps> = ({
  lines,
  currencyCode,
  height = 288,
  axisHorizontalInset = 14,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const reducedMotion = Boolean(useReducedMotion());
  const isDark = colors.isDark;

  const { width: windowWidth } = useWindowDimensions();
  const [chartWidth, setChartWidth] = useState(() =>
    windowWidth > 0 ? windowWidth : 0,
  );
  const [activeIndex, setActiveIndex] = useState<number>(
    CHART_SAMPLE_COUNT - 1,
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) {
      setChartWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
    }
  }, []);

  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const plotWidth = Math.max(120, chartWidth);
  const baselineY = PAD_TOP + plotHeight;

  const {
    targetXs,
    geometries,
    dateLabels,
    xStartLabel,
    xEndLabel,
    domainMaxLabel,
    ysMatrix,
  } = useMemo(() => {
    if (lines.length === 0 || chartWidth <= 0) {
      return {
        targetXs: [] as number[],
        geometries: [] as ComputedLineGeometry[],
        dateLabels: [] as string[],
        xStartLabel: '',
        xEndLabel: '',
        domainMaxLabel: '',
        ysMatrix: [] as number[][],
      };
    }

    const xs: number[] = [];
    for (let i = 0; i < CHART_SAMPLE_COUNT; i += 1) {
      xs.push((i / (CHART_SAMPLE_COUNT - 1)) * plotWidth);
    }

    const hasAutoRange = lines.some(l => l.series.minValue !== undefined);
    let globalMin = hasAutoRange ? Infinity : 0;
    let globalMax = hasAutoRange ? -Infinity : 0;

    const resampledByLine = lines.map(line => {
      const raw = line.series.points.map(p => p.value);
      const vals = resampleValues(raw, CHART_SAMPLE_COUNT);
      for (const v of vals) {
        if (v < globalMin) globalMin = v;
        if (v > globalMax) globalMax = v;
      }
      return vals;
    });

    if (!Number.isFinite(globalMin)) globalMin = 0;
    if (!Number.isFinite(globalMax)) globalMax = 0;

    let domainMin = 0;
    let domainMax = 1;
    if (hasAutoRange) {
      const span = globalMax - globalMin;
      if (span < 0.005) {
        domainMin = Math.max(0, globalMin - 1);
        domainMax = globalMax + 1;
      } else {
        domainMin =
          globalMin >= 0
            ? Math.max(0, globalMin - span * 0.14)
            : globalMin - span * 0.14;
        domainMax = globalMax + span * 0.1;
      }
    } else {
      domainMin = 0;
      domainMax = globalMax > 0 ? globalMax * 1.06 : 1;
    }
    const domainSpan = Math.max(1e-6, domainMax - domainMin);

    let monoCursor = 0;
    const built: ComputedLineGeometry[] = lines.map((line, idx) => {
      const vals = resampledByLine[idx];
      const ys = vals.map(v =>
        globalMax === 0 && globalMin === 0
          ? baselineY
          : baselineY - ((v - domainMin) / domainSpan) * plotHeight,
      );
      const tangents = computeMonotoneTangents(xs, ys);
      const pathD = buildMonotoneSplinePath(xs, ys, tangents);
      const monoIndex = line.color !== null ? -1 : monoCursor++;
      const resolvedColor = resolveDonutSegmentColor(
        { color: line.color, monoIndex },
        isDark,
      );

      return {
        key: line.key,
        label: line.label,
        color: resolvedColor,
        ys,
        initialPathD: pathD,
        endY: ys[ys.length - 1] ?? baselineY,
        values: line.series.points.map(p => p.value),
      };
    });

    const refPoints = lines[0]?.series.points ?? [];
    const labels = refPoints.map(p => p.label);

    return {
      targetXs: xs,
      geometries: built,
      dateLabels: labels,
      xStartLabel: lines[0]?.series.xStartLabel ?? '',
      xEndLabel: lines[0]?.series.xEndLabel ?? '',
      domainMaxLabel:
        Math.abs(globalMax) > 0.004 ? formatCompactAxisValue(globalMax) : '',
      ysMatrix: built.map(g => g.ys),
    };
  }, [baselineY, chartWidth, isDark, lines, plotHeight, plotWidth]);

  const xsSV = useSharedValue<number[]>(targetXs);
  const prevYsMatrixSV = useSharedValue<number[][]>(ysMatrix);
  const nextYsMatrixSV = useSharedValue<number[][]>(ysMatrix);
  const morphProgressSV = useSharedValue(1);
  const chartWidthSV = useSharedValue(chartWidth);
  const plotWidthSV = useSharedValue(plotWidth);
  const baselineYSV = useSharedValue(baselineY);
  const revealProgressSV = useSharedValue(reducedMotion ? 1 : 0);

  const isActiveSV = useSharedValue(0);
  const isPinnedTapSV = useSharedValue(0);
  const activeOpacitySV = useSharedValue(0);
  const currentXSV = useSharedValue(plotWidth);
  const currentIndexSV = useSharedValue(Math.max(0, dateLabels.length - 1));
  const pointCountSV = useSharedValue(dateLabels.length);
  const lastHapticMsRef = useRef(0);

  const hasStartedRevealRef = useRef(false);
  const committedYsByKeyRef = useRef<Map<string, number[]>>(new Map());
  const committedKeysRef = useRef<string[]>([]);

  // One-time initial clip-reveal animation
  useEffect(() => {
    if (chartWidth <= 0 || hasStartedRevealRef.current) return;
    hasStartedRevealRef.current = true;
    if (reducedMotion) {
      revealProgressSV.value = 1;
      return;
    }
    revealProgressSV.value = withTiming(1, {
      duration: 620,
      easing: Easing.out(Easing.cubic),
    });
  }, [chartWidth, reducedMotion, revealProgressSV]);

  // Smooth curve morphing on period or mode change without resetting reveal
  useEffect(() => {
    xsSV.value = targetXs;
    chartWidthSV.value = chartWidth;
    plotWidthSV.value = plotWidth;
    baselineYSV.value = baselineY;
    pointCountSV.value = dateLabels.length;

    if (geometries.length === 0) return;

    const committedMap = committedYsByKeyRef.current;
    const prevKeys = committedKeysRef.current;
    const isInitialCommit = committedMap.size === 0 || prevKeys.length === 0;
    const keysChanged =
      prevKeys.length !== geometries.length ||
      geometries.some((g, i) => prevKeys[i] !== g.key);
    const hasChanged =
      isInitialCommit ||
      keysChanged ||
      geometries.some(g => {
        const prev = committedMap.get(g.key);
        if (!prev || prev.length !== g.ys.length) return true;
        return g.ys.some((v, i) => Math.abs(v - prev[i]) > 1e-4);
      });

    if (isInitialCommit || !hasChanged || reducedMotion) {
      const nextMap = new Map<string, number[]>();
      for (const g of geometries) {
        nextMap.set(g.key, g.ys);
      }
      committedYsByKeyRef.current = nextMap;
      committedKeysRef.current = geometries.map(g => g.key);
      cancelAnimation(morphProgressSV);
      prevYsMatrixSV.value = ysMatrix;
      nextYsMatrixSV.value = ysMatrix;
      morphProgressSV.value = 1;
      return;
    }

    isPinnedTapSV.value = 0;
    isActiveSV.value = 0;
    activeOpacitySV.value = 0;

    // Snapshot live mid-morph positions by key so toggling currencies never jumps
    const p = morphProgressSV.value;
    const prevMat = prevYsMatrixSV.value;
    const nextMat = nextYsMatrixSV.value;
    const snapshotMatrix: number[][] = geometries.map(g => {
      const prevIdx = prevKeys.indexOf(g.key);
      if (prevIdx < 0) {
        return g.ys.map(() => baselineY);
      }
      const prevRow = prevMat[prevIdx] ?? committedMap.get(g.key);
      const nextRow = nextMat[prevIdx] ?? prevRow;
      if (!prevRow || !nextRow || nextRow.length !== g.ys.length) {
        return g.ys.map(() => baselineY);
      }
      return g.ys.map((_, i) => {
        const a = prevRow[i] ?? g.ys[i];
        const b = nextRow[i] ?? g.ys[i];
        return a + (b - a) * p;
      });
    });

    const nextMap = new Map<string, number[]>();
    for (const g of geometries) {
      nextMap.set(g.key, g.ys);
    }
    committedYsByKeyRef.current = nextMap;
    committedKeysRef.current = geometries.map(g => g.key);

    cancelAnimation(morphProgressSV);
    prevYsMatrixSV.value = snapshotMatrix;
    nextYsMatrixSV.value = ysMatrix;
    morphProgressSV.value = 0;
    morphProgressSV.value = withTiming(1, {
      duration: MORPH_DURATION_MS,
      easing: MORPH_EASING,
    });
  }, [
    activeOpacitySV,
    baselineY,
    baselineYSV,
    chartWidth,
    chartWidthSV,
    geometries,
    isActiveSV,
    isPinnedTapSV,
    morphProgressSV,
    nextYsMatrixSV,
    plotWidth,
    plotWidthSV,
    pointCountSV,
    dateLabels.length,
    prevYsMatrixSV,
    reducedMotion,
    targetXs,
    xsSV,
    ysMatrix,
  ]);

  useEffect(() => {
    return () => {
      cancelAnimation(morphProgressSV);
      cancelAnimation(revealProgressSV);
    };
  }, [morphProgressSV, revealProgressSV]);

  const notifyIndex = useCallback((idx: number) => {
    setActiveIndex(idx);
    const now = Date.now();
    if (now - lastHapticMsRef.current >= 40) {
      lastHapticMsRef.current = now;
      Haptics.selectionAsync().catch(() => {});
    }
  }, []);

  useAnimatedReaction(
    () => (isActiveSV.value > 0.5 ? currentIndexSV.value : -1),
    (next, prev) => {
      if (next >= 0 && next !== prev) {
        scheduleOnRN(notifyIndex, next);
      }
    },
    [notifyIndex],
  );

  const updateScrubPosition = useCallback(
    (x: number) => {
      'worklet';
      const pw = Math.max(1, plotWidthSV.value);
      const clampedX = Math.max(0, Math.min(pw, x));
      currentXSV.value = clampedX;
      const maxIdx = Math.max(0, pointCountSV.value - 1);
      currentIndexSV.value = Math.max(
        0,
        Math.min(maxIdx, Math.round((clampedX / pw) * maxIdx)),
      );
    },
    [currentIndexSV, currentXSV, plotWidthSV, pointCountSV],
  );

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

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onEnd((event, success) => {
          if (!success) return;
          if (isPinnedTapSV.value > 0.5) {
            isPinnedTapSV.value = 0;
            isActiveSV.value = 0;
            activeOpacitySV.value = withTiming(0, { duration: 160 });
            return;
          }
          isPinnedTapSV.value = 1;
          updateScrubPosition(event.x);
          isActiveSV.value = 1;
          activeOpacitySV.value = withTiming(1, { duration: 130 });
        }),
    [activeOpacitySV, isActiveSV, isPinnedTapSV, updateScrubPosition],
  );

  const composedGesture = useMemo(
    () => Gesture.Race(panGesture, tapGesture),
    [panGesture, tapGesture],
  );

  const dotScaleSV = useDerivedValue<number>(() =>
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

  const crosshairStyle = useAnimatedStyle(() => ({
    opacity: activeOpacitySV.value,
    transform: [{ translateX: currentXSV.value }],
  }));

  const tooltipStyle = useAnimatedStyle(() => {
    const cw = chartWidthSV.value;
    const x = currentXSV.value;
    const flipLeft = x > cw * 0.54;
    const tx = flipLeft
      ? Math.max(8, x - TOOLTIP_WIDTH - 14)
      : Math.min(Math.max(8, cw - TOOLTIP_WIDTH - 8), x + 14);
    return {
      opacity: activeOpacitySV.value,
      transform: [{ translateX: tx }],
    };
  });

  const gridStroke = isDark
    ? 'rgba(255, 255, 255, 0.11)'
    : 'rgba(15, 23, 42, 0.07)';
  const crosshairColor = isDark
    ? 'rgba(255, 255, 255, 0.65)'
    : 'rgba(17, 24, 39, 0.45)';
  const tooltipBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 23, 42, 0.10)';
  const tooltipBgAndroid = isDark
    ? 'rgba(28, 28, 32, 0.92)'
    : 'rgba(255, 255, 255, 0.95)';
  const tooltipVeilIos = isDark
    ? 'rgba(24, 24, 28, 0.46)'
    : 'rgba(255, 255, 255, 0.60)';

  const hSteps = Math.max(7, Math.round(plotHeight / GRID_CELL_HEIGHT));
  const vSteps = Math.max(7, Math.round(chartWidth / GRID_CELL_WIDTH));
  const activeDate =
    dateLabels[activeIndex] ?? dateLabels[dateLabels.length - 1] ?? '';

  return (
    <View style={styles.outerWrap}>
      <GestureDetector gesture={composedGesture}>
        <View onLayout={handleLayout} style={[styles.container, { height }]}>
          {chartWidth > 0 ? (
            <>
              {/* Background grid */}
              <Svg
                width={chartWidth}
                height={height}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              >
                {Array.from({ length: hSteps + 1 }, (_, i) => {
                  const y = PAD_TOP + (plotHeight / hSteps) * i;
                  return (
                    <Line
                      key={`h-${i}`}
                      x1={0}
                      y1={y}
                      x2={chartWidth}
                      y2={y}
                      stroke={gridStroke}
                      strokeWidth={StyleSheet.hairlineWidth}
                    />
                  );
                })}
                {Array.from({ length: vSteps + 1 }, (_, i) => {
                  const x = (plotWidth / vSteps) * i;
                  return (
                    <Line
                      key={`v-${i}`}
                      x1={x}
                      y1={PAD_TOP}
                      x2={x}
                      y2={baselineY}
                      stroke={gridStroke}
                      strokeWidth={StyleSheet.hairlineWidth}
                    />
                  );
                })}
              </Svg>

              {/* Base morphed curves (dims softly while scrubbing) */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.clipLayer,
                  { width: chartWidth, height },
                  baseLayerRevealOuterStyle,
                ]}
              >
                <Animated.View
                  style={[
                    { width: chartWidth, height },
                    baseLayerRevealInnerStyle,
                  ]}
                >
                  <Svg width={chartWidth} height={height}>
                    {geometries.map((g, idx) => (
                      <AnimatedMultiLinePath
                        key={`base-${g.key}`}
                        lineIdx={idx}
                        color={g.color}
                        initialPathD={g.initialPathD}
                        xsSV={xsSV}
                        prevYsMatrixSV={prevYsMatrixSV}
                        nextYsMatrixSV={nextYsMatrixSV}
                        morphProgressSV={morphProgressSV}
                      />
                    ))}
                  </Svg>
                </Animated.View>
              </Animated.View>

              {/* Active scrubbed highlight layer (full brightness left of finger) */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.clipLayer,
                  { width: chartWidth, height },
                  activeClipOuterStyle,
                ]}
              >
                <Animated.View
                  style={[{ width: chartWidth, height }, activeClipInnerStyle]}
                >
                  <Svg width={chartWidth} height={height}>
                    {geometries.map((g, idx) => (
                      <AnimatedMultiLinePath
                        key={`active-${g.key}`}
                        lineIdx={idx}
                        color={g.color}
                        initialPathD={g.initialPathD}
                        xsSV={xsSV}
                        prevYsMatrixSV={prevYsMatrixSV}
                        nextYsMatrixSV={nextYsMatrixSV}
                        morphProgressSV={morphProgressSV}
                      />
                    ))}
                  </Svg>
                </Animated.View>
              </Animated.View>

              {/* Animated end dots */}
              {geometries.map((g, idx) => (
                <AnimatedCurrencyEndDot
                  key={`end-${g.key}`}
                  lineIdx={idx}
                  color={g.color}
                  isDark={isDark}
                  plotWidthSV={plotWidthSV}
                  chartWidthSV={chartWidthSV}
                  baselineYSV={baselineYSV}
                  prevYsMatrixSV={prevYsMatrixSV}
                  nextYsMatrixSV={nextYsMatrixSV}
                  morphProgressSV={morphProgressSV}
                  revealProgressSV={revealProgressSV}
                  activeOpacitySV={activeOpacitySV}
                />
              ))}

              {/* Vertical crosshair */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.crosshairLine,
                  {
                    top: PAD_TOP,
                    height: plotHeight,
                    backgroundColor: crosshairColor,
                  },
                  crosshairStyle,
                ]}
              />

              {/* Continuous spline-tracking colored cursor dots */}
              {geometries.map((g, idx) => (
                <CurrencyLineCursorDot
                  key={`dot-${g.key}`}
                  color={g.color}
                  lineIdx={idx}
                  xsSV={xsSV}
                  prevYsMatrixSV={prevYsMatrixSV}
                  nextYsMatrixSV={nextYsMatrixSV}
                  morphProgressSV={morphProgressSV}
                  currentXSV={currentXSV}
                  activeOpacitySV={activeOpacitySV}
                  dotScaleSV={dotScaleSV}
                  isDark={isDark}
                  baselineYSV={baselineYSV}
                />
              ))}

              {/* Floating translucent scrub tooltip */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.tooltipOuter,
                  {
                    top: PAD_TOP + 6,
                    width: TOOLTIP_WIDTH,
                    borderColor: tooltipBorder,
                  },
                  tooltipStyle,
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
                <View style={styles.tooltipInner}>
                  <Text
                    style={[
                      styles.tooltipDate,
                      { color: pagePalette.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {activeDate}
                  </Text>
                  {geometries.slice(0, 5).map(g => {
                    const val =
                      g.values[activeIndex] ?? g.values[g.values.length - 1] ?? 0;
                    return (
                      <View key={`tt-${g.key}`} style={styles.tooltipRow}>
                        <View
                          style={[
                            styles.tooltipDot,
                            { backgroundColor: g.color },
                          ]}
                        />
                        <Text
                          style={[
                            styles.tooltipCode,
                            { color: pagePalette.textSecondary },
                          ]}
                        >
                          {g.label}
                        </Text>
                        <Text
                          style={[
                            styles.tooltipVal,
                            { color: pagePalette.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {formatReportAmount(val, currencyCode)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </Animated.View>

              {domainMaxLabel ? (
                <Text
                  pointerEvents="none"
                  style={[
                    styles.maxLabel,
                    {
                      right: axisHorizontalInset > 0 ? 12 : 6,
                      color: pagePalette.textSecondary,
                    },
                  ]}
                >
                  {domainMaxLabel}
                </Text>
              ) : null}

              <View
                pointerEvents="none"
                style={[
                  styles.axisRow,
                  { left: axisHorizontalInset, right: axisHorizontalInset },
                ]}
              >
                <Text
                  style={[
                    styles.axisLabel,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  {xStartLabel}
                </Text>
                <Text
                  style={[
                    styles.axisLabel,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  {xEndLabel}
                </Text>
              </View>
            </>
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    width: '100%',
  },
  container: {
    width: '100%',
    position: 'relative',
  },
  clipLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  endDot: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  crosshairLine: {
    position: 'absolute',
    left: 0,
    width: 1,
  },
  cursorDot: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  tooltipOuter: {
    position: 'absolute',
    left: 0,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tooltipInner: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 3,
  },
  tooltipDate: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    marginBottom: 2,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tooltipDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  tooltipCode: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  tooltipVal: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginLeft: 'auto',
  },
  maxLabel: {
    position: 'absolute',
    top: 4,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  axisRow: {
    position: 'absolute',
    bottom: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  axisLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
  },
});

export default ReportMultiLineChart;
