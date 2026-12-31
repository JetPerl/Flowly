import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ComponentRef,
} from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Mask, Path, Rect } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Host, Image as SwiftUIImage } from '@expo/ui/swift-ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  APP_FONT_FAMILY,
  MOTION_DURATION,
  MOTION_SPRING,
  useThemeColors,
} from '@/shared/theme';
import {
  computeTooltipLayout,
  type SpotlightRect,
  type TourIoniconName,
  type TourSfSymbol,
} from '../domain/firstOperationTour';

export type TourAnchorRef = React.RefObject<ComponentRef<typeof View> | null>;

export interface SpotlightTourOverlayProps {
  visible: boolean;
  containerRef: TourAnchorRef;
  targetRef: TourAnchorRef;
  stepKey: string;
  stepNumber: number;
  totalSteps: number;
  title: string;
  body: string;
  primaryLabel: string;
  sfSymbol?: TourSfSymbol;
  ionicon?: TourIoniconName;
  borderRadius?: number;
  padding?: number;
  preferredPlacement?: 'above' | 'below';
  topInset?: number;
  bottomInset?: number;
  onPrimaryPress: () => void;
  onTargetPress?: () => void;
  onDismiss: () => void;
}

type NativeSymbolName = TourSfSymbol | 'xmark' | 'chevron.right' | 'checkmark';
type FallbackIoniconName =
  | TourIoniconName
  | 'close'
  | 'chevron-forward'
  | 'checkmark';

const MAX_MEASURE_ATTEMPTS = 8;
const MEASURE_RETRY_MS = 60;
const CARD_RADIUS = 26;
const CARET_WIDTH = 24;
const CARET_HEIGHT = 10;
const CARET_FILL_PATH = 'M 0,10 C 6,10 9,2 12,1 C 15,2 18,10 24,10 Z';
const CARET_STROKE_PATH = 'M 0,10 C 6,10 9,2 12,1 C 15,2 18,10 24,10';

const CARD_SPRING_CONFIG = MOTION_SPRING.gentle;

function useLiquidGlassEnabled(): boolean {
  return useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);
}

function NativeTourIcon({
  sfSymbol,
  ionicon,
  size,
  color,
  isDark,
}: {
  sfSymbol?: NativeSymbolName;
  ionicon?: FallbackIoniconName;
  size: number;
  color: string;
  isDark: boolean;
}) {
  if (Platform.OS === 'ios' && sfSymbol) {
    return (
      <View pointerEvents="none" style={styles.nativeIconWrap}>
        <Host
          matchContents
          colorScheme={isDark ? 'dark' : 'light'}
          ignoreSafeArea="all"
        >
          <SwiftUIImage systemName={sfSymbol} size={size} color={color} />
        </Host>
      </View>
    );
  }
  if (ionicon) {
    return <Ionicons name={ionicon} size={size} color={color} />;
  }
  return null;
}

export const SpotlightTourOverlay: React.FC<SpotlightTourOverlayProps> = ({
  visible,
  containerRef,
  targetRef,
  stepKey,
  stepNumber,
  totalSteps,
  title,
  body,
  primaryLabel,
  sfSymbol,
  ionicon,
  borderRadius = 20,
  padding = 6,
  preferredPlacement = 'below',
  topInset = 12,
  bottomInset = 16,
  onPrimaryPress,
  onTargetPress,
  onDismiss,
}) => {
  const colors = useThemeColors();
  const reducedMotion = Boolean(useReducedMotion());
  const liquidGlassEnabled = useLiquidGlassEnabled();
  const rawMaskId = useId();
  const maskId = `tour-mask-${rawMaskId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);

  const cardScale = useSharedValue(0.94);
  const cardTranslateY = useSharedValue(0);
  const cardOpacity = useSharedValue(liquidGlassEnabled ? 1 : 0);

  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.62);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setContainerSize(prev =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      setTargetRect(null);
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let rafId: number | null = null;

    const readRect = (cb: (rect: SpotlightRect | null) => void) => {
      const containerNode = containerRef.current;
      const targetNode = targetRef.current;
      if (!containerNode || !targetNode) {
        cb(null);
        return;
      }

      containerNode.measureInWindow((cx, cy) => {
        if (cancelled) return;
        targetNode.measureInWindow((tx, ty, tw, th) => {
          if (cancelled) return;
          if (tw > 1 && th > 1) {
            cb({
              x: tx - cx,
              y: ty - cy,
              width: tw,
              height: th,
            });
          } else {
            cb(null);
          }
        });
      });
    };

    const measure = () => {
      if (cancelled) return;
      readRect(nextRect => {
        if (cancelled) return;
        if (nextRect) {
          setTargetRect(nextRect);
          settleTimer = setTimeout(() => {
            if (cancelled) return;
            readRect(settledRect => {
              if (cancelled || !settledRect) return;
              setTargetRect(prev => {
                if (
                  prev &&
                  Math.abs(prev.x - settledRect.x) <= 1 &&
                  Math.abs(prev.y - settledRect.y) <= 1 &&
                  Math.abs(prev.width - settledRect.width) <= 1 &&
                  Math.abs(prev.height - settledRect.height) <= 1
                ) {
                  return prev;
                }
                return settledRect;
              });
            });
          }, 140);
        } else if (attempt < MAX_MEASURE_ATTEMPTS) {
          attempt += 1;
          timer = setTimeout(measure, MEASURE_RETRY_MS);
        }
      });
    };

    rafId = requestAnimationFrame(measure);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timer !== null) clearTimeout(timer);
      if (settleTimer !== null) clearTimeout(settleTimer);
    };
  }, [containerRef, stepKey, targetRef, visible]);

  const paddedRect = useMemo<SpotlightRect | null>(() => {
    if (!targetRect) return null;
    const x = Math.max(4, targetRect.x - padding);
    const y = Math.max(4, targetRect.y - padding);
    const width = Math.min(
      containerSize.width > 0
        ? containerSize.width - x - 4
        : targetRect.width + padding * 2,
      targetRect.width + padding * 2,
    );
    const height = targetRect.height + padding * 2;
    return {
      x,
      y,
      width: Math.max(0, width),
      height: Math.max(0, height),
    };
  }, [containerSize.width, padding, targetRect]);

  const tooltipLayout = useMemo(() => {
    if (!paddedRect || containerSize.width <= 0 || containerSize.height <= 0) {
      return null;
    }
    return computeTooltipLayout(paddedRect, containerSize, {
      preferredPlacement,
      topInset,
      bottomInset,
    });
  }, [bottomInset, containerSize, paddedRect, preferredPlacement, topInset]);

  const tooltipPlacement = tooltipLayout?.placement;

  useEffect(() => {
    if (!visible || !tooltipPlacement) return;
    if (reducedMotion) {
      cardScale.value = 1;
      cardTranslateY.value = 0;
      cardOpacity.value = 1;
      return;
    }
    cardScale.value = 0.94;
    cardTranslateY.value = tooltipPlacement === 'above' ? 8 : -8;
    cardScale.value = withSpring(1, CARD_SPRING_CONFIG);
    cardTranslateY.value = withSpring(0, CARD_SPRING_CONFIG);
    if (liquidGlassEnabled) {
      cardOpacity.value = 1;
    } else {
      cardOpacity.value = 0;
      cardOpacity.value = withTiming(1, { duration: MOTION_DURATION.fast });
    }
  }, [
    cardOpacity,
    cardScale,
    cardTranslateY,
    liquidGlassEnabled,
    reducedMotion,
    stepKey,
    tooltipPlacement,
    visible,
  ]);

  const hasInteractiveTarget = Boolean(visible && paddedRect && onTargetPress);

  useEffect(() => {
    if (!hasInteractiveTarget || reducedMotion) {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
      pulseScale.value = 1;
      pulseOpacity.value = hasInteractiveTarget ? 0.5 : 0.62;
      return;
    }

    pulseScale.value = 1;
    pulseOpacity.value = 0.62;
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.035, { duration: 1050 }),
        withTiming(1, { duration: 1050 }),
      ),
      -1,
      false,
    );
    pulseOpacity.value = withRepeat(
      withSequence(
        withTiming(0.14, { duration: 1050 }),
        withTiming(0.62, { duration: 1050 }),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
    };
  }, [hasInteractiveTarget, pulseOpacity, pulseScale, reducedMotion, stepKey]);

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: cardTranslateY.value },
      { scale: cardScale.value },
    ],
    ...(liquidGlassEnabled ? {} : { opacity: cardOpacity.value }),
  }));

  const pulseAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
    transform: [{ scale: pulseScale.value }],
  }));

  const isFinalStep = stepNumber >= totalSteps;

  const handlePrimaryPress = useCallback(() => {
    if (isFinalStep) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } else {
      Haptics.selectionAsync().catch(() => {});
    }
    onPrimaryPress();
  }, [isFinalStep, onPrimaryPress]);

  const handleTargetPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onTargetPress?.();
  }, [onTargetPress]);

  const handleDismiss = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onDismiss();
  }, [onDismiss]);

  if (!visible) return null;

  const isDark = colors.isDark;
  const dimFill = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(15, 23, 42, 0.42)';
  const specularRimColor = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.85)';
  const fallbackBorderColor = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.72)';
  const textPrimary = isDark ? '#F8FAFC' : '#111827';
  const textSecondary = isDark
    ? 'rgba(248, 250, 252, 0.70)'
    : 'rgba(17, 24, 39, 0.64)';
  const textMuted = isDark
    ? 'rgba(248, 250, 252, 0.52)'
    : 'rgba(17, 24, 39, 0.48)';
  const primaryBg = isDark ? '#FFFFFF' : '#111827';
  const primaryFg = isDark ? '#111827' : '#FFFFFF';
  const badgeBg = isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(17, 24, 39, 0.06)';
  const badgeBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(17, 24, 39, 0.08)';
  const closeFallbackBg = isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(17, 24, 39, 0.07)';
  const closeGlassTint = isDark
    ? 'rgba(255, 255, 255, 0.10)'
    : 'rgba(17, 24, 39, 0.06)';
  const dotCompletedBg = isDark
    ? 'rgba(248, 250, 252, 0.55)'
    : 'rgba(17, 24, 39, 0.45)';
  const dotUpcomingBg = isDark
    ? 'rgba(248, 250, 252, 0.20)'
    : 'rgba(17, 24, 39, 0.16)';

  const glassCardTint = isDark
    ? 'rgba(26, 26, 30, 0.56)'
    : 'rgba(255, 255, 255, 0.68)';
  const caretFillColor = liquidGlassEnabled
    ? isDark
      ? 'rgba(34, 34, 38, 0.72)'
      : 'rgba(255, 255, 255, 0.80)'
    : Platform.OS === 'ios'
      ? isDark
        ? 'rgba(34, 34, 38, 0.76)'
        : 'rgba(255, 255, 255, 0.82)'
      : isDark
        ? 'rgba(24, 24, 28, 0.86)'
        : 'rgba(255, 255, 255, 0.90)';
  const caretStrokeColor = liquidGlassEnabled
    ? specularRimColor
    : fallbackBorderColor;

  const progressDots = Array.from({ length: totalSteps }, (_, idx) => idx + 1);

  const cardInnerContent = (
    <View style={styles.cardBody}>
      <View style={styles.topRow}>
        <View style={styles.leftHeaderCluster}>
          {sfSymbol || ionicon ? (
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: badgeBg, borderColor: badgeBorder },
              ]}
            >
              <NativeTourIcon
                sfSymbol={sfSymbol}
                ionicon={ionicon}
                size={16}
                color={textPrimary}
                isDark={isDark}
              />
            </View>
          ) : null}

          <View style={styles.progressGroup}>
            <View style={styles.dotsRow}>
              {progressDots.map(num => {
                const isActive = num === stepNumber;
                const isCompleted = num < stepNumber;
                return (
                  <View
                    key={num}
                    style={[
                      isActive ? styles.dotActive : styles.dot,
                      {
                        backgroundColor: isActive
                          ? textPrimary
                          : isCompleted
                            ? dotCompletedBg
                            : dotUpcomingBg,
                      },
                    ]}
                  />
                );
              })}
            </View>
            <Text style={[styles.stepCounter, { color: textMuted }]}>
              {`${stepNumber}/${totalSteps}`}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={handleDismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Закрыть подсказки"
          style={({ pressed }) => [
            styles.closeOuter,
            !liquidGlassEnabled && pressed && styles.pressed,
          ]}
        >
          {liquidGlassEnabled ? (
            <GlassView
              key={isDark ? 'tour-close-glass-dark' : 'tour-close-glass-light'}
              glassEffectStyle="regular"
              colorScheme={isDark ? 'dark' : 'light'}
              tintColor={closeGlassTint}
              isInteractive
              style={styles.closeGlass}
            >
              <NativeTourIcon
                sfSymbol="xmark"
                ionicon="close"
                size={11}
                color={textSecondary}
                isDark={isDark}
              />
            </GlassView>
          ) : (
            <View
              style={[
                styles.closeFallback,
                { backgroundColor: closeFallbackBg, borderColor: badgeBorder },
              ]}
            >
              <NativeTourIcon
                sfSymbol="xmark"
                ionicon="close"
                size={13}
                color={textSecondary}
                isDark={isDark}
              />
            </View>
          )}
        </Pressable>
      </View>

      <Text style={[styles.title, { color: textPrimary }]}>{title}</Text>
      <Text style={[styles.body, { color: textSecondary }]}>{body}</Text>

      <View style={styles.footerRow}>
        {!isFinalStep ? (
          <Pressable
            onPress={handleDismiss}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Пропустить инструктаж"
            style={({ pressed }) => [
              styles.skipBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.skipText, { color: textSecondary }]}>
              Пропустить
            </Text>
          </Pressable>
        ) : (
          <View />
        )}

        <Pressable
          onPress={handlePrimaryPress}
          accessibilityRole="button"
          accessibilityLabel={primaryLabel}
          style={({ pressed }) => [
            styles.primaryOuter,
            !liquidGlassEnabled && pressed && styles.pressed,
          ]}
        >
          {liquidGlassEnabled ? (
            <GlassView
              key={isDark ? 'tour-cta-glass-dark' : 'tour-cta-glass-light'}
              glassEffectStyle="regular"
              tintColor={primaryBg}
              colorScheme={isDark ? 'light' : 'dark'}
              isInteractive
              style={styles.primaryGlass}
            >
              <View style={[styles.primaryFill, { backgroundColor: primaryBg }]}>
                <Text style={[styles.primaryBtnText, { color: primaryFg }]}>
                  {primaryLabel}
                </Text>
                <NativeTourIcon
                  sfSymbol={isFinalStep ? 'checkmark' : 'chevron.right'}
                  ionicon={isFinalStep ? 'checkmark' : 'chevron-forward'}
                  size={12}
                  color={primaryFg}
                  isDark={isDark}
                />
              </View>
            </GlassView>
          ) : (
            <View
              style={[
                styles.primaryGlass,
                styles.primaryFill,
                { backgroundColor: primaryBg },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: primaryFg }]}>
                {primaryLabel}
              </Text>
              <NativeTourIcon
                sfSymbol={isFinalStep ? 'checkmark' : 'chevron.right'}
                ionicon={isFinalStep ? 'checkmark' : 'chevron-forward'}
                size={13}
                color={primaryFg}
                isDark={isDark}
              />
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <View
      onLayout={handleLayout}
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, styles.root]}
    >
      {containerSize.width > 0 && containerSize.height > 0 ? (
        <Svg
          width={containerSize.width}
          height={containerSize.height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <Mask id={maskId}>
              <Rect
                x={0}
                y={0}
                width={containerSize.width}
                height={containerSize.height}
                fill="#FFFFFF"
              />
              {paddedRect ? (
                <Rect
                  x={paddedRect.x}
                  y={paddedRect.y}
                  width={paddedRect.width}
                  height={paddedRect.height}
                  rx={borderRadius}
                  ry={borderRadius}
                  fill="#000000"
                />
              ) : null}
            </Mask>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={containerSize.width}
            height={containerSize.height}
            fill={dimFill}
            mask={`url(#${maskId})`}
          />
          {paddedRect ? (
            <>
              <Rect
                x={paddedRect.x}
                y={paddedRect.y}
                width={paddedRect.width}
                height={paddedRect.height}
                rx={borderRadius}
                ry={borderRadius}
                fill="none"
                stroke="rgba(255, 255, 255, 0.20)"
                strokeWidth={4}
              />
              <Rect
                x={paddedRect.x}
                y={paddedRect.y}
                width={paddedRect.width}
                height={paddedRect.height}
                rx={borderRadius}
                ry={borderRadius}
                fill="none"
                stroke="rgba(255, 255, 255, 0.58)"
                strokeWidth={1.25}
              />
            </>
          ) : null}
        </Svg>
      ) : null}

      {/* Subtle breathing pulse halo around interactive targets */}
      {hasInteractiveTarget && paddedRect ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pulseRing,
            {
              left: paddedRect.x - 3,
              top: paddedRect.y - 3,
              width: paddedRect.width + 6,
              height: paddedRect.height + 6,
              borderRadius: borderRadius + 3,
            },
            pulseAnimatedStyle,
          ]}
        />
      ) : null}

      {/* Block accidental taps behind overlay */}
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="none"
        onPress={() => {}}
      />

      {/* Allow direct tap inside the spotlight cutout when interactive */}
      {paddedRect && onTargetPress ? (
        <Pressable
          onPress={handleTargetPress}
          accessibilityRole="button"
          accessibilityLabel={title}
          style={[
            styles.cutoutTapZone,
            {
              left: paddedRect.x,
              top: paddedRect.y,
              width: paddedRect.width,
              height: paddedRect.height,
              borderRadius,
            },
          ]}
        />
      ) : null}

      {tooltipLayout ? (
        <Animated.View
          key={stepKey}
          style={[
            styles.tooltipOuter,
            {
              width: tooltipLayout.width,
              left: tooltipLayout.left,
              ...(tooltipLayout.placement === 'above'
                ? { bottom: tooltipLayout.bottom }
                : { top: tooltipLayout.top }),
            },
            cardAnimatedStyle,
          ]}
        >
          {/* Seamless curved SVG caret flush against the card edge */}
          <View
            pointerEvents="none"
            style={[
              styles.caretWrap,
              { left: tooltipLayout.arrowLeft - CARET_WIDTH / 2 },
              tooltipLayout.placement === 'above'
                ? styles.caretBottom
                : styles.caretTop,
            ]}
          >
            <Svg width={CARET_WIDTH} height={CARET_HEIGHT}>
              <Path d={CARET_FILL_PATH} fill={caretFillColor} />
              <Path
                d={CARET_STROKE_PATH}
                fill="none"
                stroke={caretStrokeColor}
                strokeWidth={StyleSheet.hairlineWidth}
              />
            </Svg>
          </View>

          {liquidGlassEnabled ? (
            <GlassView
              key={isDark ? 'tour-card-glass-dark' : 'tour-card-glass-light'}
              glassEffectStyle="regular"
              colorScheme={isDark ? 'dark' : 'light'}
              tintColor={glassCardTint}
              isInteractive={false}
              style={styles.cardGlass}
            >
              {cardInnerContent}
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  styles.specularRim,
                  { borderColor: specularRimColor },
                ]}
              />
            </GlassView>
          ) : (
            <View
              style={[
                styles.cardFallback,
                { borderColor: fallbackBorderColor },
              ]}
            >
              {Platform.OS === 'ios' ? (
                <>
                  <BlurView
                    intensity={70}
                    tint={
                      isDark
                        ? 'systemChromeMaterialDark'
                        : 'systemChromeMaterialLight'
                    }
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        backgroundColor: isDark
                          ? 'rgba(24, 24, 28, 0.34)'
                          : 'rgba(255, 255, 255, 0.52)',
                      },
                    ]}
                  />
                </>
              ) : (
                <>
                  <BlurView
                    intensity={40}
                    tint={isDark ? 'dark' : 'light'}
                    experimentalBlurMethod="dimezisBlurView"
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        backgroundColor: isDark
                          ? 'rgba(24, 24, 28, 0.78)'
                          : 'rgba(255, 255, 255, 0.86)',
                      },
                    ]}
                  />
                </>
              )}
              {cardInnerContent}
            </View>
          )}
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    zIndex: 999,
    elevation: 999,
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.72)',
  },
  cutoutTapZone: {
    position: 'absolute',
    backgroundColor: 'transparent',
  },
  tooltipOuter: {
    position: 'absolute',
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  caretWrap: {
    position: 'absolute',
    width: CARET_WIDTH,
    height: CARET_HEIGHT,
    zIndex: 2,
  },
  caretTop: {
    top: -9,
  },
  caretBottom: {
    bottom: -9,
    transform: [{ rotate: '180deg' }],
  },
  cardGlass: {
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
  },
  cardFallback: {
    borderRadius: CARD_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  specularRim: {
    borderRadius: CARD_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardBody: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 12,
  },
  leftHeaderCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nativeIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dotActive: {
    width: 16,
    height: 5,
    borderRadius: 2.5,
  },
  stepCounter: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.1,
    fontVariant: ['tabular-nums'],
  },
  closeOuter: {
    borderRadius: 15,
    flexShrink: 0,
  },
  closeGlass: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeFallback: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.35,
    marginBottom: 4,
  },
  body: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginBottom: 16,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  skipBtn: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  skipText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  primaryOuter: {
    borderRadius: 19,
  },
  primaryGlass: {
    height: 38,
    borderRadius: 19,
  },
  primaryFill: {
    height: '100%',
    borderRadius: 19,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  pressed: {
    opacity: 0.78,
  },
});
