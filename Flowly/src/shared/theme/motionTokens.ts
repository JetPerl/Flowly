export const MOTION_DURATION = {
  instant: 120,
  fast: 180,
  normal: 220,
  collapse: 230,
  standard: 260,
  expand: 280,
  emphasis: 380,
  ambientTone: 520,
} as const;

export const MOTION_BEZIER = {
  standard: [0.22, 1, 0.36, 1] as const,
  decelerate: [0.33, 1, 0.68, 1] as const,
  inOut: [0.65, 0, 0.35, 1] as const,
} as const;

export const MOTION_SPRING = {
  pressIn: { damping: 16, stiffness: 360, mass: 0.55 } as const,
  pressOut: { damping: 15, stiffness: 280, mass: 0.6 } as const,
  snappy: { damping: 18, stiffness: 320, mass: 0.7 } as const,
  gentle: { damping: 20, stiffness: 280, mass: 0.8 } as const,
} as const;

