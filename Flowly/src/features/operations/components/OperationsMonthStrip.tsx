import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { MonthTabItem } from '../domain/operationsTimelineHelpers';

export const MONTH_BAR_HEIGHT = 48;
const PILL_HEIGHT = 36;
const PILL_RADIUS = PILL_HEIGHT / 2;
const INDICATOR_TOP = (MONTH_BAR_HEIGHT - PILL_HEIGHT) / 2;
const INITIAL_INDICATOR_WIDTH = 84;
const SF_PRO_FONT = APP_FONT_FAMILY;

const PRESS_SPRING_IN = { damping: 20, stiffness: 360, mass: 0.6 };
const PRESS_SPRING_OUT = { damping: 18, stiffness: 320, mass: 0.6 };
const GLIDE_X_SPRING = { damping: 22, stiffness: 250, mass: 0.78 };
const GLIDE_WIDTH_SPRING = { damping: 24, stiffness: 270, mass: 0.78 };
const TRAVEL_PULSE_DOWN_SPRING = { damping: 16, stiffness: 210, mass: 0.72 };
const SCROLL_SPRING = { damping: 24, stiffness: 260, mass: 0.8 };

export interface OperationsMonthStripProps {
  tabs: readonly MonthTabItem[];
  activeMonthKey: string | null;
  isVisible: boolean;
  revealProgress: SharedValue<number>;
  onSelectTab: (tab: MonthTabItem) => void;
}

interface MonthPillProps {
  tab: MonthTabItem;
  isActive: boolean;
  textMain: string;
  textSecondary: string;
  revealProgress: SharedValue<number>;
  activePressProgress: SharedValue<number>;
  onPress: (tab: MonthTabItem) => void;
  onMeasure: (monthKey: string, x: number, width: number) => void;
}

const MonthPill = React.memo(function MonthPillInner({
  tab,
  isActive,
  textMain,
  textSecondary,
  revealProgress,
  activePressProgress,
  onPress,
  onMeasure,
}: MonthPillProps) {
  const inactivePressProgress = useSharedValue(0);

  const labelAnimatedStyle = useAnimatedStyle(() => {
    const scale = isActive
      ? interpolate(activePressProgress.value, [0, 1], [1, 1.03])
      : interpolate(inactivePressProgress.value, [0, 1], [1, 0.96]);
    return {
      opacity: revealProgress.value,
      transform: [{ scale }],
    };
  }, [isActive]);

  const handlePressIn = useCallback(() => {
    if (isActive) {
      activePressProgress.value = withSpring(1, PRESS_SPRING_IN);
    } else {
      inactivePressProgress.value = withSpring(1, PRESS_SPRING_IN);
    }
  }, [activePressProgress, inactivePressProgress, isActive]);

  const handlePressOut = useCallback(() => {
    activePressProgress.value = withSpring(0, PRESS_SPRING_OUT);
    inactivePressProgress.value = withSpring(0, PRESS_SPRING_OUT);
  }, [activePressProgress, inactivePressProgress]);

  return (
    <View
      style={styles.pillWrapper}
      onLayout={e => {
        onMeasure(tab.monthKey, e.nativeEvent.layout.x, e.nativeEvent.layout.width);
      }}
    >
      <Pressable
        onPress={() => onPress(tab)}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={tab.label}
        style={styles.pillTouch}
      >
        <View style={styles.pillCapsule}>
          <Animated.Text
            style={[
              styles.pillText,
              { color: isActive ? textMain : textSecondary },
              isActive && styles.pillTextActive,
              labelAnimatedStyle,
            ]}
            numberOfLines={1}
          >
            {tab.label}
          </Animated.Text>
        </View>
      </Pressable>
    </View>
  );
});

export function OperationsMonthStrip({
  tabs,
  activeMonthKey,
  isVisible,
  revealProgress,
  onSelectTab,
}: OperationsMonthStripProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const liquidGlassEnabled = useMemo(
    () => Platform.OS === 'ios' && isLiquidGlassAvailable(),
    [],
  );

  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const barWidthRef = useRef(0);
  const contentWidthRef = useRef(0);
  const hasCenteredOnceRef = useRef(false);
  const hasPositionedIndicatorRef = useRef(false);
  const prevIndicatorMonthKeyRef = useRef<string | null>(null);
  const activeMonthKeyRef = useRef(activeMonthKey);
  activeMonthKeyRef.current = activeMonthKey;
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;

  const [hasIndicatorLayout, setHasIndicatorLayout] = useState(false);

  const scrollX = useSharedValue(0);
  const barWidthSV = useSharedValue(0);
  const contentWidthSV = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const indicatorX = useSharedValue(0);
  const indicatorWidth = useSharedValue(INITIAL_INDICATOR_WIDTH);
  const travelPulse = useSharedValue(0);
  const activePressProgress = useSharedValue(0);

  const moveIndicatorToLayout = useCallback(
    (monthKey: string, layout: { x: number; width: number }, allowAnimate: boolean) => {
      const isInitialPlacement = !hasPositionedIndicatorRef.current;
      const isMonthSwitch =
        prevIndicatorMonthKeyRef.current !== null &&
        prevIndicatorMonthKeyRef.current !== monthKey;

      hasPositionedIndicatorRef.current = true;
      prevIndicatorMonthKeyRef.current = monthKey;
      setHasIndicatorLayout(prev => (prev ? prev : true));

      if (isInitialPlacement || !allowAnimate) {
        indicatorX.value = layout.x;
        indicatorWidth.value = layout.width;
        travelPulse.value = 0;
        return;
      }

      indicatorX.value = withSpring(layout.x, GLIDE_X_SPRING);
      indicatorWidth.value = withSpring(layout.width, GLIDE_WIDTH_SPRING);

      if (isMonthSwitch) {
        // Liquid Glass droplet lift + specular refraction surge while gliding to the next month
        travelPulse.value = withSequence(
          withTiming(1, { duration: 110, easing: Easing.out(Easing.cubic) }),
          withSpring(0, TRAVEL_PULSE_DOWN_SPRING),
        );
      }
    },
    [indicatorWidth, indicatorX, travelPulse],
  );

  const centerMonthTab = useCallback(
    (monthKey: string, animated: boolean): boolean => {
      const layout = layoutsRef.current[monthKey];
      const barWidth = barWidthRef.current;
      const contentWidth = contentWidthRef.current;
      if (!layout || barWidth <= 0 || contentWidth <= 0) return false;

      const rawX = layout.x + layout.width / 2 - barWidth / 2;
      const maxScrollX = Math.max(0, contentWidth - barWidth);
      const clampedX = Math.max(0, Math.min(rawX, maxScrollX));
      cancelAnimation(scrollX);
      scrollX.value = animated ? withSpring(clampedX, SCROLL_SPRING) : clampedX;
      return true;
    },
    [scrollX],
  );

  const handleMeasurePill = useCallback(
    (monthKey: string, x: number, width: number) => {
      const prev = layoutsRef.current[monthKey];
      const changed =
        !prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5;
      layoutsRef.current[monthKey] = { x, width };

      if (monthKey === activeMonthKeyRef.current) {
        if (!hasPositionedIndicatorRef.current || changed) {
          moveIndicatorToLayout(
            monthKey,
            { x, width },
            hasPositionedIndicatorRef.current && isVisibleRef.current,
          );
        }
        if (!hasCenteredOnceRef.current) {
          if (centerMonthTab(monthKey, false)) {
            hasCenteredOnceRef.current = true;
          }
        }
      }
    },
    [centerMonthTab, moveIndicatorToLayout],
  );

  useEffect(() => {
    if (tabs.length === 0) {
      layoutsRef.current = {};
      contentWidthRef.current = 0;
      contentWidthSV.value = 0;
      cancelAnimation(scrollX);
      scrollX.value = 0;
      hasPositionedIndicatorRef.current = false;
      hasCenteredOnceRef.current = false;
      prevIndicatorMonthKeyRef.current = null;
      setHasIndicatorLayout(false);
    }
  }, [contentWidthSV, scrollX, tabs.length]);

  useEffect(() => {
    if (!activeMonthKey) return;
    const layout = layoutsRef.current[activeMonthKey];
    if (layout) {
      moveIndicatorToLayout(activeMonthKey, layout, isVisible);
    }

    const shouldAnimateScroll = hasCenteredOnceRef.current && isVisible;
    const frameId = requestAnimationFrame(() => {
      if (centerMonthTab(activeMonthKey, shouldAnimateScroll)) {
        hasCenteredOnceRef.current = true;
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [activeMonthKey, centerMonthTab, isVisible, moveIndicatorToLayout, tabs.length]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(isVisible)
        .activeOffsetX([-8, 8])
        .failOffsetY([-10, 10])
        .onStart(() => {
          cancelAnimation(scrollX);
          panStartX.value = scrollX.value;
        })
        .onUpdate(e => {
          const maxScroll = Math.max(0, contentWidthSV.value - barWidthSV.value);
          const raw = panStartX.value - e.translationX;
          if (raw < 0) {
            scrollX.value = raw * 0.3;
          } else if (raw > maxScroll) {
            scrollX.value = maxScroll + (raw - maxScroll) * 0.3;
          } else {
            scrollX.value = raw;
          }
        })
        .onEnd(e => {
          const maxScroll = Math.max(0, contentWidthSV.value - barWidthSV.value);
          if (scrollX.value < 0) {
            scrollX.value = withSpring(0, SCROLL_SPRING);
          } else if (scrollX.value > maxScroll) {
            scrollX.value = withSpring(maxScroll, SCROLL_SPRING);
          } else if (maxScroll > 0 && Math.abs(e.velocityX) > 20) {
            scrollX.value = withDecay({
              velocity: -e.velocityX,
              deceleration: 0.992,
              clamp: [0, maxScroll],
              rubberBandEffect: true,
              rubberBandFactor: 0.55,
            });
          }
        }),
    [barWidthSV, contentWidthSV, isVisible, panStartX, scrollX],
  );

  const trackAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -scrollX.value }],
  }));

  const indicatorAnimatedStyle = useAnimatedStyle(() => {
    const scaleX = 1 + activePressProgress.value * 0.04 + travelPulse.value * 0.06;
    const scaleY = 1 + activePressProgress.value * 0.04 + travelPulse.value * 0.12;
    return {
      width: indicatorWidth.value,
      transform: [
        { translateX: indicatorX.value },
        { scaleX },
        { scaleY },
      ],
    };
  });

  const fallbackOpacityStyle = useAnimatedStyle(() => ({
    opacity: revealProgress.value,
  }));

  const indicatorGlowStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, activePressProgress.value * 0.88 + travelPulse.value * 0.72),
  }));

  const indicatorRimStyle = useAnimatedStyle(() => ({
    opacity: 0.16 + travelPulse.value * 0.52 + activePressProgress.value * 0.25,
  }));

  const activeGlassTint = colors.isDark
    ? 'rgba(22, 22, 24, 0.78)'
    : 'rgba(255, 255, 255, 0.65)';
  const fallbackActiveBg = colors.isDark
    ? 'rgba(22, 22, 24, 0.94)'
    : 'rgba(255, 255, 255, 0.94)';
  const pressGlowBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.42)';
  const rimBorderColor = colors.isDark
    ? 'rgba(255, 255, 255, 0.34)'
    : 'rgba(255, 255, 255, 0.92)';

  const showIndicatorGlass = isVisible && hasIndicatorLayout;

  if (tabs.length === 0) {
    return null;
  }

  return (
    <View
      style={styles.container}
      onLayout={e => {
        const nextBarWidth = e.nativeEvent.layout.width;
        barWidthRef.current = nextBarWidth;
        barWidthSV.value = nextBarWidth;
        if (activeMonthKey) {
          if (centerMonthTab(activeMonthKey, false)) {
            hasCenteredOnceRef.current = true;
          }
        } else {
          const maxScroll = Math.max(0, contentWidthRef.current - nextBarWidth);
          if (scrollX.value > maxScroll) {
            cancelAnimation(scrollX);
            scrollX.value = maxScroll;
          }
        }
      }}
    >
      <GestureDetector gesture={panGesture}>
        <View style={styles.gestureHost}>
          <Animated.View
            style={[styles.content, trackAnimatedStyle]}
            onLayout={e => {
              const nextContentWidth = e.nativeEvent.layout.width;
              contentWidthRef.current = nextContentWidth;
              contentWidthSV.value = nextContentWidth;
              if (activeMonthKeyRef.current && !hasCenteredOnceRef.current) {
                if (centerMonthTab(activeMonthKeyRef.current, false)) {
                  hasCenteredOnceRef.current = true;
                }
              } else {
                const maxScroll = Math.max(0, nextContentWidth - barWidthRef.current);
                if (scrollX.value > maxScroll) {
                  cancelAnimation(scrollX);
                  scrollX.value = maxScroll;
                }
              }
            }}
          >
            {/* Single gliding & morphing Liquid Glass capsule behind the month labels.
                Kept at ancestor opacity = 1 on iOS 26 so UIGlassEffect always stays renderable. */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.floatingIndicator,
                indicatorAnimatedStyle,
                !liquidGlassEnabled && fallbackOpacityStyle,
              ]}
            >
              {liquidGlassEnabled ? (
                <GlassView
                  key={colors.isDark ? 'month-glass-dark' : 'month-glass-light'}
                  glassEffectStyle={showIndicatorGlass ? 'regular' : 'none'}
                  colorScheme={colors.isDark ? 'dark' : 'light'}
                  tintColor={activeGlassTint}
                  isInteractive={false}
                  style={styles.floatingGlassFill}
                >
                  {showIndicatorGlass ? (
                    <>
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.pressGlow,
                          { backgroundColor: pressGlowBg },
                          indicatorGlowStyle,
                        ]}
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.liquidRim,
                          { borderColor: rimBorderColor },
                          indicatorRimStyle,
                        ]}
                      />
                    </>
                  ) : null}
                </GlassView>
              ) : hasIndicatorLayout ? (
                <View
                  style={[
                    styles.floatingFallbackFill,
                    {
                      backgroundColor: fallbackActiveBg,
                      borderColor: pagePalette.blockBorder,
                    },
                  ]}
                >
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.pressGlow,
                      { backgroundColor: pressGlowBg },
                      indicatorGlowStyle,
                    ]}
                  />
                </View>
              ) : null}
            </Animated.View>

            {tabs.map(tab => (
              <MonthPill
                key={tab.monthKey}
                tab={tab}
                isActive={tab.monthKey === activeMonthKey}
                textMain={pagePalette.textPrimary}
                textSecondary={pagePalette.textSecondary}
                revealProgress={revealProgress}
                activePressProgress={activePressProgress}
                onPress={onSelectTab}
                onMeasure={handleMeasurePill}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: MONTH_BAR_HEIGHT,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  gestureHost: {
    flex: 1,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  content: {
    flexDirection: 'row',
    flexShrink: 0,
    minHeight: MONTH_BAR_HEIGHT,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  floatingIndicator: {
    position: 'absolute',
    left: 0,
    top: INDICATOR_TOP,
    height: PILL_HEIGHT,
    borderRadius: PILL_RADIUS,
    zIndex: 0,
  },
  floatingGlassFill: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: PILL_RADIUS,
  },
  floatingFallbackFill: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: PILL_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  pressGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: PILL_RADIUS,
  },
  liquidRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
  },
  pillWrapper: {
    zIndex: 1,
    flexShrink: 0,
  },
  pillTouch: {
    height: PILL_HEIGHT,
    justifyContent: 'center',
  },
  pillCapsule: {
    height: PILL_HEIGHT,
    paddingHorizontal: 15,
    borderRadius: PILL_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  pillTextActive: {
    fontWeight: '600',
  },
});
