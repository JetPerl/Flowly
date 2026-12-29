import {
  AVATAR_COLLAPSE_DISTANCE,
  AVATAR_REST_RADIUS,
  computeDynamicIslandAvatarFrame,
  computeDynamicIslandMetrics,
  resolveDynamicIslandSnapTarget,
} from '@/features/profile/domain/dynamicIslandAvatarMath';

describe('features/profile/domain/dynamicIslandAvatarMath', () => {
  it('detects Dynamic Island on iOS devices with insets.top >= 54 and falls back cleanly otherwise', () => {
    const diMetrics = computeDynamicIslandMetrics(59, true);
    expect(diMetrics.hasDynamicIsland).toBe(true);
    expect(diMetrics.islandWidth).toBe(126);
    expect(diMetrics.islandHeight).toBe(37);
    expect(diMetrics.islandTop).toBe(11);
    expect(diMetrics.maskIslandWidth).toBeLessThan(diMetrics.islandWidth);
    expect(diMetrics.maskIslandHeight).toBeLessThan(diMetrics.islandHeight);
    expect(diMetrics.maskIslandTop).toBeGreaterThan(diMetrics.islandTop);
    expect(diMetrics.avatarRestRadius).toBe(AVATAR_REST_RADIUS);

    const notchMetrics = computeDynamicIslandMetrics(47, true);
    expect(notchMetrics.hasDynamicIsland).toBe(false);

    const androidMetrics = computeDynamicIslandMetrics(60, false);
    expect(androidMetrics.hasDynamicIsland).toBe(false);
  });

  it('keeps the avatar sharp, circular, and without metaball blur at rest and on pull-down', () => {
    const metrics = computeDynamicIslandMetrics(59, true);

    const rest = computeDynamicIslandAvatarFrame(0, metrics);
    expect(rest.progress).toBe(0);
    expect(rest.avatarCenterY).toBe(metrics.avatarRestCenterY);
    expect(rest.avatarRadius).toBe(AVATAR_REST_RADIUS);
    expect(rest.metaballBlur).toBe(0);
    expect(rest.imageBlur).toBe(0);
    expect(rest.darkenOpacity).toBe(0);
    expect(rest.layerOpacity).toBe(1);

    const pulled = computeDynamicIslandAvatarFrame(-60, metrics);
    expect(pulled.progress).toBe(0);
    expect(pulled.avatarCenterY).toBe(metrics.avatarRestCenterY);
    expect(pulled.avatarRadius).toBeGreaterThan(AVATAR_REST_RADIUS);
    expect(pulled.metaballBlur).toBe(0);
    expect(pulled.imageBlur).toBe(0);
    expect(pulled.darkenOpacity).toBe(0);
    expect(pulled.layerOpacity).toBe(1);
  });

  it('keeps the avatar crisp during early upward glide and engages metaball suction near Dynamic Island', () => {
    const metrics = computeDynamicIslandMetrics(59, true);

    // Early scroll: avatar is still well below Dynamic Island, so no premature metaball blur or darkening
    const early = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE * 0.18, metrics);
    expect(early.avatarCenterY).toBeLessThan(metrics.avatarRestCenterY);
    expect(early.metaballBlur).toBe(0);
    expect(early.islandMaskOpacity).toBe(0);
    expect(early.imageBlur).toBe(0);
    expect(early.darkenOpacity).toBe(0);
    expect(early.layerOpacity).toBe(1);

    // Approach / contact zone: liquid metaball bridge engages as avatar reaches Dynamic Island lip
    const contact = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE * 0.62, metrics);
    expect(contact.avatarCenterY).toBeLessThan(metrics.avatarRestCenterY);
    expect(contact.avatarCenterY).toBeGreaterThan(metrics.islandCenterY);
    expect(contact.avatarRadius).toBeLessThan(AVATAR_REST_RADIUS);
    expect(contact.metaballBlur).toBeGreaterThan(10);
    expect(contact.islandMaskOpacity).toBeGreaterThan(0.95);
    expect(contact.imageBlur).toBeGreaterThan(4);
    expect(contact.darkenOpacity).toBeLessThan(0.2);
    expect(contact.layerOpacity).toBe(1);

    // Late absorption: melts smoothly into pure black inside the Dynamic Island
    const late = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE * 0.82, metrics);
    expect(late.darkenOpacity).toBeGreaterThan(0.5);
    expect(late.darkenOpacity).toBeLessThan(1);

    // By progress = 0.95 (before layerOpacity begins fading at 0.96), the entire avatar
    // is tucked strictly inside the physical Dynamic Island on both 59pt and 62pt inset models.
    const tucked59 = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE * 0.95, metrics);
    expect(tucked59.avatarCenterY + tucked59.avatarRadius).toBeLessThanOrEqual(
      metrics.islandTop + metrics.islandHeight,
    );
    expect(tucked59.layerOpacity).toBe(1);

    const metrics62 = computeDynamicIslandMetrics(62, true);
    const tucked62 = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE * 0.95, metrics62);
    expect(tucked62.avatarCenterY + tucked62.avatarRadius).toBeLessThanOrEqual(
      metrics62.islandTop + metrics62.islandHeight,
    );
    expect(tucked62.layerOpacity).toBe(1);

    const absorbed = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE, metrics);
    expect(absorbed.progress).toBe(1);
    expect(absorbed.avatarCenterY).toBeCloseTo(metrics.islandCenterY, 2);
    expect(absorbed.avatarCenterY + absorbed.avatarRadius).toBeLessThan(
      metrics.islandTop + metrics.islandHeight,
    );
    expect(absorbed.darkenOpacity).toBe(1);
    expect(absorbed.layerOpacity).toBe(0);
    expect(absorbed.metaballBlur).toBe(0);
  });

  it('anchors the same metaball absorption animation to the top screen edge on Android and notched iOS', () => {
    for (const metrics of [
      computeDynamicIslandMetrics(32, false),
      computeDynamicIslandMetrics(47, true),
    ]) {
      expect(metrics.hasDynamicIsland).toBe(false);
      expect(metrics.maskIslandTop).toBe(-24);
      expect(metrics.maskIslandTop + metrics.maskIslandHeight).toBe(0);

      // As the avatar approaches y = 0, metaball bridge & image blur engage cleanly
      const contact = computeDynamicIslandAvatarFrame(
        AVATAR_COLLAPSE_DISTANCE * 0.72,
        metrics,
      );
      expect(contact.metaballBlur).toBeGreaterThan(0);
      expect(contact.islandMaskOpacity).toBeGreaterThan(0.95);
      expect(contact.imageBlur).toBeGreaterThan(0);

      // By progress = 0.95 (before layerOpacity begins fading at 0.96), the avatar
      // is already tucked strictly above y = 0.
      const tucked = computeDynamicIslandAvatarFrame(
        AVATAR_COLLAPSE_DISTANCE * 0.95,
        metrics,
      );
      expect(tucked.avatarCenterY + tucked.avatarRadius).toBeLessThanOrEqual(0);
      expect(tucked.layerOpacity).toBe(1);

      // By progress = 0.96, the metaball bridge & anchor mask have fully disengaged
      // so no blurred black tail protrudes below y = 0.
      const disengaged = computeDynamicIslandAvatarFrame(
        AVATAR_COLLAPSE_DISTANCE * 0.96,
        metrics,
      );
      expect(disengaged.metaballBlur).toBe(0);
      expect(disengaged.islandMaskOpacity).toBe(0);

      // By progress = 0.99, the overlay is guaranteed fully transparent even if scrollTo
      // rounds 1-2dp shy of collapseDistance on Android.
      const almostDone = computeDynamicIslandAvatarFrame(
        AVATAR_COLLAPSE_DISTANCE * 0.99,
        metrics,
      );
      expect(almostDone.layerOpacity).toBe(0);

      const done = computeDynamicIslandAvatarFrame(AVATAR_COLLAPSE_DISTANCE, metrics);
      expect(done.avatarCenterY + done.avatarRadius).toBeLessThan(0);
      expect(done.darkenOpacity).toBe(1);
      expect(done.layerOpacity).toBe(0);
      expect(done.metaballBlur).toBe(0);
    }
  });

  it('snaps intermediate scroll positions to either expanded (0) or fully absorbed state', () => {
    expect(resolveDynamicIslandSnapTarget(0, 0)).toBeNull();
    expect(resolveDynamicIslandSnapTarget(-20, 0)).toBeNull();
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE, 0)).toBeNull();
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE + 40, 0)).toBeNull();

    // Gentle release below midpoint snaps back to expanded avatar
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE * 0.25, 0)).toBe(0);
    // Release past midpoint snaps into Dynamic Island
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE * 0.65, 0)).toBe(
      AVATAR_COLLAPSE_DISTANCE,
    );
    // Directional flick overrides midpoint
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE * 0.2, 0.6)).toBe(
      AVATAR_COLLAPSE_DISTANCE,
    );
    expect(resolveDynamicIslandSnapTarget(AVATAR_COLLAPSE_DISTANCE * 0.75, -0.6)).toBe(0);
  });
});

