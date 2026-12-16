export interface DynamicIslandMetrics {
  hasDynamicIsland: boolean;
  /** Physical hardware Dynamic Island dimensions */
  islandWidth: number;
  islandHeight: number;
  islandTop: number;
  islandRadius: number;
  islandCenterY: number;
  /** Inset mask pill kept strictly inside the physical Dynamic Island so blur never bleeds outside */
  maskIslandWidth: number;
  maskIslandHeight: number;
  maskIslandTop: number;
  maskIslandRadius: number;
  avatarRestSize: number;
  avatarRestRadius: number;
  avatarRestTop: number;
  avatarRestCenterY: number;
  collapseDistance: number;
}

export interface DynamicIslandAvatarFrame {
  /** Normalized collapse progress in [0, 1] */
  progress: number;
  /** Center Y of the moving avatar circle in screen coordinates */
  avatarCenterY: number;
  /** Current radius of the moving avatar circle */
  avatarRadius: number;
  /** Gaussian blur radius for the Skia metaball silhouette mask */
  metaballBlur: number;
  /** Whether the Dynamic Island capsule should participate in the metaball mask */
  islandMaskOpacity: number;
  /** Gaussian blur radius applied to the avatar photo inside the mask */
  imageBlur: number;
  /** Darkening overlay opacity [0..1] melting the blurred photo into black */
  darkenOpacity: number;
  /** Overall visibility of the Skia avatar layer [0..1] */
  layerOpacity: number;
}

export const AVATAR_REST_SIZE = 100;
export const AVATAR_REST_RADIUS = AVATAR_REST_SIZE / 2;
/**
 * Exact scroll distance from resting hero position (`avatarRestTop = insetsTop + 48`)
 * until the first settings card lands cleanly 16pt below the collapsed 44pt nav bar
 * (`48 + 100 + 14 + 28 + 4 + 19 + 24 - (44 + 16) = 177`), leaving zero dead gap.
 */
export const AVATAR_COLLAPSE_DISTANCE = 177;
export const DYNAMIC_ISLAND_INSET_THRESHOLD = 54;

/**
 * Standard iOS Dynamic Island geometry (14 Pro / 15 / 16 / 17 series):
 * hardware pill sits at y=11..48 (126x37pt).
 * Our metaball mask pill is intentionally inset (84x24pt at y=17..41) so even after
 * Gaussian blur + 0.50 alpha threshold its top/left/right edges stay strictly behind
 * the physical hardware cutout and never bloat or fuzz the Dynamic Island silhouette.
 */
export function computeDynamicIslandMetrics(
  insetsTop: number,
  isIos: boolean,
): DynamicIslandMetrics {
  const hasDynamicIsland = isIos && insetsTop >= DYNAMIC_ISLAND_INSET_THRESHOLD;
  const islandWidth = 126;
  const islandHeight = 37;
  // iPhone 14 Pro / 15 / 16 (insetsTop=59) -> y=11; iPhone 16 Pro / 17 Pro (insetsTop=62) -> y=14
  const islandTop = hasDynamicIsland ? Math.max(11, insetsTop - 48) : 0;
  const islandRadius = islandHeight / 2;
  const islandCenterY = islandTop + islandRadius;

  const maskIslandWidth = 84;
  const maskIslandHeight = 24;
  const maskIslandTop = hasDynamicIsland ? islandTop + 6 : 0;
  const maskIslandRadius = maskIslandHeight / 2;

  const avatarRestTop = Math.max(insetsTop, 20) + 48;
  const avatarRestCenterY = avatarRestTop + AVATAR_REST_RADIUS;

  return {
    hasDynamicIsland,
    islandWidth,
    islandHeight,
    islandTop,
    islandRadius,
    islandCenterY,
    maskIslandWidth,
    maskIslandHeight,
    maskIslandTop,
    maskIslandRadius,
    avatarRestSize: AVATAR_REST_SIZE,
    avatarRestRadius: AVATAR_REST_RADIUS,
    avatarRestTop,
    avatarRestCenterY,
    collapseDistance: AVATAR_COLLAPSE_DISTANCE,
  };
}

function clamp01(value: number): number {
  'worklet';
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function lerp(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  'worklet';
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Worklet-safe pure function computing the exact Telegram-style Dynamic Island
 * avatar absorption frame for a given vertical scroll offset (`scrollY`).
 */
export function computeDynamicIslandAvatarFrame(
  scrollY: number,
  metrics: DynamicIslandMetrics,
): DynamicIslandAvatarFrame {
  'worklet';

  const {
    hasDynamicIsland,
    islandTop,
    islandHeight,
    islandCenterY,
    avatarRestRadius,
    avatarRestCenterY,
    collapseDistance,
  } = metrics;

  // Overscroll / pull-down: gently expand and pull the sharp circular avatar downward
  if (scrollY < 0) {
    const pullRatio = clamp01(-scrollY / 140);
    return {
      progress: 0,
      avatarCenterY: avatarRestCenterY - scrollY * 0.45,
      avatarRadius: avatarRestRadius + pullRatio * 7,
      metaballBlur: 0,
      islandMaskOpacity: 0,
      imageBlur: 0,
      darkenOpacity: 0,
      layerOpacity: 1,
    };
  }

  const progress = clamp01(scrollY / collapseDistance);

  // Target Y: center of the Dynamic Island on DI devices, or top edge on non-DI devices
  const targetCenterY = hasDynamicIsland ? islandCenterY : Math.max(12, avatarRestCenterY - 110);
  // Keep the avatar substantially fuller (~48pt diameter on DI) all the way as it melts into
  // the Dynamic Island so it never shrinks down to a tiny dot before vanishing.
  const targetRadius = hasDynamicIsland ? 24 : 28;

  // Avatar rises ~1:1 with the scroll through the open gap, then accelerates & gently compresses
  const travelCurve = Math.pow(progress, 1.08);
  const avatarCenterY = lerp(avatarRestCenterY, targetCenterY, travelCurve);
  const avatarRadius = lerp(avatarRestRadius, targetRadius, Math.pow(progress, 1.55));

  // Engage the metaball bridge only once the avatar's top edge approaches the Dynamic Island lip,
  // keeping the circle crisp and free of premature suction while gliding across the open top space.
  let metaballBlur = 0;
  let islandMaskOpacity = 0;
  if (hasDynamicIsland) {
    const islandBottom = islandTop + islandHeight;
    const avatarTop = avatarCenterY - avatarRadius;
    const gapToIsland = avatarTop - islandBottom;

    // 0 when far (> 30pt below island), smoothly ramps to 1 as gap closes down to ~6pt
    const proximity = 1 - smoothstep(6, 30, gapToIsland);
    const maskProximity = 1 - smoothstep(14, 36, gapToIsland);
    const disengage = 1 - smoothstep(0.85, 0.97, progress);

    metaballBlur = 13.5 * proximity * disengage;
    islandMaskOpacity = maskProximity * (1 - smoothstep(0.92, 1, progress));
  }

  // Keep the avatar photo crisp & colorful while rising through the open space;
  // soften as the suction bridge grabs it and melt into pure black during the final tuck.
  const imageBlur = smoothstep(0.32, 0.82, progress) * 11;
  const darkenOpacity = hasDynamicIsland
    ? smoothstep(0.58, 0.94, progress)
    : smoothstep(0.52, 0.94, progress) * 0.6;

  // Hide the overlay completely once fully absorbed so zero stray pixels remain
  const layerOpacity = hasDynamicIsland
    ? 1 - smoothstep(0.92, 0.99, progress)
    : 1 - smoothstep(0.58, 0.94, progress);

  return {
    progress,
    avatarCenterY,
    avatarRadius,
    metaballBlur,
    islandMaskOpacity,
    imageBlur,
    darkenOpacity,
    layerOpacity,
  };
}

/**
 * Enforces two resting states (0 = expanded circular avatar, collapseDistance = absorbed into Dynamic Island)
 * whenever the user releases the scroll inside the transition zone (0, collapseDistance).
 * Returns null if scrollY is already outside the transition zone (free scrolling).
 */
export function resolveDynamicIslandSnapTarget(
  scrollY: number,
  velocityY: number,
  collapseDistance: number = AVATAR_COLLAPSE_DISTANCE,
): number | null {
  if (scrollY <= 2 || scrollY >= collapseDistance - 2) {
    return null;
  }
  if (velocityY > 0.2) {
    return collapseDistance;
  }
  if (velocityY < -0.2) {
    return 0;
  }
  return scrollY >= collapseDistance * 0.45 ? collapseDistance : 0;
}
