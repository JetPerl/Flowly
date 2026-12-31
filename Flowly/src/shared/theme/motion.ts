import { Easing, cubicBezier } from 'react-native-reanimated';
import { MOTION_BEZIER } from './motionTokens';

export * from './motionTokens';

export const MOTION_EASING = {
  standard: Easing.bezier(...MOTION_BEZIER.standard),
  decelerate: Easing.out(Easing.cubic),
  inOut: Easing.inOut(Easing.cubic),
  ambient: Easing.inOut(Easing.sin),
} as const;

export const MOTION_CSS_EASING = {
  standard: cubicBezier(...MOTION_BEZIER.standard),
  decelerate: cubicBezier(...MOTION_BEZIER.decelerate),
  inOut: cubicBezier(...MOTION_BEZIER.inOut),
} as const;

