import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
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
import * as Haptics from 'expo-haptics';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { ReportGroupBy } from '../domain/reportTypes';

export const GROUP_BAR_HEIGHT = 48;
const PILL_HEIGHT = 36;
const PILL_RADIUS = PILL_HEIGHT / 2;
const INDICATOR_TOP = (GROUP_BAR_HEIGHT - PILL_HEIGHT) / 2;
const INITIAL_INDICATOR_WIDTH = 96;

const PRESS_SPRING_IN = { damping: 20, stiffness: 360, mass: 0.6 };
const PRESS_SPRING_OUT = { damping: 18, stiffness: 320, mass: 0.6 };
const GLIDE_X_SPRING = { damping: 22, stiffness: 250, mass: 0.78 };
const GLIDE_WIDTH_SPRING = { damping: 24, stiffness: 270, mass: 0.78 };
const TRAVEL_PULSE_DOWN_SPRING = { damping: 16, stiffness: 210, mass: 0.72 };
const SCROLL_SPRING = { damping: 24, stiffness: 260, mass: 0.8 };

type GroupByTabItem = {
  key: ReportGroupBy;
  label: string;
};

const GROUP_BY_TABS: readonly GroupByTabItem[] = [
  { key: 'category', label: 'Категория' },
  { key: 'recipient', label: 'Получатель' },
  { key: 'operation', label: 'Операция' },
  { key: 'account', label: 'Счёт' },
  { key: 'tag', label: 'Метки' },
];

export interface ReportGroupByTabsProps {
  value: ReportGroupBy;
  onChange: (value: ReportGroupBy) => void;
}

interface GroupByPillProps {
  item: GroupByTabItem;
  isActive: boolean;
  textMain: string;
  textSecondary: string;
  activePressProgress: SharedValue<number>;
  onPress: (item: GroupByTabItem) => void;
  onMeasure: (key: ReportGroupBy, x: number, width: number) => void;
}

const GroupByPill = React.memo(function GroupByPillInner({
  item,
  isActive,
  textMain,
  textSecondary,
  activePressProgress,
  onPress,
  onMeasure,
}: GroupByPillProps) {
  const inactivePressProgress = useSharedValue(0);

  const contentAnimatedStyle = useAnimatedStyle(() => {
    const scale = isActive
      ? interpolate(activePressProgress.value, [0, 1], [1, 1.03])
      : interpolate(inactivePressProgress.value, [0, 1], [1, 0.96]);
    return {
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

  const fgColor = isActive ? textMain : textSecondary;

  return (
    <View
      style={styles.pillWrapper}
      onLayout={e => {
        onMeasure(item.key, e.nativeEvent.layout.x, e.nativeEvent.layout.width);
      }}
    >
      <Pressable
        onPress={() => onPress(item)}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={item.label}
        style={styles.pillTouch}
      >
        <View style={styles.pillCapsule}>
          <Animated.Text
            style={[
              styles.pillText,
              { color: fgColor },
              isActive && styles.pillTextActive,
              contentAnimatedStyle,
            ]}
            numberOfLines={1}
          >
            {item.label}
          </Animated.Text>
        </View>
      </Pressable>
    </View>
  );
});

export const ReportGroupByTabs: React.FC<ReportGroupByTabsProps> = ({
  value,
  onChange,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

  const layoutsRef = useRef<
    Partial<Record<ReportGroupBy, { x: number; width: number }>>
  >({});
  const barWidthRef = useRef(0);
  const contentWidthRef = useRef(0);
  const hasCenteredOnceRef = useRef(false);
  const hasPositionedIndicatorRef = useRef(false);
  const prevIndicatorKeyRef = useRef<ReportGroupBy | null>(null);
  const activeKeyRef = useRef<ReportGroupBy>(value);
  activeKeyRef.current = value;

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
    (
      key: ReportGroupBy,
      layout: { x: number; width: number },
      allowAnimate: boolean,
    ) => {
      const isInitialPlacement = !hasPositionedIndicatorRef.current;
      const isSwitch =
        prevIndicatorKeyRef.current !== null &&
        prevIndicatorKeyRef.current !== key;

      hasPositionedIndicatorRef.current = true;
      prevIndicatorKeyRef.current = key;
      setHasIndicatorLayout(prev => (prev ? prev : true));

      if (isInitialPlacement || !allowAnimate) {
        indicatorX.value = layout.x;
        indicatorWidth.value = layout.width;
        travelPulse.value = 0;
        return;
      }

      indicatorX.value = withSpring(layout.x, GLIDE_X_SPRING);
      indicatorWidth.value = withSpring(layout.width, GLIDE_WIDTH_SPRING);

      if (isSwitch) {
        travelPulse.value = withSequence(
          withTiming(1, { duration: 110, easing: Easing.out(Easing.cubic) }),
          withSpring(0, TRAVEL_PULSE_DOWN_SPRING),
        );
      }
    },
    [indicatorWidth, indicatorX, travelPulse],
  );

  const centerTab = useCallback(
    (key: ReportGroupBy, animated: boolean): boolean => {
      const layout = layoutsRef.current[key];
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
    (key: ReportGroupBy, x: number, width: number) => {
      const prev = layoutsRef.current[key];
      const changed =
        !prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5;
      layoutsRef.current[key] = { x, width };

      if (key === activeKeyRef.current) {
        if (!hasPositionedIndicatorRef.current || changed) {
          moveIndicatorToLayout(
            key,
            { x, width },
            hasPositionedIndicatorRef.current,
          );
        }
        if (!hasCenteredOnceRef.current) {
          if (centerTab(key, false)) {
            hasCenteredOnceRef.current = true;
          }
        }
      }
    },
    [centerTab, moveIndicatorToLayout],
  );

  useEffect(() => {
    const layout = layoutsRef.current[value];
    if (layout) {
      moveIndicatorToLayout(value, layout, true);
    }

    const shouldAnimateScroll = hasCenteredOnceRef.current;
    const frameId = requestAnimationFrame(() => {
      if (centerTab(value, shouldAnimateScroll)) {
        hasCenteredOnceRef.current = true;
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [centerTab, moveIndicatorToLayout, value]);

  const handlePressItem = useCallback(
    (item: GroupByTabItem) => {
      Haptics.selectionAsync().catch(() => {});
      if (item.key === value) return;
      onChange(item.key);
    },
    [onChange, value],
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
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
    [barWidthSV, contentWidthSV, panStartX, scrollX],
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

  return (
    <View
      style={styles.container}
      onLayout={e => {
        const nextBarWidth = e.nativeEvent.layout.width;
        barWidthRef.current = nextBarWidth;
        barWidthSV.value = nextBarWidth;
        if (centerTab(value, false)) {
          hasCenteredOnceRef.current = true;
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
              if (!hasCenteredOnceRef.current) {
                if (centerTab(activeKeyRef.current, false)) {
                  hasCenteredOnceRef.current = true;
                }
              } else {
                const maxScroll = Math.max(
                  0,
                  nextContentWidth - barWidthRef.current,
                );
                if (scrollX.value > maxScroll) {
                  cancelAnimation(scrollX);
                  scrollX.value = maxScroll;
                }
              }
            }}
          >
            <Animated.View
              pointerEvents="none"
              style={[styles.floatingIndicator, indicatorAnimatedStyle]}
            >
              {liquidGlassEnabled ? (
                <GlassView
                  key={colors.isDark ? 'groupby-glass-dark' : 'groupby-glass-light'}
                  glassEffectStyle={hasIndicatorLayout ? 'regular' : 'none'}
                  colorScheme={colors.isDark ? 'dark' : 'light'}
                  tintColor={activeGlassTint}
                  isInteractive={false}
                  style={styles.floatingGlassFill}
                >
                  {hasIndicatorLayout ? (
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

            {GROUP_BY_TABS.map(item => (
              <GroupByPill
                key={item.key}
                item={item}
                isActive={item.key === value}
                textMain={pagePalette.textPrimary}
                textSecondary={pagePalette.textSecondary}
                activePressProgress={activePressProgress}
                onPress={handlePressItem}
                onMeasure={handleMeasurePill}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: GROUP_BAR_HEIGHT,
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
    minWidth: '100%',
    minHeight: GROUP_BAR_HEIGHT,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    alignItems: 'center',
    gap: 10,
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
    paddingHorizontal: 14,
    borderRadius: PILL_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  pillTextActive: {
    fontWeight: '600',
  },
});
