import React, { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  Blur,
  Canvas,
  Circle,
  Group,
  Mask,
  Paint,
  Path,
  RadialGradient,
  vec,
} from '@shopify/react-native-skia';
import {
  Easing,
  Extrapolation,
  interpolate,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { describeDonutArcPath } from '../domain/reportChartMath';

export interface DonutGlowSliceData {
  key: string;
  startAngle: number;
  endAngle: number;
  color: string;
  isMonochrome: boolean;
  isSelected: boolean;
  isDimmed: boolean;
}

export interface DonutSkiaGlowProps {
  size: number;
  cx: number;
  cy: number;
  radius: number;
  slices: readonly DonutGlowSliceData[];
  hasSelection: boolean;
  isDark: boolean;
  sweepProgressSV: SharedValue<number>;
}

const GLOW_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const GLOW_TRANSITION_MS = 260;

const CORONA_BLUR = 14;
const CORONA_STROKE_WIDTH = 16;

function getSliceGlowOpacities(
  slice: DonutGlowSliceData,
  hasSelection: boolean,
  isDark: boolean,
): { wash: number; corona: number } {
  if (slice.isDimmed || (hasSelection && !slice.isSelected)) {
    return { wash: 0, corona: 0 };
  }
  if (slice.isSelected) {
    if (slice.isMonochrome) {
      return isDark
        ? { wash: 0.52, corona: 0.36 }
        : { wash: 0.28, corona: 0.18 };
    }
    return isDark
      ? { wash: 0.86, corona: 0.64 }
      : { wash: 0.5, corona: 0.34 };
  }
  if (slice.isMonochrome) {
    return isDark
      ? { wash: 0.36, corona: 0.24 }
      : { wash: 0.18, corona: 0.12 };
  }
  return isDark
    ? { wash: 0.68, corona: 0.48 }
    : { wash: 0.38, corona: 0.24 };
}

interface AnimatedGlowArcProps {
  cx: number;
  cy: number;
  arcRadius: number;
  startAngle: number;
  endAngle: number;
  color: string;
  strokeWidth: number;
  targetOpacity: number;
}

const AnimatedGlowArc: React.FC<AnimatedGlowArcProps> = React.memo(
  ({
    cx,
    cy,
    arcRadius,
    startAngle,
    endAngle,
    color,
    strokeWidth,
    targetOpacity,
  }) => {
    const opacitySV = useSharedValue(targetOpacity);

    useEffect(() => {
      opacitySV.value = withTiming(targetOpacity, {
        duration: GLOW_TRANSITION_MS,
        easing: GLOW_EASING,
      });
    }, [opacitySV, targetOpacity]);

    const path = useMemo(
      () => describeDonutArcPath(cx, cy, arcRadius, startAngle, endAngle),
      [arcRadius, cx, cy, endAngle, startAngle],
    );

    if (!path) {
      return null;
    }

    return (
      <Path
        path={path}
        style="stroke"
        strokeWidth={strokeWidth}
        strokeCap="round"
        color={color}
        opacity={opacitySV}
        dither
      />
    );
  },
);

AnimatedGlowArc.displayName = 'AnimatedGlowArc';

export const DonutSkiaGlow: React.FC<DonutSkiaGlowProps> = ({
  size,
  cx,
  cy,
  radius,
  slices,
  hasSelection,
  isDark,
  sweepProgressSV,
}) => {
  const masterOpacity = useDerivedValue(() =>
    interpolate(sweepProgressSV.value, [0.06, 0.92], [0, 1], Extrapolation.CLAMP),
  );

  const blendMode = isDark ? 'screen' : 'srcOver';

  const maskRadius = radius + 1;
  const rimTuckStop = Math.max(0.85, Math.min(0.985, (radius - 3.5) / maskRadius));
  const innerWallStop = Math.max(
    0.8,
    Math.min(rimTuckStop - 0.01, (radius - 8) / maskRadius),
  );

  const washRadius = Math.max(20, radius - 8);
  const washStrokeWidth = Math.max(32, Math.round(radius * 0.24));
  const washBlur = Math.max(28, Math.round(radius * 0.26));

  const coronaRadius = radius;

  const washMaskPositions = useMemo(
    () => [0, 0.5, innerWallStop, rimTuckStop, 1],
    [innerWallStop, rimTuckStop],
  );

  const washMaskColors = useMemo(
    () => [
      isDark ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.25)',
      'rgba(255,255,255,0.82)',
      'rgba(255,255,255,1)',
      'rgba(255,255,255,1)',
      'rgba(255,255,255,0)',
    ],
    [isDark],
  );

  const coronaMaskPositions = useMemo(
    () => [0, 0.72, innerWallStop, rimTuckStop, 1],
    [innerWallStop, rimTuckStop],
  );

  const coronaMaskColors = useMemo(
    () => [
      'rgba(255,255,255,0)',
      'rgba(255,255,255,0.18)',
      'rgba(255,255,255,1)',
      'rgba(255,255,255,1)',
      'rgba(255,255,255,0)',
    ],
    [],
  );

  const washLayerPaint = useMemo(
    () => (
      <Paint dither>
        <Blur blur={washBlur} mode="decal" />
      </Paint>
    ),
    [washBlur],
  );

  const coronaLayerPaint = useMemo(
    () => (
      <Paint dither>
        <Blur blur={CORONA_BLUR} mode="decal" />
      </Paint>
    ),
    [],
  );

  if (slices.length === 0 || size <= 0 || radius <= 24) {
    return null;
  }

  return (
    <Canvas
      highBitDepth
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { width: size, height: size }]}
    >
      <Group opacity={masterOpacity}>
        <Mask
          mode="alpha"
          mask={
            <Circle cx={cx} cy={cy} r={maskRadius}>
              <RadialGradient
                c={vec(cx, cy)}
                r={maskRadius}
                positions={washMaskPositions}
                colors={washMaskColors}
              />
            </Circle>
          }
        >
          <Group blendMode={blendMode} dither layer={washLayerPaint}>
            {slices.map(slice => {
              const { wash } = getSliceGlowOpacities(slice, hasSelection, isDark);
              return (
                <AnimatedGlowArc
                  key={`wash-${slice.key}`}
                  cx={cx}
                  cy={cy}
                  arcRadius={washRadius}
                  startAngle={slice.startAngle}
                  endAngle={slice.endAngle}
                  color={slice.color}
                  strokeWidth={washStrokeWidth}
                  targetOpacity={wash}
                />
              );
            })}
          </Group>
        </Mask>

        <Mask
          mode="alpha"
          mask={
            <Circle cx={cx} cy={cy} r={maskRadius}>
              <RadialGradient
                c={vec(cx, cy)}
                r={maskRadius}
                positions={coronaMaskPositions}
                colors={coronaMaskColors}
              />
            </Circle>
          }
        >
          <Group blendMode={blendMode} dither layer={coronaLayerPaint}>
            {slices.map(slice => {
              const { corona } = getSliceGlowOpacities(
                slice,
                hasSelection,
                isDark,
              );
              return (
                <AnimatedGlowArc
                  key={`corona-${slice.key}`}
                  cx={cx}
                  cy={cy}
                  arcRadius={coronaRadius}
                  startAngle={slice.startAngle}
                  endAngle={slice.endAngle}
                  color={slice.color}
                  strokeWidth={CORONA_STROKE_WIDTH}
                  targetOpacity={corona}
                />
              );
            })}
          </Group>
        </Mask>
      </Group>
    </Canvas>
  );
};

