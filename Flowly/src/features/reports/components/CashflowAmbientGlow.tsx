import React, { useEffect, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  cancelAnimation,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {
  Canvas,
  LinearGradient,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import { MOTION_DURATION, MOTION_EASING } from '@/shared/theme';
import type { CashflowGlowTone } from '../domain/reportSelectors';

export interface CashflowAmbientGlowProps {
  tone: CashflowGlowTone;
  height: number;
  isDark: boolean;
  animateShimmer?: boolean;
}

type RgbaTuple = readonly [number, number, number, number];

type TonePalette = {
  grad: readonly [RgbaTuple, RgbaTuple, RgbaTuple, RgbaTuple, RgbaTuple];
  glow1: readonly [RgbaTuple, RgbaTuple, RgbaTuple];
  glow2: readonly [RgbaTuple, RgbaTuple, RgbaTuple];
  glow3: readonly [RgbaTuple, RgbaTuple, RgbaTuple];
};

const LINEAR_POSITIONS = [0, 0.28, 0.56, 0.82, 1];
const RADIAL_POSITIONS = [0, 0.5, 1];
const TONE_TRANSITION_MS = MOTION_DURATION.ambientTone;
const TONE_EASING = MOTION_EASING.standard;

const DARK_TONES: Record<CashflowGlowTone, TonePalette> = {
  positive: {
    grad: [
      [12, 102, 68, 0.34],
      [10, 74, 52, 0.22],
      [8, 46, 34, 0.1],
      [6, 24, 18, 0.03],
      [0, 0, 0, 0],
    ],
    glow1: [
      [32, 198, 136, 0.15],
      [18, 146, 102, 0.05],
      [18, 146, 102, 0],
    ],
    glow2: [
      [14, 156, 138, 0.12],
      [10, 104, 96, 0.04],
      [10, 104, 96, 0],
    ],
    glow3: [
      [96, 214, 158, 0.07],
      [48, 178, 128, 0.02],
      [48, 178, 128, 0],
    ],
  },
  negative: {
    grad: [
      [136, 26, 44, 0.36],
      [96, 20, 34, 0.23],
      [56, 14, 24, 0.1],
      [26, 9, 14, 0.03],
      [0, 0, 0, 0],
    ],
    glow1: [
      [232, 64, 92, 0.16],
      [194, 34, 62, 0.06],
      [194, 34, 62, 0],
    ],
    glow2: [
      [208, 48, 98, 0.12],
      [150, 30, 70, 0.04],
      [150, 30, 70, 0],
    ],
    glow3: [
      [238, 114, 136, 0.07],
      [204, 66, 92, 0.02],
      [204, 66, 92, 0],
    ],
  },
  zero: {
    grad: [
      [228, 232, 240, 0.16],
      [188, 194, 206, 0.1],
      [134, 140, 152, 0.045],
      [84, 90, 100, 0.015],
      [0, 0, 0, 0],
    ],
    glow1: [
      [248, 250, 255, 0.12],
      [216, 222, 232, 0.045],
      [216, 222, 232, 0],
    ],
    glow2: [
      [224, 230, 244, 0.09],
      [188, 196, 210, 0.03],
      [188, 196, 210, 0],
    ],
    glow3: [
      [248, 250, 255, 0.065],
      [224, 230, 240, 0.02],
      [224, 230, 240, 0],
    ],
  },
};

const LIGHT_TONES: Record<CashflowGlowTone, TonePalette> = {
  positive: {
    grad: [
      [34, 197, 94, 0.065],
      [34, 197, 94, 0.04],
      [34, 197, 94, 0.018],
      [34, 197, 94, 0.005],
      [245, 246, 250, 0],
    ],
    glow1: [
      [16, 185, 129, 0.05],
      [34, 197, 94, 0.02],
      [34, 197, 94, 0],
    ],
    glow2: [
      [20, 184, 166, 0.04],
      [20, 184, 166, 0.015],
      [20, 184, 166, 0],
    ],
    glow3: [
      [110, 231, 183, 0.032],
      [52, 211, 153, 0.01],
      [52, 211, 153, 0],
    ],
  },
  negative: {
    grad: [
      [255, 77, 94, 0.065],
      [255, 77, 94, 0.04],
      [255, 77, 94, 0.018],
      [255, 77, 94, 0.005],
      [245, 246, 250, 0],
    ],
    glow1: [
      [244, 63, 94, 0.05],
      [255, 77, 94, 0.02],
      [255, 77, 94, 0],
    ],
    glow2: [
      [236, 72, 153, 0.038],
      [236, 72, 153, 0.014],
      [236, 72, 153, 0],
    ],
    glow3: [
      [253, 164, 175, 0.032],
      [251, 113, 133, 0.01],
      [251, 113, 133, 0],
    ],
  },
  zero: {
    grad: [
      [255, 255, 255, 0.32],
      [255, 255, 255, 0.2],
      [250, 251, 254, 0.09],
      [245, 246, 250, 0.025],
      [245, 246, 250, 0],
    ],
    glow1: [
      [255, 255, 255, 0.26],
      [248, 250, 252, 0.1],
      [245, 246, 250, 0],
    ],
    glow2: [
      [226, 232, 240, 0.12],
      [226, 232, 240, 0.04],
      [245, 246, 250, 0],
    ],
    glow3: [
      [255, 255, 255, 0.18],
      [255, 255, 255, 0.06],
      [245, 246, 250, 0],
    ],
  },
};

function blendToneStops(
  pos: readonly RgbaTuple[],
  neg: readonly RgbaTuple[],
  zero: readonly RgbaTuple[],
  wPos: number,
  wNeg: number,
  wZero: number,
): string[] {
  'worklet';

  const out: string[] = [];
  for (let i = 0; i < pos.length; i += 1) {
    const p = pos[i];
    const n = neg[i];
    const z = zero[i];
    const r = Math.round(p[0] * wPos + n[0] * wNeg + z[0] * wZero);
    const g = Math.round(p[1] * wPos + n[1] * wNeg + z[1] * wZero);
    const b = Math.round(p[2] * wPos + n[2] * wNeg + z[2] * wZero);
    const a = p[3] * wPos + n[3] * wNeg + z[3] * wZero;
    out.push(`rgba(${r}, ${g}, ${b}, ${a.toFixed(4)})`);
  }
  return out;
}

export const CashflowAmbientGlow: React.FC<CashflowAmbientGlowProps> = ({
  tone,
  height,
  isDark,
  animateShimmer = true,
}) => {
  const { width } = useWindowDimensions();
  const isTabBarHidden = useTabBarVisibilityStore(s => s.hidden);
  const reducedMotion = Boolean(useReducedMotion());
  const shouldAnimateShimmer = animateShimmer && !isTabBarHidden && !reducedMotion;

  const posWeight = useSharedValue(tone === 'positive' ? 1 : 0);
  const negWeight = useSharedValue(tone === 'negative' ? 1 : 0);
  const zeroWeight = useSharedValue(tone === 'zero' ? 1 : 0);
  const isDarkSV = useSharedValue(isDark);
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    isDarkSV.value = isDark;
  }, [isDark, isDarkSV]);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    if (reducedMotion) {
      posWeight.value = tone === 'positive' ? 1 : 0;
      negWeight.value = tone === 'negative' ? 1 : 0;
      zeroWeight.value = tone === 'zero' ? 1 : 0;
      return;
    }

    const config = { duration: TONE_TRANSITION_MS, easing: TONE_EASING };
    posWeight.value = withTiming(tone === 'positive' ? 1 : 0, config);
    negWeight.value = withTiming(tone === 'negative' ? 1 : 0, config);
    zeroWeight.value = withTiming(tone === 'zero' ? 1 : 0, config);
  }, [negWeight, posWeight, reducedMotion, tone, zeroWeight]);

  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimateShimmer) {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
      return;
    }

    driftA.value = withRepeat(
      withTiming(1, { duration: 7500, easing: MOTION_EASING.ambient }),
      -1,
      true,
    );
    driftB.value = withRepeat(
      withTiming(1, { duration: 10500, easing: MOTION_EASING.ambient }),
      -1,
      true,
    );

    return () => {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
    };
  }, [driftA, driftB, shouldAnimateShimmer]);

  const glow1Center = useDerivedValue(() =>
    vec(width * 0.82 - driftA.value * 34, -height * 0.04 + driftB.value * 22),
  );

  const glow2Center = useDerivedValue(() =>
    vec(width * 0.14 + driftB.value * 32, height * 0.06 - driftA.value * 18),
  );

  const glow3Center = useDerivedValue(() =>
    vec(
      width * 0.5 + (driftA.value - 0.5) * 42,
      height * 0.16 + (driftB.value - 0.5) * 22,
    ),
  );

  const gradientColors = useDerivedValue<string[]>(() => {
    const palette = isDarkSV.value ? DARK_TONES : LIGHT_TONES;
    return blendToneStops(
      palette.positive.grad,
      palette.negative.grad,
      palette.zero.grad,
      posWeight.value,
      negWeight.value,
      zeroWeight.value,
    );
  });

  const glowPrimaryColors = useDerivedValue<string[]>(() => {
    const palette = isDarkSV.value ? DARK_TONES : LIGHT_TONES;
    return blendToneStops(
      palette.positive.glow1,
      palette.negative.glow1,
      palette.zero.glow1,
      posWeight.value,
      negWeight.value,
      zeroWeight.value,
    );
  });

  const glowSecondaryColors = useDerivedValue<string[]>(() => {
    const palette = isDarkSV.value ? DARK_TONES : LIGHT_TONES;
    return blendToneStops(
      palette.positive.glow2,
      palette.negative.glow2,
      palette.zero.glow2,
      posWeight.value,
      negWeight.value,
      zeroWeight.value,
    );
  });

  const glowAccentColors = useDerivedValue<string[]>(() => {
    const palette = isDarkSV.value ? DARK_TONES : LIGHT_TONES;
    return blendToneStops(
      palette.positive.glow3,
      palette.negative.glow3,
      palette.zero.glow3,
      posWeight.value,
      negWeight.value,
      zeroWeight.value,
    );
  });

  if (width <= 0 || height <= 0) {
    return null;
  }

  return (
    <Canvas highBitDepth style={{ width, height }}>
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient
          start={vec(width * 0.14, 0)}
          end={vec(width * 0.86, height)}
          colors={gradientColors}
          positions={LINEAR_POSITIONS}
        />
      </Rect>

      <Rect x={0} y={0} width={width} height={height}>
        <RadialGradient
          c={glow1Center}
          r={Math.min(width * 0.92, height * 0.82)}
          colors={glowPrimaryColors}
          positions={RADIAL_POSITIONS}
        />
      </Rect>

      <Rect x={0} y={0} width={width} height={height}>
        <RadialGradient
          c={glow2Center}
          r={Math.min(width * 0.84, height * 0.78)}
          colors={glowSecondaryColors}
          positions={RADIAL_POSITIONS}
        />
      </Rect>

      <Rect x={0} y={0} width={width} height={height}>
        <RadialGradient
          c={glow3Center}
          r={Math.min(width * 0.72, height * 0.68)}
          colors={glowAccentColors}
          positions={RADIAL_POSITIONS}
        />
      </Rect>
    </Canvas>
  );
};

