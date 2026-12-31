import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Canvas,
  LinearGradient,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import {
  buildFlowlyPalette,
  useResolvedColorScheme,
  type FlowlyBackdropPreset,
  type FlowlyThemePalette,
} from '@/shared/theme';

export const ACCOUNT_BACKDROP_PRESETS: ReadonlyArray<{
  preset: FlowlyBackdropPreset;
  hex: string;
  label: string;
}> = [
  { preset: 'emerald', hex: '#1AB78D', label: 'Изумрудный' },
  { preset: 'azure', hex: '#1392DF', label: 'Лазурный' },
  { preset: 'peach', hex: '#EB5528', label: 'Персиковый' },
  { preset: 'amethyst', hex: '#9A5DF0', label: 'Аметистовый' },
];

type BackdropStops = {
  grad: [string, string, string, string, string];
  glow1: [string, string, string];
  glow2: [string, string, string];
  glow3: [string, string, string];
};

const LINEAR_POSITIONS = [0, 0.26, 0.54, 0.8, 1];
const RADIAL_POSITIONS = [0, 0.48, 1];

function toBackdropStops(palette: FlowlyThemePalette): BackdropStops {
  return {
    grad: palette.gradientColors,
    glow1: palette.glowPrimaryColors,
    glow2: palette.glowSecondaryColors,
    glow3: palette.glowAccentColors,
  };
}

function blendColorArrays(a: string[], b: string[], t: number): string[] {
  'worklet';
  if (t >= 0.999 || a.length !== b.length) return b;
  if (t <= 0.001) return a;

  const out: string[] = [];
  for (let i = 0; i < a.length; i += 1) {
    out.push(interpolateColor(t, [0, 1], [a[i], b[i]]));
  }
  return out;
}

export interface AccountHeroBackdropProps {
  scrollY: SharedValue<number>;
  color: string;
  height: number;
  fadeDistance?: number;
  minOpacity?: number;
  animateShimmer?: boolean;
}

export const AccountHeroBackdrop: React.FC<AccountHeroBackdropProps> = ({
  scrollY,
  color,
  height,
  fadeDistance = 420,
  minOpacity = 0.22,
  animateShimmer = true,
}) => {
  const { width } = useWindowDimensions();
  const colorScheme = useResolvedColorScheme();
  const reducedMotion = Boolean(useReducedMotion());
  const shouldAnimateShimmer = animateShimmer && !reducedMotion;

  const palette = useMemo(
    () => buildFlowlyPalette(color, colorScheme),
    [color, colorScheme],
  );
  const stops = useMemo(() => toBackdropStops(palette), [palette]);
  const signature = `${palette.isDark}:${palette.paletteKey}`;

  const fromStops = useSharedValue<BackdropStops>(stops);
  const toStops = useSharedValue<BackdropStops>(stops);
  const themeProgress = useSharedValue(1);
  const lastSignatureRef = useRef(signature);

  useEffect(() => {
    if (signature === lastSignatureRef.current) return;
    lastSignatureRef.current = signature;

    fromStops.value = toStops.value;
    toStops.value = stops;
    themeProgress.value = 0;
    themeProgress.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [fromStops, signature, stops, themeProgress, toStops]);

  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimateShimmer) {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
      driftA.value = 0;
      driftB.value = 0;
      return undefined;
    }

    driftA.value = withRepeat(
      withTiming(1, { duration: 7500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    driftB.value = withRepeat(
      withTiming(1, { duration: 10500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );

    return () => {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
    };
  }, [shouldAnimateShimmer, driftA, driftB]);

  const glow1Center = useDerivedValue(() =>
    vec(width * 0.84 - driftA.value * 36, -height * 0.03 + driftB.value * 26),
  );

  const glow2Center = useDerivedValue(() =>
    vec(width * 0.1 + driftB.value * 34, height * 0.12 - driftA.value * 22),
  );

  const glow3Center = useDerivedValue(() =>
    vec(
      width * 0.48 + (driftA.value - 0.5) * 44,
      height * 0.24 + (driftB.value - 0.5) * 28,
    ),
  );

  const gradientColors = useDerivedValue<string[]>(() =>
    blendColorArrays(fromStops.value.grad, toStops.value.grad, themeProgress.value),
  );

  const glowPrimaryColors = useDerivedValue<string[]>(() =>
    blendColorArrays(fromStops.value.glow1, toStops.value.glow1, themeProgress.value),
  );

  const glowSecondaryColors = useDerivedValue<string[]>(() =>
    blendColorArrays(fromStops.value.glow2, toStops.value.glow2, themeProgress.value),
  );

  const glowAccentColors = useDerivedValue<string[]>(() =>
    blendColorArrays(fromStops.value.glow3, toStops.value.glow3, themeProgress.value),
  );

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    const opacity = interpolate(
      y,
      [0, fadeDistance * 0.25, fadeDistance * 0.65, fadeDistance],
      [1, 0.92, 0.42, minOpacity],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(
      y,
      [-height, 0, fadeDistance],
      [1.3, 1, 1],
      {
        extrapolateLeft: Extrapolation.EXTEND,
        extrapolateRight: Extrapolation.CLAMP,
      },
    );
    const translateY = interpolate(
      y,
      [-height, 0, fadeDistance],
      [height * 0.15, 0, -90],
      {
        extrapolateLeft: Extrapolation.EXTEND,
        extrapolateRight: Extrapolation.CLAMP,
      },
    );
    return {
      opacity,
      transform: [{ translateY }, { scale }],
    };
  }, [fadeDistance, height, minOpacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.backdrop,
        { height },
        backdropAnimatedStyle,
      ]}
    >
      <Canvas style={{ width, height }}>
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient
            start={vec(width * 0.12, 0)}
            end={vec(width * 0.88, height)}
            colors={gradientColors}
            positions={LINEAR_POSITIONS}
          />
        </Rect>

        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow1Center}
            r={width * 1.12}
            colors={glowPrimaryColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>

        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow2Center}
            r={width * 0.92}
            colors={glowSecondaryColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>

        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={glow3Center}
            r={width * 0.78}
            colors={glowAccentColors}
            positions={RADIAL_POSITIONS}
          />
        </Rect>
      </Canvas>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
