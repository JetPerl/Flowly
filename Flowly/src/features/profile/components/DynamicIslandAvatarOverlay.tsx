import React, { useMemo } from 'react';
import {
  Image,
  StyleSheet,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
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
  rect,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import {
  computeDynamicIslandAvatarFrame,
  type DynamicIslandMetrics,
} from '../domain/dynamicIslandAvatarMath';

export interface DynamicIslandAvatarOverlayProps {
  scrollY: SharedValue<number>;
  avatarSource: { uri: string } | number;
  metrics: DynamicIslandMetrics;
  fallbackBgColor: string;
}

function resolveSkiaDataSource(source: { uri: string } | number): string | number | null {
  if (typeof source === 'number') {
    return source;
  }
  if (source && typeof source === 'object' && typeof source.uri === 'string' && source.uri.length > 0) {
    return source.uri;
  }
  return null;
}

export const DynamicIslandAvatarOverlay: React.FC<DynamicIslandAvatarOverlayProps> = ({
  scrollY,
  avatarSource,
  metrics,
  fallbackBgColor,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const skiaSource = useMemo(() => resolveSkiaDataSource(avatarSource), [avatarSource]);
  const skiaImage = useImage(skiaSource);

  const cx = screenWidth / 2;
  const maskIslandX = cx - metrics.maskIslandWidth / 2;
  const canvasHeight = Math.ceil(metrics.avatarRestCenterY + metrics.avatarRestRadius + 140);
  // Clip at the vertical centerline of the physical Dynamic Island (18.5pt below its top lip)
  // so the rising avatar can never peek out above the top edge on any iPhone model, while the
  // entire lower half + suction neck below the Dynamic Island remain completely unclipped.
  const clipBounds = useMemo(
    () =>
      metrics.hasDynamicIsland
        ? rect(0, metrics.islandCenterY, screenWidth, canvasHeight - metrics.islandCenterY)
        : undefined,
    [canvasHeight, metrics.hasDynamicIsland, metrics.islandCenterY, screenWidth],
  );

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

  // Smooth black suction gradient from the Dynamic Island lip onto the upper edge of the avatar
  const neckGradStart = useMemo(
    () => vec(cx, metrics.islandTop + metrics.islandHeight - 4),
    [cx, metrics.islandHeight, metrics.islandTop],
  );
  const neckGradEnd = useDerivedValue(() =>
    vec(cx, frame.value.avatarCenterY - frame.value.avatarRadius * 0.05),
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

  // Fallback circular RN Image for the single cold frame while Skia decodes the asset
  if (!skiaImage) {
    return (
      <View
        pointerEvents="none"
        style={[styles.overlay, { height: canvasHeight }]}
      >
        <View
          style={[
            styles.fallbackCircle,
            {
              top: metrics.avatarRestTop,
              width: metrics.avatarRestSize,
              height: metrics.avatarRestSize,
              borderRadius: metrics.avatarRestRadius,
              backgroundColor: fallbackBgColor,
            },
          ]}
        >
          <Image
            source={avatarSource as ImageSourcePropType}
            style={styles.fallbackImage}
          />
        </View>
      </View>
    );
  }

  return (
    <View
      pointerEvents="none"
      style={[styles.overlay, { height: canvasHeight }]}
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
                {/* Inset pill strictly inside the physical Dynamic Island cutout */}
                {metrics.hasDynamicIsland ? (
                  <RoundedRect
                    x={maskIslandX}
                    y={metrics.maskIslandTop}
                    width={metrics.maskIslandWidth}
                    height={metrics.maskIslandHeight}
                    r={metrics.maskIslandRadius}
                    color="#FFFFFF"
                    opacity={islandMaskOpacity}
                  />
                ) : null}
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

            {/* Unzoomed 1:1 circular avatar photo gently blurring as it is pulled upward */}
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

            {/* Black Dynamic Island suction bridge smoothly blending into the top edge of the colorful avatar */}
            {metrics.hasDynamicIsland ? (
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
            ) : null}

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
    </View>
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
  fallbackCircle: {
    position: 'absolute',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  fallbackImage: {
    width: '100%',
    height: '100%',
  },
});
