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
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Line, Path } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  buildStackedSegmentPath,
  buildVerticalBarPath,
  computeBarScale,
} from '../domain/reportChartMath';
import {
  formatCompactAxisValue,
  formatReportAmount,
} from '../domain/reportSelectors';
import type {
  ReportBarStackSegment,
  ReportBucketPoint,
} from '../domain/reportTypes';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export interface ReportBarChartProps {
  buckets: readonly ReportBucketPoint[];
  mode: 'cashflow' | 'expense' | 'income' | 'balance';
  selectedBucketKey: string | null;
  onSelectBucket: (bucket: ReportBucketPoint | null) => void;
  currencyCode?: string;
  height?: number;
  averageValue?: number | null;
}

const PAD_TOP = 14;
const PAD_BOTTOM = 34;
const Y_AXIS_WIDTH = 54;
const SCROLL_THRESHOLD = 46;
const LABEL_BOX_WIDTH = 44;
const TOOLTIP_WIDTH = 178;
const TOOLTIP_HEIGHT_SINGLE = 56;
const TOOLTIP_HEIGHT_CASHFLOW = 74;
const BAR_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const BAR_SPRING = { damping: 18, stiffness: 320, mass: 0.7 };

interface CashflowNegativePathsProps {
  pathD: DerivedValue<string>;
  signedHeightSV: SharedValue<number>;
  dimProgressSV: SharedValue<number>;
  negativeColor: string;
  dimmedColor: string;
  initialD: string;
  initialNegOpacity: number;
  initialDimNegOpacity: number;
}

const CashflowNegativePaths: React.FC<CashflowNegativePathsProps> = memo(
  function CashflowNegativePathsInner({
    pathD,
    signedHeightSV,
    dimProgressSV,
    negativeColor,
    dimmedColor,
    initialD,
    initialNegOpacity,
    initialDimNegOpacity,
  }) {
    const negVibrantProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value < -0.5 ? 1 - dimProgressSV.value : 0,
    }));

    const negDimProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value < -0.5 ? dimProgressSV.value : 0,
    }));

    return (
      <>
        <AnimatedPath
          d={initialD}
          fill={negativeColor}
          fillOpacity={initialNegOpacity}
          animatedProps={negVibrantProps}
        />
        <AnimatedPath
          d={initialD}
          fill={dimmedColor}
          fillOpacity={initialDimNegOpacity}
          animatedProps={negDimProps}
        />
      </>
    );
  },
);

interface AnimatedStackedSegmentPathProps {
  centerX: number;
  zeroY: number;
  zeroYSV: SharedValue<number>;
  baseWidth: number;
  barWidthSV: SharedValue<number>;
  signedHeightSV: SharedValue<number>;
  dimProgressSV: SharedValue<number>;
  startFrac: number;
  endFrac: number;
  topRadius: number;
  color: string;
}

const AnimatedStackedSegmentPath: React.FC<AnimatedStackedSegmentPathProps> =
  memo(function AnimatedStackedSegmentPathInner({
    centerX,
    zeroY,
    zeroYSV,
    baseWidth,
    barWidthSV,
    signedHeightSV,
    dimProgressSV,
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
      const w = barWidthSV.value;
      return {
        d: buildStackedSegmentPath(
          centerX - w * 0.5,
          yBottom,
          w,
          segH,
          topRadius,
        ),
        fillOpacity: 1 - dimProgressSV.value,
      };
    });

    const initialD = useMemo(
      () =>
        buildStackedSegmentPath(
          centerX - baseWidth * 0.5,
          zeroY,
          baseWidth,
          0,
          topRadius,
        ),
      [baseWidth, centerX, topRadius, zeroY],
    );

    return (
      <AnimatedPath
        d={initialD}
        fill={color}
        fillOpacity={0}
        animatedProps={animatedProps}
      />
    );
  });

interface AnimatedBarColumnProps {
  index: number;
  centerX: number;
  zeroY: number;
  zeroYSV: SharedValue<number>;
  baseWidth: number;
  targetSignedHeight: number;
  cornerRadius: number;
  isCashflow: boolean;
  isSelected: boolean;
  isScrubFocused: boolean;
  isDimmed: boolean;
  positiveColor: string;
  negativeColor: string;
  dimmedColor: string;
  stackSegments?: readonly ReportBarStackSegment[];
}

const AnimatedBarColumn: React.FC<AnimatedBarColumnProps> = memo(
  function AnimatedBarColumnInner({
    index,
    centerX,
    zeroY,
    zeroYSV,
    baseWidth,
    targetSignedHeight,
    cornerRadius,
    isCashflow,
    isSelected,
    isScrubFocused,
    isDimmed,
    positiveColor,
    negativeColor,
    dimmedColor,
    stackSegments,
  }) {
    const focusExtra = Math.min(2.5, Math.max(1, baseWidth * 0.28));
    const signedHeightSV = useSharedValue(0);
    const barWidthSV = useSharedValue(
      isSelected || isScrubFocused ? baseWidth + focusExtra : baseWidth,
    );
    const dimProgressSV = useSharedValue(isDimmed ? 1 : 0);
    const hasMountedRef = useRef(false);

    useEffect(() => {
      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        const stagger = Math.min(index, 24) * 10;
        signedHeightSV.value = withDelay(
          stagger,
          withTiming(targetSignedHeight, {
            duration: 420,
            easing: BAR_EASING,
          }),
        );
        return;
      }

      signedHeightSV.value = withTiming(targetSignedHeight, {
        duration: 300,
        easing: BAR_EASING,
      });
    }, [index, signedHeightSV, targetSignedHeight]);

    useEffect(() => {
      const targetW =
        isSelected || isScrubFocused ? baseWidth + focusExtra : baseWidth;
      barWidthSV.value = withSpring(targetW, BAR_SPRING);
    }, [barWidthSV, baseWidth, focusExtra, isScrubFocused, isSelected]);

    useEffect(() => {
      dimProgressSV.value = withTiming(isDimmed ? 1 : 0, {
        duration: 200,
      });
    }, [dimProgressSV, isDimmed]);

    const pathD = useDerivedValue(
      () =>
        buildVerticalBarPath(
          centerX - barWidthSV.value * 0.5,
          zeroYSV.value,
          barWidthSV.value,
          signedHeightSV.value,
          cornerRadius,
        ),
      [barWidthSV, centerX, cornerRadius, signedHeightSV, zeroYSV],
    );

    const posVibrantProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value > 0.5 ? 1 - dimProgressSV.value : 0,
    }));

    const posDimProps = useAnimatedProps(() => ({
      d: pathD.value,
      fillOpacity: signedHeightSV.value > 0.5 ? dimProgressSV.value : 0,
    }));

    const initialD = useMemo(
      () =>
        buildVerticalBarPath(
          centerX - baseWidth * 0.5,
          zeroY,
          baseWidth,
          0,
          cornerRadius,
        ),
      [baseWidth, centerX, cornerRadius, zeroY],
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

    return (
      <>
        {isStackedMode && targetSignedHeight >= 0 ? (
          displayStacks
            ? displayStacks.map(seg => (
                <AnimatedStackedSegmentPath
                  key={seg.key}
                  centerX={centerX}
                  zeroY={zeroY}
                  zeroYSV={zeroYSV}
                  baseWidth={baseWidth}
                  barWidthSV={barWidthSV}
                  signedHeightSV={signedHeightSV}
                  dimProgressSV={dimProgressSV}
                  startFrac={seg.startFrac}
                  endFrac={seg.endFrac}
                  topRadius={seg.isTop ? cornerRadius : 0}
                  color={seg.color}
                />
              ))
            : null
        ) : (
          <AnimatedPath
            d={initialD}
            fill={positiveColor}
            fillOpacity={0}
            animatedProps={posVibrantProps}
          />
        )}
        <AnimatedPath
          d={initialD}
          fill={dimmedColor}
          fillOpacity={0}
          animatedProps={posDimProps}
        />
        {isCashflow ? (
          <CashflowNegativePaths
            pathD={pathD}
            signedHeightSV={signedHeightSV}
            dimProgressSV={dimProgressSV}
            negativeColor={negativeColor}
            dimmedColor={dimmedColor}
            initialD={initialD}
            initialNegOpacity={0}
            initialDimNegOpacity={0}
          />
        ) : null}
      </>
    );
  },
);

const ScrubBarTooltipContent = memo(function ScrubBarTooltipContentInner({
  bucket,
  mode,
  currencyCode,
  textPrimary,
  textSecondary,
}: {
  bucket: ReportBucketPoint;
  mode: 'cashflow' | 'expense' | 'income' | 'balance';
  currencyCode: string;
  textPrimary: string;
  textSecondary: string;
}) {
  const isCashflow = mode === 'cashflow';
  const primaryValue = isCashflow
    ? bucket.net
    : mode === 'balance'
      ? (bucket.closingBalance ?? 0)
      : mode === 'income'
        ? bucket.income
        : bucket.expense;

  return (
    <View style={styles.tooltipInner}>
      <Text
        style={[styles.tooltipDate, { color: textSecondary }]}
        numberOfLines={1}
      >
        {bucket.rangeLabel}
      </Text>
      <Text
        style={[styles.tooltipAmount, { color: textPrimary }]}
        numberOfLines={1}
      >
        {formatReportAmount(primaryValue, currencyCode, {
          signed: isCashflow,
        })}
      </Text>
      {isCashflow ? (
        <View style={styles.tooltipCashflowRow}>
          <View style={styles.tooltipFlowItem}>
            <Ionicons name="add-circle" size={11} color="#22C55E" />
            <Text style={styles.tooltipIncomeText} numberOfLines={1}>
              {formatReportAmount(bucket.income, currencyCode)}
            </Text>
          </View>
          <View style={styles.tooltipFlowItem}>
            <Ionicons name="remove-circle" size={11} color="#FF4D5E" />
            <Text style={styles.tooltipExpenseText} numberOfLines={1}>
              {formatReportAmount(bucket.expense, currencyCode)}
            </Text>
          </View>
        </View>
      ) : bucket.stackSegments && bucket.stackSegments.length > 0 ? (
        <View style={styles.tooltipStackList}>
          {bucket.stackSegments.slice(0, 4).map(seg => (
            <View key={seg.key} style={styles.tooltipStackRow}>
              <View
                style={[styles.tooltipStackDot, { backgroundColor: seg.color }]}
              />
              <Text
                style={[styles.tooltipStackCode, { color: textSecondary }]}
              >
                {seg.label}
              </Text>
              <Text
                style={[styles.tooltipStackVal, { color: textPrimary }]}
                numberOfLines={1}
              >
                {formatReportAmount(seg.amount, currencyCode)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
});

export const ReportBarChart: React.FC<ReportBarChartProps> = ({
  buckets,
  mode,
  selectedBucketKey,
  onSelectBucket,
  currencyCode = 'BYN',
  height = 288,
  averageValue = null,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { width: windowWidth } = useWindowDimensions();
  const isDark = colors.isDark;

  const [containerWidth, setContainerWidth] = useState(() =>
    windowWidth > 0 ? windowWidth : 0,
  );
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastScrolledCountRef = useRef<number>(0);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) {
      setContainerWidth(prev => (Math.abs(prev - w) < 0.5 ? prev : w));
    }
  }, []);

  const isCashflow = mode === 'cashflow';
  const isBalance = mode === 'balance';
  const plotWidth = Math.max(120, containerWidth - Y_AXIS_WIDTH);
  const plotHeight = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const isScrollable = buckets.length > SCROLL_THRESHOLD;
  const count = Math.max(1, buckets.length);
  const slotWidth = isScrollable
    ? Math.max(28, plotWidth / 12)
    : plotWidth / count;
  const contentWidth = isScrollable ? slotWidth * buckets.length : plotWidth;
  const barWidth =
    buckets.length <= 14
      ? Math.min(28, Math.max(8, slotWidth * 0.36))
      : Math.min(12, Math.max(3, Math.min(slotWidth - 2.2, slotWidth * 0.56)));
  const cornerRadius = Math.min(isCashflow ? 4 : 5, barWidth * 0.45);
  const maxStackCount = useMemo(
    () =>
      buckets.reduce(
        (max, b) => Math.max(max, Math.min(4, b.stackSegments?.length ?? 0)),
        0,
      ),
    [buckets],
  );
  const tooltipHeight = isCashflow
    ? TOOLTIP_HEIGHT_CASHFLOW
    : maxStackCount > 0
      ? TOOLTIP_HEIGHT_SINGLE + maxStackCount * 17 + 4
      : TOOLTIP_HEIGHT_SINGLE;

  const metricValues = useMemo(
    () =>
      buckets.map(b =>
        isCashflow
          ? b.net
          : isBalance
            ? (b.closingBalance ?? 0)
            : mode === 'income'
              ? b.income
              : b.expense,
      ),
    [buckets, isBalance, isCashflow, mode],
  );

  const hasSignedValues = useMemo(
    () => isCashflow || (isBalance && metricValues.some(v => v < -0.004)),
    [isBalance, isCashflow, metricValues],
  );

  const scale = useMemo(
    () => computeBarScale(metricValues, hasSignedValues, plotHeight, PAD_TOP),
    [hasSignedValues, metricValues, plotHeight],
  );

  const zeroY = scale.zeroY;

  const barMetrics = useMemo(() => {
    const posAvail = Math.max(0, zeroY - PAD_TOP);
    const negAvail = Math.max(0, PAD_TOP + plotHeight - zeroY);
    return buckets.map((_, idx) => {
      const val = metricValues[idx] ?? 0;
      if (hasSignedValues) {
        if (Math.abs(val) < 0.005) return 0;
        if (val > 0) {
          return Math.max(3, (val / scale.domainPos) * posAvail);
        }
        return -Math.max(3, (Math.abs(val) / scale.domainNeg) * negAvail);
      }
      if (val < 0.005) return 0;
      return Math.max(4, (val / scale.domainPos) * plotHeight);
    });
  }, [buckets, hasSignedValues, metricValues, plotHeight, scale, zeroY]);

  // Shared values for 120fps worklet scrubbing & baseline sync
  const zeroYSV = useSharedValue(zeroY);
  const slotWidthSV = useSharedValue(slotWidth);
  const bucketCountSV = useSharedValue(buckets.length);
  const barMetricsSV = useSharedValue<number[]>(barMetrics);
  const plotWidthSV = useSharedValue(plotWidth);
  const contentWidthSV = useSharedValue(contentWidth);
  const scrollXSV = useSharedValue(0);

  const isScrubbingSV = useSharedValue(0);
  const scrubOpacitySV = useSharedValue(0);
  const scrubIndexSV = useSharedValue(-1);
  const scrubCenterXSV = useSharedValue(0);
  const scrubAnchorYSV = useSharedValue(zeroY);
  const scrubIsNegativeSV = useSharedValue(0);

  useEffect(() => {
    zeroYSV.value = zeroY;
    slotWidthSV.value = slotWidth;
    bucketCountSV.value = buckets.length;
    barMetricsSV.value = barMetrics;
    plotWidthSV.value = plotWidth;
    contentWidthSV.value = contentWidth;
  }, [
    barMetrics,
    barMetricsSV,
    bucketCountSV,
    buckets.length,
    contentWidth,
    contentWidthSV,
    plotWidth,
    plotWidthSV,
    slotWidth,
    slotWidthSV,
    zeroY,
    zeroYSV,
  ]);

  useEffect(() => {
    if (!isScrollable) {
      scrollXSV.value = 0;
      lastScrolledCountRef.current = 0;
      return;
    }
    if (lastScrolledCountRef.current === buckets.length) return;
    lastScrolledCountRef.current = buckets.length;
    const targetX = Math.max(0, contentWidth - plotWidth);
    const id = requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({ x: targetX, animated: false });
      scrollXSV.value = targetX;
    });
    return () => cancelAnimationFrame(id);
  }, [buckets.length, contentWidth, isScrollable, plotWidth, scrollXSV]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollXSV.value = event.nativeEvent.contentOffset.x;
    },
    [scrollXSV],
  );

  const handleTapBucketIndex = useCallback(
    (idx: number) => {
      const bucket = buckets[idx];
      if (!bucket) return;
      Haptics.selectionAsync().catch(() => {});
      onSelectBucket(selectedBucketKey === bucket.key ? null : bucket);
    },
    [buckets, onSelectBucket, selectedBucketKey],
  );

  const triggerScrubFeedback = useCallback((idx: number) => {
    if (idx < 0) {
      setScrubIndex(null);
      return;
    }
    setScrubIndex(idx);
    Haptics.selectionAsync().catch(() => {});
  }, []);

  useAnimatedReaction(
    () => (isScrubbingSV.value > 0.5 ? scrubIndexSV.value : -1),
    (nextIdx, prevIdx) => {
      if (nextIdx !== prevIdx) {
        scheduleOnRN(triggerScrubFeedback, nextIdx);
      }
    },
    [triggerScrubFeedback],
  );

  const updateScrubFromX = useCallback(
    (localX: number) => {
      'worklet';

      const total = bucketCountSV.value;
      const sw = slotWidthSV.value;
      if (total <= 0 || sw <= 0) return;

      const clampedX = Math.max(0, Math.min(contentWidthSV.value - 0.1, localX));
      const idx = Math.max(0, Math.min(total - 1, Math.floor(clampedX / sw)));
      const centerX = sw * idx + sw * 0.5;
      const signedH = barMetricsSV.value[idx] ?? 0;

      scrubIndexSV.value = idx;
      scrubCenterXSV.value = centerX;
      scrubAnchorYSV.value = zeroYSV.value - signedH;
      scrubIsNegativeSV.value = signedH < -0.5 ? 1 : 0;
    },
    [
      barMetricsSV,
      bucketCountSV,
      contentWidthSV,
      scrubAnchorYSV,
      scrubCenterXSV,
      scrubIndexSV,
      scrubIsNegativeSV,
      slotWidthSV,
      zeroYSV,
    ],
  );

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onEnd((event, success) => {
          if (!success) return;
          const total = bucketCountSV.value;
          const sw = slotWidthSV.value;
          if (total <= 0 || sw <= 0) return;
          const idx = Math.max(0, Math.min(total - 1, Math.floor(event.x / sw)));
          scheduleOnRN(handleTapBucketIndex, idx);
        }),
    [bucketCountSV, handleTapBucketIndex, slotWidthSV],
  );

  const holdDragGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(110)
        .onStart(event => {
          updateScrubFromX(event.x);
          isScrubbingSV.value = 1;
          scrubOpacitySV.value = withTiming(1, { duration: 130 });
        })
        .onUpdate(event => {
          updateScrubFromX(event.x);
        })
        .onFinalize(() => {
          isScrubbingSV.value = 0;
          scrubOpacitySV.value = withTiming(0, { duration: 150 });
        }),
    [isScrubbingSV, scrubOpacitySV, updateScrubFromX],
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-14, 14])
        .onStart(event => {
          updateScrubFromX(event.x);
          isScrubbingSV.value = 1;
          scrubOpacitySV.value = withTiming(1, { duration: 130 });
        })
        .onUpdate(event => {
          updateScrubFromX(event.x);
        })
        .onFinalize(() => {
          isScrubbingSV.value = 0;
          scrubOpacitySV.value = withTiming(0, { duration: 150 });
        }),
    [isScrubbingSV, scrubOpacitySV, updateScrubFromX],
  );

  const composedGesture = useMemo(
    () =>
      isScrollable
        ? Gesture.Race(holdDragGesture, tapGesture)
        : Gesture.Race(panGesture, holdDragGesture, tapGesture),
    [holdDragGesture, isScrollable, panGesture, tapGesture],
  );

  const scrubHighlightStyle = useAnimatedStyle(() => {
    const sw = slotWidthSV.value;
    const x = Math.max(0, scrubCenterXSV.value - sw * 0.5);
    return {
      opacity: scrubOpacitySV.value,
      width: sw,
      transform: [{ translateX: x }],
    };
  });

  const tooltipAnimatedStyle = useAnimatedStyle(() => {
    const pw = plotWidthSV.value;
    const visibleCenterX = scrubCenterXSV.value - scrollXSV.value;
    const tx = Math.max(
      6,
      Math.min(Math.max(6, pw - TOOLTIP_WIDTH - 6), visibleCenterX - TOOLTIP_WIDTH * 0.5),
    );

    const anchorY = scrubAnchorYSV.value;
    const isNeg = scrubIsNegativeSV.value > 0.5;
    let ty: number;
    if (isNeg) {
      const below = anchorY + 10;
      ty =
        below + tooltipHeight <= PAD_TOP + plotHeight + 2
          ? below
          : Math.max(PAD_TOP, anchorY - tooltipHeight - 10);
    } else {
      const above = anchorY - tooltipHeight - 10;
      ty =
        above >= 2
          ? above
          : Math.min(PAD_TOP + plotHeight - tooltipHeight, anchorY + 10);
    }

    return {
      opacity: scrubOpacitySV.value,
      transform: [{ translateX: tx }, { translateY: ty }],
    };
  });

  const gridStroke = isDark
    ? 'rgba(255, 255, 255, 0.11)'
    : 'rgba(15, 23, 42, 0.07)';
  const zeroStroke = isDark
    ? 'rgba(255, 255, 255, 0.40)'
    : 'rgba(15, 23, 42, 0.28)';
  const dimmedColor = isDark ? '#3F3F46' : '#CBD5E1';
  const greenColor = '#22C55E';
  const redColor = '#FF4D5E';
  const positiveColor =
    isCashflow || mode === 'income'
      ? greenColor
      : isBalance
        ? isDark
          ? '#60A5FA'
          : '#2563EB'
        : isDark
          ? '#E5E7EB'
          : '#111827';
  const scrubHighlightBg = isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 23, 42, 0.05)';
  const tooltipBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 23, 42, 0.10)';
  const tooltipBgAndroid = isDark
    ? 'rgba(28, 28, 32, 0.94)'
    : 'rgba(255, 255, 255, 0.96)';
  const tooltipVeilIos = isDark
    ? 'rgba(24, 24, 28, 0.42)'
    : 'rgba(255, 255, 255, 0.58)';

  const minLabelSpacing = isScrollable ? 44 : 42;
  const labelStep =
    buckets.length <= 8
      ? 1
      : Math.max(1, Math.ceil(minLabelSpacing / Math.max(1, slotWidth)));
  const focusedIdx =
    scrubIndex !== null
      ? scrubIndex
      : selectedBucketKey
        ? buckets.findIndex(b => b.key === selectedBucketKey)
        : -1;

  const avgY =
    !isCashflow &&
    typeof averageValue === 'number' &&
    Number.isFinite(averageValue) &&
    averageValue > 0.004 &&
    scale.domainPos > 0
      ? Math.max(
          PAD_TOP,
          Math.min(zeroY, zeroY - (averageValue / scale.domainPos) * plotHeight),
        )
      : null;
  const avgPillTop =
    avgY !== null
      ? Math.max(16, Math.min(plotHeight - 22, avgY - PAD_TOP - 11))
      : null;
  const hideBottomZeroForAvgPill =
    avgPillTop !== null && plotHeight - (avgPillTop + 20) < 18;
  const avgPillBg = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';

  const canShowZeroLabel =
    hasSignedValues &&
    zeroY - PAD_TOP >= 18 &&
    PAD_TOP + plotHeight - zeroY >= 18;

  const activeScrubBucket =
    scrubIndex !== null && scrubIndex >= 0 && scrubIndex < buckets.length
      ? buckets[scrubIndex]
      : null;

  const hasSelection = Boolean(selectedBucketKey);
  const hasScrub = scrubIndex !== null;

  const plotContent = (
    <GestureDetector gesture={composedGesture}>
      <View style={{ width: contentWidth, height }}>
        {/* Soft highlight column behind scrubbed bar */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.scrubHighlight,
            {
              top: PAD_TOP,
              height: plotHeight,
              backgroundColor: scrubHighlightBg,
            },
            scrubHighlightStyle,
          ]}
        />

        <Svg width={contentWidth} height={height} pointerEvents="none">
          {scale.ticks.map((tick, idx) => (
            <Line
              key={`tick-${idx}`}
              x1={0}
              y1={tick.y}
              x2={contentWidth}
              y2={tick.y}
              stroke={tick.isZero && hasSignedValues ? zeroStroke : gridStroke}
              strokeWidth={
                tick.isZero && hasSignedValues ? 1 : StyleSheet.hairlineWidth
              }
              strokeDasharray={tick.isZero && hasSignedValues ? '2 3' : undefined}
            />
          ))}

          {avgY !== null ? (
            <Line
              x1={0}
              y1={avgY}
              x2={contentWidth}
              y2={avgY}
              stroke={zeroStroke}
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          ) : null}

          {buckets.map((bucket, idx) => {
            const centerX = slotWidth * idx + slotWidth * 0.5;
            const isSelected = selectedBucketKey === bucket.key;
            const isScrubFocused = scrubIndex === idx;
            const isDimmed = hasScrub
              ? !isScrubFocused
              : hasSelection
                ? !isSelected
                : false;

            return (
              <AnimatedBarColumn
                key={bucket.key}
                index={idx}
                centerX={centerX}
                zeroY={zeroY}
                zeroYSV={zeroYSV}
                baseWidth={barWidth}
                targetSignedHeight={barMetrics[idx] ?? 0}
                cornerRadius={cornerRadius}
                isCashflow={hasSignedValues}
                isSelected={isSelected}
                isScrubFocused={isScrubFocused}
                isDimmed={isDimmed}
                positiveColor={bucket.color || positiveColor}
                negativeColor={redColor}
                dimmedColor={dimmedColor}
                stackSegments={bucket.stackSegments}
              />
            );
          })}
        </Svg>

        {/* X-axis labels */}
        <View
          pointerEvents="none"
          style={[styles.xLabelsRow, { width: contentWidth }]}
        >
          {buckets.map((bucket, idx) => {
            const isSelected = selectedBucketKey === bucket.key;
            const isScrubFocused = scrubIndex === idx;
            const isLabelDimmed = hasScrub
              ? !isScrubFocused
              : hasSelection
                ? !isSelected
                : false;
            const isEdgeOrStep =
              idx === 0 ||
              idx === buckets.length - 1 ||
              (idx % labelStep === 0 &&
                (buckets.length - 1 - idx) * slotWidth >=
                  minLabelSpacing * 0.75);
            const showLabel =
              idx === focusedIdx ||
              (isEdgeOrStep &&
                (focusedIdx < 0 ||
                  Math.abs(idx - focusedIdx) * slotWidth >=
                    minLabelSpacing * 0.75));
            if (!showLabel) return null;

            const centerX = slotWidth * idx + slotWidth * 0.5;
            const rawLeft = centerX - LABEL_BOX_WIDTH * 0.5;
            const maxLeft = Math.max(0, contentWidth - LABEL_BOX_WIDTH);
            let left = rawLeft;
            let alignItems: 'flex-start' | 'center' | 'flex-end' = 'center';
            if (rawLeft < 0) {
              left = 0;
              alignItems = 'flex-start';
            } else if (rawLeft > maxLeft) {
              left = maxLeft;
              alignItems = 'flex-end';
            }

            return (
              <View
                key={bucket.key}
                style={[styles.xLabelBox, { left, alignItems }]}
              >
                <Text
                  style={[
                    styles.xLabel,
                    {
                      color: isLabelDimmed
                        ? dimmedColor
                        : pagePalette.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {bucket.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </GestureDetector>
  );

  return (
    <View onLayout={handleLayout} style={[styles.container, { height }]}>
      {containerWidth > 0 ? (
        <>
          <View style={[styles.plotViewport, { width: plotWidth, height }]}>
            {isScrollable ? (
              <ScrollView
                ref={scrollViewRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={handleScroll}
                bounces={false}
              >
                {plotContent}
              </ScrollView>
            ) : (
              plotContent
            )}

            {/* Scrub-only anchored glass tooltip (placement: auto) */}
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
              {activeScrubBucket ? (
                <ScrubBarTooltipContent
                  bucket={activeScrubBucket}
                  mode={mode}
                  currencyCode={currencyCode}
                  textPrimary={pagePalette.textPrimary}
                  textSecondary={pagePalette.textSecondary}
                />
              ) : null}
            </Animated.View>
          </View>

          {/* Pinned right Y-axis labels */}
          <View
            pointerEvents="none"
            style={[
              styles.yAxisColumn,
              { width: Y_AXIS_WIDTH, top: PAD_TOP, height: plotHeight },
            ]}
          >
            <Text style={[styles.yLabel, { color: pagePalette.textSecondary }]}>
              {scale.maxPositive > 0
                ? formatCompactAxisValue(scale.maxPositive)
                : '0'}
            </Text>
            {canShowZeroLabel ? (
              <Text
                style={[
                  styles.yLabel,
                  styles.yLabelAbsolute,
                  {
                    top: Math.max(0, zeroY - PAD_TOP - 7),
                    color: pagePalette.textSecondary,
                  },
                ]}
              >
                0
              </Text>
            ) : null}
            {avgPillTop !== null && averageValue !== null ? (
              <View
                style={[
                  styles.avgPill,
                  {
                    top: avgPillTop,
                    backgroundColor: avgPillBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.avgPillText,
                    { color: pagePalette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {formatCompactAxisValue(averageValue)}
                </Text>
              </View>
            ) : null}
            {!hideBottomZeroForAvgPill ? (
              <Text
                style={[styles.yLabel, { color: pagePalette.textSecondary }]}
              >
                {hasSignedValues && scale.maxNegative > 0
                  ? formatCompactAxisValue(-scale.maxNegative)
                  : '0'}
              </Text>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
  },
  plotViewport: {
    position: 'relative',
    overflow: 'visible',
  },
  scrubHighlight: {
    position: 'absolute',
    left: 0,
    borderRadius: 8,
  },
  xLabelsRow: {
    position: 'absolute',
    left: 0,
    bottom: 6,
    height: 22,
  },
  xLabelBox: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: LABEL_BOX_WIDTH,
    justifyContent: 'center',
  },
  xLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  yAxisColumn: {
    position: 'absolute',
    right: 0,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingRight: 12,
  },
  yLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  yLabelAbsolute: {
    position: 'absolute',
    right: 12,
  },
  avgPill: {
    position: 'absolute',
    right: 10,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avgPillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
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
    zIndex: 10,
  },
  tooltipInner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  tooltipDate: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '500',
  },
  tooltipAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  tooltipCashflowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  tooltipFlowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  tooltipIncomeText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '600',
    color: '#22C55E',
    fontVariant: ['tabular-nums'],
  },
  tooltipExpenseText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '600',
    color: '#FF4D5E',
    fontVariant: ['tabular-nums'],
  },
  tooltipStackList: {
    marginTop: 3,
    gap: 2,
  },
  tooltipStackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tooltipStackDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tooltipStackCode: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
  tooltipStackVal: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginLeft: 'auto',
  },
});
