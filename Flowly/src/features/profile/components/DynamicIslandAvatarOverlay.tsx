import React, { useMemo } from 'react';
import {
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Blur,
  Canvas,
  Circle,
  ColorMatrix,
  Group,
  Image as SkiaImage,
  LinearGradient,
  Mask,
  Paint,
  Rect,
  RoundedRect,
  Text as SkiaText,
  matchFont,
  rect,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import {
  computeDynamicIslandAvatarFrame,
  type DynamicIslandMetrics,
} from '../domain/dynamicIslandAvatarMath';

export function getSymbolicAvatarGradient(isDark: boolean): [string, string] {
  return isDark ? ['#525866', '#3A3F4B'] : ['#A3AAB8', '#868E9E'];
}

export interface DynamicIslandAvatarOverlayProps {
  scrollY: SharedValue<number>;
  avatarUri: string | null;
  initials: string | null;
  metrics: DynamicIslandMetrics;
  isDark: boolean;
}

export const DynamicIslandAvatarOverlay: React.FC<DynamicIslandAvatarOverlayProps> = ({
  scrollY,
  avatarUri,
  initials,
  metrics,
  isDark,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const normalizedUri =
    typeof avatarUri === 'string' && avatarUri.trim().length > 0
      ? avatarUri.trim()
      : null;
  const skiaImage = useImage(normalizedUri);

  const isMultiChar = (initials?.length ?? 0) > 1;
  const skiaFont = useMemo(() => {
    try {
      return matchFont({ fontSize: isMultiChar ? 36 : 42, fontWeight: '600' });
    } catch {
      return null;
    }
  }, [isMultiChar]);

  const initialsOffset = useMemo(() => {
    if (!initials || !skiaFont) return null;
    try {
      const bounds = skiaFont.measureText(initials);
      if (!Number.isFinite(bounds.width) || bounds.width <= 0) return null;
      return {
        x: -(bounds.x + bounds.width / 2),
        y: -(bounds.y + bounds.height / 2),
      };
    } catch {
      return null;
    }
  }, [initials, skiaFont]);

  const symbolicGradientColors = useMemo(
    () => getSymbolicAvatarGradient(isDark),
    [isDark],
  );
  const symbolicGradStart = useMemo(
    () => vec(0, -metrics.avatarRestRadius),
    [metrics.avatarRestRadius],
  );
  const symbolicGradEnd = useMemo(
    () => vec(0, metrics.avatarRestRadius),
    [metrics.avatarRestRadius],
  );

  const cx = screenWidth / 2;
  const maskIslandX = cx - metrics.maskIslandWidth / 2;
  const canvasHeight = Math.ceil(metrics.avatarRestCenterY + metrics.avatarRestRadius + 140);
  // Clip at the vertical centerline of the physical Dynamic Island on DI devices,
  // and at y = 0 on non-DI devices (Android / notched iOS) so nothing leaks past the top edge.
  const clipBounds = useMemo(
    () =>
      metrics.hasDynamicIsland
        ? rect(0, metrics.islandCenterY, screenWidth, canvasHeight - metrics.islandCenterY)
        : rect(0, 0, screenWidth, canvasHeight),
    [canvasHeight, metrics.hasDynamicIsland, metrics.islandCenterY, screenWidth],
  );

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: computeDynamicIslandAvatarFrame(scrollY.value, metrics).layerOpacity,
  }));

  const frame = useDerivedValue(() =>
    computeDynamicIslandAvatarFrame(scrollY.value, metrics),
  );

  const avatarCenterY = useDerivedValue(() => frame.value.avatarCenterY);
  const avatarRadius = useDerivedValue(() => frame.value.avatarRadius);
  const metaballBlur = useDerivedValue(() => frame.value.metaballBlur);
  const islandMaskOpacity = useDerivedValue(() => frame.value.islandMaskOpacity);
  const imageBlur = useDerivedValue(() => frame.value.imageBlur);
  const darkenOpacity = useDerivedValue(() => frame.value.darkenOpacity);
  const layerOpacity = useDerivedValue(() => frame.value.layerOpacity);

  // Smoothly transition from identity matrix at rest (crisp circular anti-aliasing)
  // to a steep 0.50 alpha threshold (42 * alpha - 21) during the liquid merge so the
  // metaball contour is razor-sharp with zero outward expansion or fuzzy halo.
  const metaballMatrix = useDerivedValue(() => {
    const t = Math.min(1, frame.value.metaballBlur / 4);
    const alphaGain = 1 + 41 * t;
    const alphaBias = -21 * t;
    return [
      1, 0, 0, 0, 0,
      0, 1, 0, 0, 0,
      0, 0, 1, 0, 0,
      0, 0, 0, alphaGain, alphaBias,
    ];
  });

  // Keep the avatar photo strictly 1:1 with the circle (no zoom or vertical distortion).
  // The black base layer fills the liquid suction neck descending from Dynamic Island.
  const imageSize = useDerivedValue(() => frame.value.avatarRadius * 2);
  const imageX = useDerivedValue(() => cx - frame.value.avatarRadius);
  const imageY = useDerivedValue(
    () => frame.value.avatarCenterY - frame.value.avatarRadius,
  );

  const symbolicTransform = useDerivedValue(() => [
    { translateX: cx },
    { translateY: frame.value.avatarCenterY },
    { scale: frame.value.avatarRadius / metrics.avatarRestRadius },
  ]);

  // Smooth black suction gradient from the anchor lip (Dynamic Island or top screen edge) onto the upper edge of the avatar
  const neckGradStartY = metrics.hasDynamicIsland
    ? metrics.islandTop + metrics.islandHeight - 4
    : 0;
  const neckGradStart = useMemo(
    () => vec(cx, neckGradStartY),
    [cx, neckGradStartY],
  );
  const neckGradEnd = useDerivedValue(() =>
    vec(
      cx,
      Math.max(
        neckGradStartY + 1,
        frame.value.avatarCenterY - frame.value.avatarRadius * 0.05,
      ),
    ),
  );

  const maskLayerPaint = useMemo(
    () => (
      <Paint>
        <Blur blur={metaballBlur} />
        <ColorMatrix matrix={metaballMatrix} />
      </Paint>
    ),
    [metaballBlur, metaballMatrix],
  );

  const symbolicBlurPaint = useMemo(
    () => (
      <Paint>
        <Blur blur={imageBlur} />
      </Paint>
    ),
    [imageBlur],
  );

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.overlay, { height: canvasHeight }, overlayAnimatedStyle]}
    >
      <Canvas
        pointerEvents="none"
        style={{ width: screenWidth, height: canvasHeight }}
      >
        <Group opacity={layerOpacity} clip={clipBounds}>
          <Mask
            mode="alpha"
            mask={
              <Group layer={maskLayerPaint}>
                {/* Anchor pill inside the physical Dynamic Island cutout, or flush above y=0 on non-DI devices */}
                <RoundedRect
                  x={maskIslandX}
                  y={metrics.maskIslandTop}
                  width={metrics.maskIslandWidth}
                  height={metrics.maskIslandHeight}
                  r={metrics.maskIslandRadius}
                  color="#FFFFFF"
                  opacity={islandMaskOpacity}
                />
                <Circle
                  cx={cx}
                  cy={avatarCenterY}
                  r={avatarRadius}
                  color="#FFFFFF"
                />
              </Group>
            }
          >
            {/* Solid black base so the liquid bridge merges seamlessly into the hardware Dynamic Island */}
            <Rect
              x={0}
              y={0}
              width={screenWidth}
              height={canvasHeight}
              color="#000000"
            />

            {skiaImage ? (
              /* Unzoomed 1:1 circular avatar photo gently blurring as it is pulled upward */
              <SkiaImage
                image={skiaImage}
                x={imageX}
                y={imageY}
                width={imageSize}
                height={imageSize}
                fit="cover"
              >
                <Blur blur={imageBlur} />
              </SkiaImage>
            ) : (
              /* Symbolic initials avatar always animated inside the Skia metaball mask */
              <Group transform={symbolicTransform} layer={symbolicBlurPaint}>
                <Circle cx={0} cy={0} r={metrics.avatarRestRadius}>
                  <LinearGradient
                    start={symbolicGradStart}
                    end={symbolicGradEnd}
                    colors={symbolicGradientColors}
                  />
                </Circle>
                {initials && skiaFont && initialsOffset ? (
                  <SkiaText
                    x={initialsOffset.x}
                    y={initialsOffset.y}
                    text={initials}
                    font={skiaFont}
                    color="#FFFFFF"
                  />
                ) : (
                  <Group>
                    <Circle cx={0} cy={-11} r={13} color="#FFFFFF" />
                    <Circle cx={0} cy={35} r={26} color="#FFFFFF" />
                  </Group>
                )}
              </Group>
            )}

            {/* Black suction bridge smoothly blending from Dynamic Island or top edge into the colorful avatar */}
            <Rect
              x={0}
              y={0}
              width={screenWidth}
              height={canvasHeight}
              opacity={islandMaskOpacity}
            >
              <LinearGradient
                start={neckGradStart}
                end={neckGradEnd}
                colors={[
                  'rgba(0, 0, 0, 1)',
                  'rgba(0, 0, 0, 0.72)',
                  'rgba(0, 0, 0, 0)',
                ]}
                positions={[0, 0.42, 1]}
              />
            </Rect>

            {/* Progressive melt into pure black before fully vanishing inside Dynamic Island */}
            <Rect
              x={0}
              y={0}
              width={screenWidth}
              height={canvasHeight}
              color="#000000"
              opacity={darkenOpacity}
            />
          </Mask>
        </Group>
      </Canvas>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
});
