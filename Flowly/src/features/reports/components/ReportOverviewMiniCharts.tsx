import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  CHART_SAMPLE_COUNT,
  buildMonotoneAreaPath,
  buildMonotoneSplinePath,
  buildStackedSegmentPath,
  buildVerticalBarPath,
  computeBarScale,
  computeDonutArcAngles,
  computeMonotoneTangents,
  describeDonutArcPath,
  resampleValues,
} from '../domain/reportChartMath';
import { resolveDonutSegmentColor } from '../domain/reportSelectors';
import type {
  ReportBarStackSegment,
  ReportBucketPoint,
  ReportDonutSegment,
  ReportLineSeries,
  ReportMultiLineItem,
} from '../domain/reportTypes';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const BAR_PAD_TOP = 8;
const BAR_PAD_BOTTOM = 22;
const MORPH_DURATION_MS = 280;
const BAR_ENTER_DURATION_MS = 360;
const MORPH_EASING = Easing.bezier(0.22, 1, 0.36, 1);

interface AnimatedPreviewBarProps {
  index: number;
  centerX: number;
  zeroY: number;
  zeroYSV: SharedValue<number>;
  barWidth: number;
  targetSignedHeight: number;
  cornerRadius: number;
  isCashflow: boolean;
  positiveColor: string;
  stackSegments?: readonly ReportBarStackSegment[];
}

const AnimatedPreviewStackSegment: React.FC<{
  centerX: number;
  barWidth: number;
  zeroY: number;
  zeroYSV: SharedValue<number>;
  signedHeightSV: SharedValue<number>;
  startFrac: number;
  endFrac: number;
  topRadius: number;
  color: string;
}> = memo(function AnimatedPreviewStackSegmentInner({
  centerX,
  barWidth,
  zeroY,
  zeroYSV,
  signedHeightSV,
  startFrac,
  endFrac,
  topRadius,
  color,
}) {
  const animatedProps = useAnimatedProps(() => {
    const h = signedHeightSV.value;
    if (h <= 0.5) return { d: '', fillOpacity: 0 };
    const segH = h * (endFrac - startFrac);
    const yBottom = zeroYSV.value - h * startFrac;
    return {
      d: buildStackedSegmentPath(
        centerX - barWidth * 0.5,
        yBottom,
        barWidth,
        segH,
        topRadius,
      ),
      fillOpacity: 1,
    };
  });

  return (
    <AnimatedPath
      d={buildStackedSegmentPath(
        centerX - barWidth * 0.5,
        zeroY,
        barWidth,
        0,
        topRadius,
      )}
      fill={color}
      fillOpacity={0}
      animatedProps={animatedProps}
    />
  );
});

const AnimatedPreviewBar: React.FC<AnimatedPreviewBarProps> = memo(
  function AnimatedPreviewBarInner({
    index,
    centerX,
    zeroY,
    zeroYSV,
    barWidth,
    targetSignedHeight,
    cornerRadius,
    isCashflow,
    positiveColor,
    stackSegments,
  }) {
    const signedHeightSV = useSharedValue(0);
    const hasMountedRef = useRef(false);

    useEffect(() => {
      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        const stagger = Math.min(index, 24) * 8;
        signedHeightSV.value = withDelay(
          stagger,
          withTiming(targetSignedHeight, {
            duration: BAR_ENTER_DURATION_MS,
            easing: MORPH_EASING,
          }),
        );
        return;
      }

      signedHeightSV.value = withTiming(targetSignedHeight, {
        duration: MORPH_DURATION_MS,
        easing: MORPH_EASING,
      });
    }, [index, signedHeightSV, targetSignedHeight]);

    const pathD = useDerivedValue(
      () =>
        buildVerticalBarPath(
          centerX - barWidth * 0.5,
          zeroYSV.value,
          barWidth,
          signedHeightSV.value,
          cornerRadius,
        ),
      [barWidth, centerX, cornerRadius, signedHeightSV, zeroYSV],
    );

    const posProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value > 0.5 ? 1 : 0,
    }));

    const negProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value < -0.5 ? 1 : 0,
    }));

    const initialD = useMemo(
      () =>
        buildVerticalBarPath(
          centerX - barWidth * 0.5,
          zeroY,
          barWidth,
          targetSignedHeight,
          cornerRadius,
        ),
      [barWidth, centerX, cornerRadius, targetSignedHeight, zeroY],
    );

    const isStackedMode = stackSegments !== undefined;

    const normalizedStacks = useMemo(() => {
      if (!stackSegments || stackSegments.length === 0) return null;
      const pos = stackSegments.filter(s => s.amount > 0.004);
      const total = pos.reduce((sum, s) => sum + s.amount, 0);
      if (pos.length === 0 || total <= 0) return null;
      let cursor = 0;
      return pos.map((s, idx) => {
        const startFrac = cursor;
        const endFrac =
          idx === pos.length - 1 ? 1 : cursor + s.amount / total;
        cursor = endFrac;
        return {
          key: s.key,
          color: s.color,
          startFrac,
          endFrac,
          isTop: idx === pos.length - 1,
        };
      });
    }, [stackSegments]);

    const lastNormalizedStacksRef = useRef<typeof normalizedStacks>(null);
    useEffect(() => {
      if (!isStackedMode) {
        lastNormalizedStacksRef.current = null;
      } else if (normalizedStacks) {
        lastNormalizedStacksRef.current = normalizedStacks;
      }
    }, [isStackedMode, normalizedStacks]);

    const displayStacks = isStackedMode
      ? (normalizedStacks ?? lastNormalizedStacksRef.current)
      : null;

    if (isStackedMode && targetSignedHeight >= 0) {
      return displayStacks ? (
        <>
          {displayStacks.map(seg => (
            <AnimatedPreviewStackSegment
              key={seg.key}
              centerX={centerX}
              barWidth={barWidth}
              zeroY={zeroY}
              zeroYSV={zeroYSV}
              signedHeightSV={signedHeightSV}
              startFrac={seg.startFrac}
              endFrac={seg.endFrac}
              topRadius={seg.isTop ? cornerRadius : 0}
              color={seg.color}
            />
          ))}
        </>
      ) : null;
    }

    return (
      <>
        <AnimatedPath
          d={initialD}
          fill={positiveColor}
          fillOpacity={targetSignedHeight > 0.5 ? 1 : 0}
          animatedProps={posProps}
        />
        {isCashflow ? (
          <AnimatedPath
            d={initialD}
            fill="#FF4D5E"
            fillOpacity={targetSignedHeight < -0.5 ? 1 : 0}
            animatedProps={negProps}
          />
        ) : null}
      </>
    );
  },
);

export interface OverviewBarPreviewProps {
  buckets: readonly ReportBucketPoint[];
  mode: 'expense' | 'income' | 'cashflow' | 'balance';
  width?: number;
  initialWidth?: number;
  height?: number;
  showAxisLabels?: boolean;
}

export const OverviewBarPreview: React.FC<OverviewBarPreviewProps> = memo(
  function OverviewBarPreviewInner({
    buckets,
    mode,
    width,
    initialWidth = 0,
    height = 132,
    showAxisLabels = false,
  }) {
    const colors = useThemeColors();
    const pagePalette = usePagePalette();
    const isDark = colors.isDark;
    const isCashflow = mode === 'cashflow';
    const isBalance = mode === 'balance';

    const [measuredWidth, setMeasuredWidth] = useState(() =>
      initialWidth > 0 ? initialWidth : 0,
    );
    const chartWidth =
      typeof width === 'number' && width > 0 ? width : measuredWidth;

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (typeof width === 'number' && width > 0) return;
        const w = event.nativeEvent.layout.width;
        if (w > 0) {
          setMeasuredWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
        }
      },
      [width],
    );

    const values = useMemo(
      () =>
        buckets.map(b =>
          mode === 'cashflow'
            ? b.net
            : mode === 'balance'
              ? (b.closingBalance ?? 0)
              : mode === 'income'
                ? b.income
                : b.expense,
        ),
      [buckets, mode],
    );

    const hasSigned = useMemo(
      () => isCashflow || (isBalance && values.some(v => v < -0.004)),
      [isBalance, isCashflow, values],
    );

    const isCompact = height < 90;
    const padTop = showAxisLabels ? BAR_PAD_TOP : 6;
    const padBottom = showAxisLabels ? BAR_PAD_BOTTOM : 6;
    const plotHeight = Math.max(32, height - padTop - padBottom);
    const scale = useMemo(
      () => computeBarScale(values, hasSigned, plotHeight, padTop),
      [hasSigned, padTop, plotHeight, values],
    );
    const zeroY = scale.zeroY;
    const zeroYSV = useSharedValue(zeroY);

    useEffect(() => {
      zeroYSV.value = withTiming(zeroY, {
        duration: MORPH_DURATION_MS,
        easing: MORPH_EASING,
      });
    }, [zeroY, zeroYSV]);

    const gridTicks = useMemo(() => {
      if (!hasSigned && height < 100) {
        const divisions = 3;
        return Array.from({ length: divisions + 1 }, (_, idx) => ({
          y: padTop + (plotHeight / divisions) * idx,
          isZero: idx === divisions,
        }));
      }
      return scale.ticks;
    }, [hasSigned, height, padTop, plotHeight, scale.ticks]);

    const count = Math.max(1, buckets.length);
    const slotWidth = chartWidth / count;
    const barWidth = Math.min(
      isCompact ? 14 : 20,
      Math.max(1.8, Math.min(slotWidth - 1.2, slotWidth * 0.6)),
    );
    const cornerRadius = Math.min(3.5, barWidth * 0.42);

    const barHeights = useMemo(() => {
      const positiveSpace = Math.max(0, zeroY - padTop);
      const negativeSpace = Math.max(0, padTop + plotHeight - zeroY);

      return values.map(v => {
        if (!Number.isFinite(v) || Math.abs(v) <= 0.004) {
          return 0;
        }
        if (v > 0) {
          return Math.max(
            4,
            (v / Math.max(1e-6, scale.domainPos)) * positiveSpace,
          );
        }
        if (!hasSigned) {
          return 0;
        }
        return -Math.max(
          4,
          (Math.abs(v) / Math.max(1e-6, scale.domainNeg)) * negativeSpace,
        );
      });
    }, [
      hasSigned,
      padTop,
      plotHeight,
      scale.domainNeg,
      scale.domainPos,
      values,
      zeroY,
    ]);

    const positiveColor =
      isCashflow || mode === 'income'
        ? '#22C55E'
        : isBalance
          ? isDark
            ? '#60A5FA'
            : '#2563EB'
          : isDark
            ? '#E5E7EB'
            : '#111827';
    const gridStroke = isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(15, 23, 42, 0.06)';
    const zeroStroke = isDark
      ? 'rgba(255, 255, 255, 0.34)'
      : 'rgba(15, 23, 42, 0.24)';

    const labelStep = buckets.length > 6 ? Math.ceil(buckets.length / 6) : 1;

    return (
      <View
        pointerEvents="none"
        onLayout={handleLayout}
        style={[
          styles.container,
          typeof width === 'number' && width > 0 ? { width } : null,
          { height },
        ]}
      >
        {chartWidth > 0 ? (
          <>
            <Svg width={chartWidth} height={height}>
              {gridTicks.map((tick, idx) => (
                <Line
                  key={`tick-${idx}`}
                  x1={0}
                  y1={tick.y}
                  x2={chartWidth}
                  y2={tick.y}
                  stroke={tick.isZero ? zeroStroke : gridStroke}
                  strokeWidth={tick.isZero ? 1 : StyleSheet.hairlineWidth}
                  strokeDasharray={
                    tick.isZero && hasSigned ? '2 3' : undefined
                  }
                />
              ))}

              {buckets.map((bucket, idx) => {
                const centerX = slotWidth * idx + slotWidth * 0.5;
                return (
                  <AnimatedPreviewBar
                    key={bucket.key}
                    index={idx}
                    centerX={centerX}
                    zeroY={zeroY}
                    zeroYSV={zeroYSV}
                    barWidth={barWidth}
                    targetSignedHeight={barHeights[idx] ?? 0}
                    cornerRadius={cornerRadius}
                    isCashflow={hasSigned}
                    positiveColor={bucket.color || positiveColor}
                    stackSegments={bucket.stackSegments}
                  />
                );
              })}
            </Svg>

            {showAxisLabels ? (
              <View style={styles.xLabelsRow}>
                {buckets.map((bucket, idx) => {
                  const show =
                    idx === 0 ||
                    idx === buckets.length - 1 ||
                    idx % labelStep === 0;
                  return (
                    <View key={bucket.key} style={styles.xLabelSlot}>
                      {show ? (
                        <Text
                          style={[
                            styles.axisLabel,
                            { color: pagePalette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {bucket.label}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
  },
  xLabelsRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  xLabelSlot: {
    flex: 1,
    alignItems: 'center',
  },
  axisLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface OverviewLinePreviewProps {
  series: ReportLineSeries;
  width?: number;
  initialWidth?: number;
  height?: number;
  color?: string;
}

export const OverviewLinePreview: React.FC<OverviewLinePreviewProps> = memo(
  function OverviewLinePreviewInner({
    series,
    width,
    initialWidth = 0,
    height = 132,
    color,
  }) {
    const colors = useThemeColors();
    const reducedMotion = Boolean(useReducedMotion());
    const isDark = colors.isDark;
    const rawId = useId();
    const gradId = `ov-line-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const [measuredWidth, setMeasuredWidth] = useState(() =>
      initialWidth > 0 ? initialWidth : 0,
    );
    const chartWidth =
      typeof width === 'number' && width > 0 ? width : measuredWidth;

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (typeof width === 'number' && width > 0) return;
        const w = event.nativeEvent.layout.width;
        if (w > 0) {
          setMeasuredWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
        }
      },
      [width],
    );

    const strokeColor = color ?? (isDark ? '#60A5FA' : '#2563EB');
    const padTop = height < 90 ? 6 : 10;
    const padBottom = height < 90 ? 6 : 10;
    const dotHaloHalf = 5;
    const plotWidth = Math.max(10, chartWidth - dotHaloHalf);
    const plotHeight = Math.max(24, height - padTop - padBottom);
    const baselineY = padTop + plotHeight;

    const { targetXs, targetYs, initialLinePath, initialAreaPath } = useMemo(() => {
      const sampleCount = CHART_SAMPLE_COUNT;
      const xs: number[] = new Array(sampleCount);
      for (let i = 0; i < sampleCount; i += 1) {
        xs[i] = (i / (sampleCount - 1)) * plotWidth;
      }

      const rawValues = series.points.map(p => p.value);
      const resampled = resampleValues(rawValues, sampleCount);
      const ys: number[] = new Array(sampleCount);

      if (series.minValue !== undefined) {
        const minVal = series.minValue;
        const maxVal = series.peakValue;
        const span = maxVal - minVal;
        if (span < 0.005) {
          const flatY =
            Math.abs(maxVal) < 0.005 ? baselineY : baselineY - plotHeight * 0.55;
          for (let i = 0; i < sampleCount; i += 1) {
            ys[i] = flatY;
          }
        } else {
          const padB = span * 0.14;
          const padT = span * 0.1;
          const domainMin =
            minVal >= 0 ? Math.max(0, minVal - padB) : minVal - padB;
          const domainMax = maxVal + padT;
          const domainSpan = Math.max(1e-6, domainMax - domainMin);
          for (let i = 0; i < sampleCount; i += 1) {
            ys[i] =
              baselineY - ((resampled[i] - domainMin) / domainSpan) * plotHeight;
          }
        }
      } else {
        const maxValue = series.peakValue > 0 ? series.peakValue * 1.08 : 1;
        for (let i = 0; i < sampleCount; i += 1) {
          ys[i] =
            series.peakValue > 0
              ? baselineY - (resampled[i] / maxValue) * plotHeight
              : baselineY;
        }
      }

      const tangents = computeMonotoneTangents(xs, ys);
      return {
        targetXs: xs,
        targetYs: ys,
        initialLinePath: chartWidth > 0 ? buildMonotoneSplinePath(xs, ys, tangents) : '',
        initialAreaPath:
          chartWidth > 0 ? buildMonotoneAreaPath(xs, ys, baselineY, tangents) : '',
      };
    }, [baselineY, chartWidth, plotHeight, plotWidth, series]);

    const xsSV = useSharedValue<number[]>(targetXs);
    const prevYsSV = useSharedValue<number[]>(targetYs);
    const nextYsSV = useSharedValue<number[]>(targetYs);
    const morphSV = useSharedValue(1);
    const hasMountedRef = useRef(false);

    useEffect(() => {
      xsSV.value = targetXs;
      if (!hasMountedRef.current || reducedMotion) {
        hasMountedRef.current = true;
        cancelAnimation(morphSV);
        prevYsSV.value = targetYs;
        nextYsSV.value = targetYs;
        morphSV.value = 1;
        return;
      }
      prevYsSV.value = nextYsSV.value;
      nextYsSV.value = targetYs;
      morphSV.value = 0;
      morphSV.value = withTiming(1, {
        duration: MORPH_DURATION_MS,
        easing: MORPH_EASING,
      });
    }, [morphSV, nextYsSV, prevYsSV, reducedMotion, targetXs, targetYs, xsSV]);

    useEffect(() => {
      return () => {
        cancelAnimation(morphSV);
      };
    }, [morphSV]);

    const derivedGeometry = useDerivedValue(() => {
      const xs = xsSV.value;
      const a = prevYsSV.value;
      const b = nextYsSV.value;
      const t = morphSV.value;
      const n = Math.min(xs.length, b.length);
      if (n === 0) return { lineD: '', areaD: '', endX: 0, endY: baselineY };
      const ys: number[] = new Array(n);
      for (let i = 0; i < n; i += 1) {
        const y0 = a[i] ?? b[i];
        ys[i] = y0 + (b[i] - y0) * t;
      }
      const tangents = computeMonotoneTangents(xs, ys);
      return {
        lineD: buildMonotoneSplinePath(xs, ys, tangents),
        areaD: buildMonotoneAreaPath(xs, ys, baselineY, tangents),
        endX: xs[n - 1] ?? 0,
        endY: ys[n - 1] ?? baselineY,
      };
    }, [baselineY, morphSV, nextYsSV, prevYsSV, xsSV]);

    const lineProps = useAnimatedProps(() => ({ d: derivedGeometry.value.lineD }));
    const areaProps = useAnimatedProps(() => ({ d: derivedGeometry.value.areaD }));
    const dotProps = useAnimatedProps(() => ({
      cx: derivedGeometry.value.endX,
      cy: derivedGeometry.value.endY,
    }));

    const gridStroke = isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(15, 23, 42, 0.06)';
    const endXStatic = targetXs[targetXs.length - 1] ?? plotWidth;
    const endYStatic = targetYs[targetYs.length - 1] ?? baselineY;

    return (
      <View
        pointerEvents="none"
        onLayout={handleLayout}
        style={[
          styles.container,
          typeof width === 'number' && width > 0 ? { width } : null,
          { height },
        ]}
      >
        {chartWidth > 0 ? (
          <Svg width={chartWidth} height={height}>
            <Defs>
              <SvgLinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop
                  offset="0"
                  stopColor={strokeColor}
                  stopOpacity={isDark ? '0.32' : '0.18'}
                />
                <Stop
                  offset="0.6"
                  stopColor={strokeColor}
                  stopOpacity={isDark ? '0.10' : '0.05'}
                />
                <Stop offset="1" stopColor={strokeColor} stopOpacity="0" />
              </SvgLinearGradient>
            </Defs>

            {[0, 1, 2, 3].map(idx => {
              const y = padTop + (plotHeight / 3) * idx;
              return (
                <Line
                  key={`hl-${idx}`}
                  x1={0}
                  y1={y}
                  x2={plotWidth}
                  y2={y}
                  stroke={gridStroke}
                  strokeWidth={StyleSheet.hairlineWidth}
                />
              );
            })}

            <AnimatedPath
              d={initialAreaPath}
              fill={`url(#${gradId})`}
              animatedProps={areaProps}
            />
            <AnimatedPath
              d={initialLinePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              animatedProps={lineProps}
            />
            <AnimatedCircle
              cx={endXStatic}
              cy={endYStatic}
              r={3.5}
              fill={strokeColor}
              animatedProps={dotProps}
            />
          </Svg>
        ) : null}
      </View>
    );
  },
);

export interface OverviewDonutPreviewProps {
  segments: readonly ReportDonutSegment[];
  width?: number;
  initialWidth?: number;
  height?: number;
}

export const OverviewDonutPreview: React.FC<OverviewDonutPreviewProps> = memo(
  function OverviewDonutPreviewInner({
    segments,
    width,
    initialWidth = 0,
    height = 132,
  }) {
    const colors = useThemeColors();
    const isDark = colors.isDark;

    const [measuredWidth, setMeasuredWidth] = useState(() =>
      initialWidth > 0 ? initialWidth : 0,
    );
    const chartWidth =
      typeof width === 'number' && width > 0 ? width : measuredWidth;

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (typeof width === 'number' && width > 0) return;
        const w = event.nativeEvent.layout.width;
        if (w > 0) {
          setMeasuredWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
        }
      },
      [width],
    );

    const diameter = Math.max(40, Math.min(chartWidth, height) - 4);
    const strokeWidth = diameter >= 100 ? 10 : 7;
    const visualGapPx = diameter >= 100 ? 5 : 3.5;
    const radius = Math.max(10, (diameter - strokeWidth) / 2);
    const cx = chartWidth / 2;
    const cy = height / 2;

    const arcs = useMemo(() => {
      if (chartWidth <= 0 || segments.length === 0) return [];
      const layouts = computeDonutArcAngles(
        segments,
        radius,
        strokeWidth,
        visualGapPx,
      );
      const segMap = new Map(segments.map(s => [s.key, s]));
      return layouts
        .map(layout => {
          const seg = segMap.get(layout.key);
          if (!seg) return null;
          const d = describeDonutArcPath(
            cx,
            cy,
            radius,
            layout.startAngle,
            layout.endAngle,
          );
          if (!d) return null;
          return {
            key: layout.key,
            d,
            color: resolveDonutSegmentColor(seg, isDark),
          };
        })
        .filter((item): item is { key: string; d: string; color: string } =>
          Boolean(item),
        );
    }, [chartWidth, cx, cy, isDark, radius, segments, strokeWidth, visualGapPx]);

    const trackColor = isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(15, 23, 42, 0.07)';

    return (
      <View
        pointerEvents="none"
        onLayout={handleLayout}
        style={[
          styles.container,
          typeof width === 'number' && width > 0 ? { width } : null,
          { height },
        ]}
      >
        {chartWidth > 0 ? (
          <Svg width={chartWidth} height={height}>
            {arcs.length === 0 ? (
              <Circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={trackColor}
                strokeWidth={strokeWidth}
              />
            ) : (
              arcs.map(arc => (
                <Path
                  key={arc.key}
                  d={arc.d}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                />
              ))
            )}
          </Svg>
        ) : null}
      </View>
    );
  },
);

const AnimatedMiniCurrencyLine: React.FC<{
  xs: number[];
  ys: number[];
  baselineY: number;
  color: string;
  initialPathD: string;
  endX: number;
  endY: number;
}> = memo(function AnimatedMiniCurrencyLineInner({
  xs,
  ys,
  baselineY,
  color,
  initialPathD,
  endX,
  endY,
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const xsSV = useSharedValue<number[]>(xs);
  const prevYsSV = useSharedValue<number[]>(ys);
  const nextYsSV = useSharedValue<number[]>(ys);
  const morphSV = useSharedValue(1);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    xsSV.value = xs;
    if (!hasMountedRef.current || reducedMotion) {
      hasMountedRef.current = true;
      cancelAnimation(morphSV);
      prevYsSV.value = ys;
      nextYsSV.value = ys;
      morphSV.value = 1;
      return;
    }
    const p = morphSV.value;
    const prevArr = prevYsSV.value;
    const nextArr = nextYsSV.value;
    const snapshot = ys.map((_, i) => {
      const a = prevArr[i] ?? ys[i];
      const b = nextArr[i] ?? ys[i];
      return a + (b - a) * p;
    });
    cancelAnimation(morphSV);
    prevYsSV.value = snapshot;
    nextYsSV.value = ys;
    morphSV.value = 0;
    morphSV.value = withTiming(1, {
      duration: MORPH_DURATION_MS,
      easing: MORPH_EASING,
    });
  }, [morphSV, nextYsSV, prevYsSV, reducedMotion, xs, xsSV, ys]);

  useEffect(() => {
    return () => {
      cancelAnimation(morphSV);
    };
  }, [morphSV]);

  const derived = useDerivedValue(() => {
    const xArr = xsSV.value;
    const a = prevYsSV.value;
    const b = nextYsSV.value;
    const t = morphSV.value;
    const n = Math.min(xArr.length, b.length);
    if (n < 2) return { d: '', cx: 0, cy: baselineY };
    const interp: number[] = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const y0 = a[i] ?? b[i];
      interp[i] = y0 + (b[i] - y0) * t;
    }
    const tangents = computeMonotoneTangents(xArr, interp);
    return {
      d: buildMonotoneSplinePath(xArr, interp, tangents),
      cx: xArr[n - 1] ?? 0,
      cy: interp[n - 1] ?? baselineY,
    };
  }, [baselineY, morphSV, nextYsSV, prevYsSV, xsSV]);

  const pathProps = useAnimatedProps(() => ({ d: derived.value.d }));
  const dotProps = useAnimatedProps(() => ({
    cx: derived.value.cx,
    cy: derived.value.cy,
  }));

  return (
    <>
      <AnimatedPath
        d={initialPathD}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        animatedProps={pathProps}
      />
      <AnimatedCircle
        cx={endX}
        cy={endY}
        r={3}
        fill={color}
        animatedProps={dotProps}
      />
    </>
  );
});

export interface OverviewMultiLinePreviewProps {
  lines: readonly ReportMultiLineItem[];
  width?: number;
  initialWidth?: number;
  height?: number;
}

export const OverviewMultiLinePreview: React.FC<OverviewMultiLinePreviewProps> =
  memo(function OverviewMultiLinePreviewInner({
    lines,
    width,
    initialWidth = 0,
    height = 132,
  }) {
    const colors = useThemeColors();
    const isDark = colors.isDark;

    const [measuredWidth, setMeasuredWidth] = useState(() =>
      initialWidth > 0 ? initialWidth : 0,
    );
    const chartWidth =
      typeof width === 'number' && width > 0 ? width : measuredWidth;

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (typeof width === 'number' && width > 0) return;
        const w = event.nativeEvent.layout.width;
        if (w > 0) {
          setMeasuredWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
        }
      },
      [width],
    );

    const padTop = 8;
    const padBottom = 8;
    const plotHeight = Math.max(24, height - padTop - padBottom);
    const plotWidth = Math.max(40, chartWidth - 4);
    const baselineY = padTop + plotHeight;

    const builtPaths = useMemo(() => {
      if (lines.length === 0 || chartWidth <= 0) return [];
      const sampleCount = Math.min(CHART_SAMPLE_COUNT, 48);
      const xs: number[] = Array.from(
        { length: sampleCount },
        (_, i) => (i / (sampleCount - 1)) * plotWidth,
      );

      const hasAutoRange = lines.some(l => l.series.minValue !== undefined);
      let globalMin = hasAutoRange ? Infinity : 0;
      let globalMax = hasAutoRange ? -Infinity : 0;

      const resampled = lines.map(line => {
        const raw = line.series.points.map(p => p.value);
        const vals = resampleValues(raw, sampleCount);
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
        domainMax = globalMax > 0 ? globalMax * 1.08 : 1;
      }
      const domainSpan = Math.max(1e-6, domainMax - domainMin);

      let monoCursor = 0;
      return lines.map((line, idx) => {
        const vals = resampled[idx];
        const ys = vals.map(v =>
          globalMax === 0 && globalMin === 0
            ? baselineY
            : baselineY - ((v - domainMin) / domainSpan) * plotHeight,
        );
        const tangents = computeMonotoneTangents(xs, ys);
        const d = buildMonotoneSplinePath(xs, ys, tangents);
        const monoIndex = line.color !== null ? -1 : monoCursor++;
        const strokeColor = resolveDonutSegmentColor(
          { color: line.color, monoIndex },
          isDark,
        );
        return {
          key: line.key,
          xs,
          ys,
          d,
          color: strokeColor,
          endX: xs[xs.length - 1] ?? plotWidth,
          endY: ys[ys.length - 1] ?? baselineY,
        };
      });
    }, [baselineY, chartWidth, isDark, lines, plotHeight, plotWidth]);

    const gridStroke = isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(15, 23, 42, 0.06)';

    return (
      <View
        pointerEvents="none"
        onLayout={handleLayout}
        style={[
          styles.container,
          typeof width === 'number' && width > 0 ? { width } : null,
          { height },
        ]}
      >
        {chartWidth > 0 ? (
          <Svg width={chartWidth} height={height}>
            {[0, 1, 2, 3].map(idx => {
              const y = padTop + (plotHeight / 3) * idx;
              return (
                <Line
                  key={`mh-${idx}`}
                  x1={0}
                  y1={y}
                  x2={plotWidth}
                  y2={y}
                  stroke={gridStroke}
                  strokeWidth={StyleSheet.hairlineWidth}
                />
              );
            })}
            {builtPaths.map(item => (
              <AnimatedMiniCurrencyLine
                key={item.key}
                xs={item.xs}
                ys={item.ys}
                baselineY={baselineY}
                color={item.color}
                initialPathD={item.d}
                endX={item.endX}
                endY={item.endY}
              />
            ))}
          </Svg>
        ) : null}
      </View>
    );
  });
