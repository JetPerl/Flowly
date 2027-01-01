import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedProps,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { resolveTagIconGlyph } from '@/components/crud/entityConstants';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  computeDonutArcAngles,
  describeDonutArcPath,
} from '../domain/reportChartMath';
import {
  formatReportAmount,
  resolveDonutSegmentColor,
} from '../domain/reportSelectors';
import type { ReportDonutSegment } from '../domain/reportTypes';
import { DonutSkiaGlow, type DonutGlowSliceData } from './DonutSkiaGlow';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export interface ReportDonutChartProps {
  segments: readonly ReportDonutSegment[];
  selectedKey: string | null;
  onSelectSegment: (segment: ReportDonutSegment | null) => void;
  totalAmount: number;
  currencyCode: string;
  headerText: string;
  periodSubtitle: string;
  size?: number;
  onMeasure?: (dimension: number) => void;
}

const STROKE_WIDTH = 12;
const ACTIVE_STROKE_WIDTH = 15;
const VISUAL_GAP_PX = 7;
const SLICE_EASING = Easing.bezier(0.22, 1, 0.36, 1);

interface AnimatedDonutSliceProps {
  cx: number;
  cy: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  color: string;
  dimmedColor: string;
  isSelected: boolean;
  isDimmed: boolean;
  sweepProgressSV: SharedValue<number>;
}

const AnimatedDonutSlice: React.FC<AnimatedDonutSliceProps> = React.memo(
  ({
    cx,
    cy,
    radius,
    startAngle,
    endAngle,
    color,
    dimmedColor,
    isSelected,
    isDimmed,
    sweepProgressSV,
  }) => {
    const startAngleSV = useSharedValue(startAngle);
    const endAngleSV = useSharedValue(endAngle);
    const strokeWidthSV = useSharedValue(
      isSelected ? ACTIVE_STROKE_WIDTH : STROKE_WIDTH,
    );
    const dimProgressSV = useSharedValue(isDimmed ? 1 : 0);

    useEffect(() => {
      startAngleSV.value = withTiming(startAngle, {
        duration: 380,
        easing: SLICE_EASING,
      });
      endAngleSV.value = withTiming(endAngle, {
        duration: 380,
        easing: SLICE_EASING,
      });
    }, [endAngle, endAngleSV, startAngle, startAngleSV]);

    useEffect(() => {
      strokeWidthSV.value = withSpring(
        isSelected ? ACTIVE_STROKE_WIDTH : STROKE_WIDTH,
        { damping: 18, stiffness: 280 },
      );
    }, [isSelected, strokeWidthSV]);

    useEffect(() => {
      dimProgressSV.value = withTiming(isDimmed ? 1 : 0, {
        duration: 220,
      });
    }, [dimProgressSV, isDimmed]);

    useEffect(() => {
      return () => {
        cancelAnimation(startAngleSV);
        cancelAnimation(endAngleSV);
        cancelAnimation(strokeWidthSV);
        cancelAnimation(dimProgressSV);
      };
    }, [dimProgressSV, endAngleSV, startAngleSV, strokeWidthSV]);

    const initialD = useMemo(
      () => describeDonutArcPath(cx, cy, radius, startAngle, endAngle),
      [cx, cy, endAngle, radius, startAngle],
    );
    const initialStrokeWidth = isSelected ? ACTIVE_STROKE_WIDTH : STROKE_WIDTH;

    const arcStateSV = useDerivedValue(() => {
      const progress = sweepProgressSV.value;
      const sweepStart = -90 + (startAngleSV.value + 90) * progress;
      const sweepEnd = -90 + (endAngleSV.value + 90) * progress;
      const visible = sweepEnd - sweepStart > 0.05 ? 1 : 0;
      return {
        d: describeDonutArcPath(cx, cy, radius, sweepStart, sweepEnd),
        visible,
      };
    }, [cx, cy, endAngleSV, radius, startAngleSV, sweepProgressSV]);

    const vibrantAnimatedProps = useAnimatedProps(() => {
      const { d, visible } = arcStateSV.value;
      return {
        d,
        strokeWidth: strokeWidthSV.value,
        strokeOpacity: (1 - dimProgressSV.value) * visible,
      };
    }, [arcStateSV, dimProgressSV, strokeWidthSV]);

    const dimmedAnimatedProps = useAnimatedProps(() => {
      const { d, visible } = arcStateSV.value;
      return {
        d,
        strokeWidth: strokeWidthSV.value,
        strokeOpacity: dimProgressSV.value * visible,
      };
    }, [arcStateSV, dimProgressSV, strokeWidthSV]);

    return (
      <>
        <AnimatedPath
          d={initialD}
          fill="none"
          stroke={dimmedColor}
          strokeWidth={initialStrokeWidth}
          strokeOpacity={isDimmed ? 1 : 0}
          strokeLinecap="round"
          animatedProps={dimmedAnimatedProps}
        />
        <AnimatedPath
          d={initialD}
          fill="none"
          stroke={color}
          strokeWidth={initialStrokeWidth}
          strokeOpacity={isDimmed ? 0 : 1}
          strokeLinecap="round"
          animatedProps={vibrantAnimatedProps}
        />
      </>
    );
  },
);

AnimatedDonutSlice.displayName = 'AnimatedDonutSlice';

export const ReportDonutChart: React.FC<ReportDonutChartProps> = ({
  segments,
  selectedKey,
  onSelectSegment,
  totalAmount,
  currencyCode,
  headerText,
  periodSubtitle,
  size = 400,
  onMeasure,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const isDark = colors.isDark;

  const [measuredWidth, setMeasuredWidth] = useState<number>(size);

  const effectiveSize = Math.max(120, Math.min(size, measuredWidth));
  const cx = effectiveSize / 2;
  const cy = effectiveSize / 2;
  const radius = effectiveSize / 2 - 10;

  const sweepProgressSV = useSharedValue(0);

  useEffect(() => {
    sweepProgressSV.value = withTiming(1, {
      duration: 680,
      easing: Easing.out(Easing.exp),
    });
  }, [sweepProgressSV]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = Math.floor(event.nativeEvent.layout.width);
      if (width <= 0) return;
      const clamped = Math.min(size, width);
      if (clamped !== measuredWidth) {
        setMeasuredWidth(clamped);
        onMeasure?.(clamped);
      }
    },
    [measuredWidth, onMeasure, size],
  );

  const arcLayouts = useMemo(
    () => computeDonutArcAngles(segments, radius, STROKE_WIDTH, VISUAL_GAP_PX),
    [radius, segments],
  );

  const segmentByKey = useMemo(() => {
    const map = new Map<string, ReportDonutSegment>();
    for (const seg of segments) {
      map.set(seg.key, seg);
    }
    return map;
  }, [segments]);

  const activeSegment = selectedKey
    ? segments.find(seg => seg.key === selectedKey) ?? null
    : null;

  const mutedTrack = isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(15, 23, 42, 0.10)';
  const dimmedSegmentColor = isDark ? '#2A2A2E' : '#E2E8F0';

  const glowSlices = useMemo<DonutGlowSliceData[]>(() => {
    if (segments.length === 0 || arcLayouts.length === 0) {
      return [];
    }

    const result: DonutGlowSliceData[] = [];
    for (const layout of arcLayouts) {
      const seg = segmentByKey.get(layout.key);
      if (!seg) continue;
      const isSelected = activeSegment?.key === seg.key;
      const isDimmed = Boolean(activeSegment && !isSelected);
      result.push({
        key: seg.key,
        startAngle: layout.startAngle,
        endAngle: layout.endAngle,
        color: resolveDonutSegmentColor(seg, isDark),
        isMonochrome: seg.color === null,
        isSelected,
        isDimmed,
      });
    }
    return result;
  }, [activeSegment, arcLayouts, isDark, segmentByKey, segments.length]);

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      if (segments.length === 0 || arcLayouts.length === 0) return;
      const dx = event.nativeEvent.locationX - cx;
      const dy = event.nativeEvent.locationY - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < radius - 36 || dist > radius + 30) {
        if (selectedKey !== null) {
          Haptics.selectionAsync().catch(() => {});
          onSelectSegment(null);
        }
        return;
      }

      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (deg < -90) deg += 360;

      const wrapAngleDiff = (a: number, b: number): number => {
        const diff = Math.abs(a - b) % 360;
        return diff > 180 ? 360 - diff : diff;
      };

      let hitLayout: (typeof arcLayouts)[number] | null = null;
      let bestDist = Infinity;
      for (const arc of arcLayouts) {
        const inside =
          (deg >= arc.startAngle && deg <= arc.endAngle) ||
          (deg + 360 >= arc.startAngle && deg + 360 <= arc.endAngle);
        const arcDist = inside
          ? 0
          : Math.min(
              wrapAngleDiff(deg, arc.startAngle),
              wrapAngleDiff(deg, arc.endAngle),
            );
        if (arcDist <= 4 && arcDist < bestDist) {
          bestDist = arcDist;
          hitLayout = arc;
        }
      }
      if (!hitLayout) {
        if (selectedKey !== null) {
          Haptics.selectionAsync().catch(() => {});
          onSelectSegment(null);
        }
        return;
      }

      const hit = segments.find(seg => seg.key === hitLayout.key);
      if (hit) {
        Haptics.selectionAsync().catch(() => {});
        onSelectSegment(hit.key === selectedKey ? null : hit);
      }
    },
    [arcLayouts, cx, cy, onSelectSegment, radius, segments, selectedKey],
  );

  const displayAmount = activeSegment ? activeSegment.amount : totalAmount;

  return (
    <View style={styles.wrap} onLayout={handleLayout}>
      <Pressable
        onPress={handlePress}
        style={{ width: effectiveSize, height: effectiveSize }}
      >
        <DonutSkiaGlow
          size={effectiveSize}
          cx={cx}
          cy={cy}
          radius={radius}
          slices={glowSlices}
          hasSelection={activeSegment !== null}
          isDark={isDark}
          sweepProgressSV={sweepProgressSV}
        />

        <Svg width={effectiveSize} height={effectiveSize}>
          {arcLayouts.length === 0 ? (
            <Circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={mutedTrack}
              strokeWidth={STROKE_WIDTH}
            />
          ) : (
            arcLayouts.map(layout => {
              const seg = segmentByKey.get(layout.key);
              if (!seg) return null;
              const isSelected = activeSegment?.key === seg.key;
              const isDimmed = Boolean(activeSegment && !isSelected);
              return (
                <AnimatedDonutSlice
                  key={seg.key}
                  cx={cx}
                  cy={cy}
                  radius={radius}
                  startAngle={layout.startAngle}
                  endAngle={layout.endAngle}
                  color={resolveDonutSegmentColor(seg, isDark)}
                  dimmedColor={dimmedSegmentColor}
                  isSelected={isSelected}
                  isDimmed={isDimmed}
                  sweepProgressSV={sweepProgressSV}
                />
              );
            })
          )}
        </Svg>

        <View pointerEvents="none" style={styles.centerContent}>
          <Animated.View
            key={activeSegment ? activeSegment.key : '__total__'}
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(110)}
            style={styles.centerInner}
          >
            {activeSegment ? (
              <View style={styles.activeLabelRow}>
                {activeSegment.item.isTag ? (
                  <Ionicons
                    name={resolveTagIconGlyph(activeSegment.icon)}
                    size={16}
                    color={pagePalette.textPrimary}
                  />
                ) : (
                  <CategoryIcon
                    name={activeSegment.icon || 'other-1'}
                    size={19}
                    color={pagePalette.textPrimary}
                    backgroundColor="transparent"
                    fallbackColor="transparent"
                  />
                )}
                <Text
                  style={[
                    styles.headerText,
                    { color: pagePalette.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {activeSegment.label}
                </Text>
              </View>
            ) : (
              <Text
                style={[styles.headerText, { color: pagePalette.textPrimary }]}
                numberOfLines={1}
              >
                {headerText}
              </Text>
            )}

            <Text
              style={[styles.amountText, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
            >
              {formatReportAmount(displayAmount, currencyCode)}
            </Text>

            <Text
              style={[styles.subtitleText, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {periodSubtitle}
            </Text>
          </Animated.View>
        </View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 0,
    paddingBottom: 4,
  },
  centerContent: {
    position: 'absolute',
    top: 38,
    left: 38,
    right: 38,
    bottom: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerInner: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  activeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '92%',
  },
  headerText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  amountText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  subtitleText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '400',
    letterSpacing: -0.1,
    textAlign: 'center',
  },
});
