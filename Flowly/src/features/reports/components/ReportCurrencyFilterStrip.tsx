import React, { memo, useCallback, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GlassView } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { useLiquidGlassEnabled } from './ReportGlassControls';

export interface CurrencyFilterChipItem {
  code: string;
  label: string;
  color: string;
}

export interface ReportCurrencyFilterStripProps {
  items: readonly CurrencyFilterChipItem[];
  selectedCodes: readonly string[] | null;
  onToggleCode: (code: string) => void;
}

const PRESS_SPRING_IN = { damping: 20, stiffness: 360, mass: 0.6 };
const PRESS_SPRING_OUT = { damping: 18, stiffness: 320, mass: 0.6 };
const OPACITY_DURATION_MS = 180;

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(148, 163, 184, ${alpha})`;
}

interface CurrencyFilterChipProps {
  item: CurrencyFilterChipItem;
  isFiltered: boolean;
  isActive: boolean;
  isDark: boolean;
  canToggle: boolean;
  liquidGlassEnabled: boolean;
  textPrimary: string;
  textSecondary: string;
  reducedMotion: boolean;
  onPress: (code: string) => void;
}

const CurrencyFilterChip = memo(function CurrencyFilterChipInner({
  item,
  isFiltered,
  isActive,
  isDark,
  canToggle,
  liquidGlassEnabled,
  textPrimary,
  textSecondary,
  reducedMotion,
  onPress,
}: CurrencyFilterChipProps) {
  const isMuted = isFiltered && !isActive;
  const isHighlighted = isFiltered && isActive;
  const targetOpacity = isMuted ? (liquidGlassEnabled ? 0.38 : 0.42) : 1;

  const scaleSV = useSharedValue(1);
  const opacitySV = useSharedValue(targetOpacity);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(opacitySV);
      opacitySV.value = targetOpacity;
      return;
    }
    opacitySV.value = withTiming(targetOpacity, {
      duration: OPACITY_DURATION_MS,
    });
  }, [opacitySV, reducedMotion, targetOpacity]);

  useEffect(() => {
    return () => {
      cancelAnimation(scaleSV);
      cancelAnimation(opacitySV);
    };
  }, [opacitySV, scaleSV]);

  const handlePressIn = useCallback(() => {
    if (liquidGlassEnabled || !canToggle || reducedMotion) return;
    scaleSV.value = withSpring(0.94, PRESS_SPRING_IN);
  }, [canToggle, liquidGlassEnabled, reducedMotion, scaleSV]);

  const handlePressOut = useCallback(() => {
    if (liquidGlassEnabled) return;
    if (reducedMotion) {
      scaleSV.value = 1;
      return;
    }
    scaleSV.value = withSpring(1, PRESS_SPRING_OUT);
  }, [liquidGlassEnabled, reducedMotion, scaleSV]);

  const handlePress = useCallback(() => {
    if (!canToggle) return;
    Haptics.selectionAsync().catch(() => {});
    onPress(item.code);
  }, [canToggle, item.code, onPress]);

  const fallbackAnimatedStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
    transform: [{ scale: scaleSV.value }],
  }));

  const contentOpacityStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
  }));

  const labelColor = isMuted ? textSecondary : textPrimary;

  if (liquidGlassEnabled) {
    const glassTint = isHighlighted
      ? hexToRgba(item.color, isDark ? 0.28 : 0.22)
      : isMuted
        ? isDark
          ? 'rgba(255, 255, 255, 0.02)'
          : 'rgba(255, 255, 255, 0.32)'
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(255, 255, 255, 0.65)';

    const rimBorderColor = isHighlighted
      ? hexToRgba(item.color, isDark ? 0.55 : 0.45)
      : isMuted
        ? isDark
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(15, 23, 42, 0.06)'
        : isDark
          ? 'rgba(255, 255, 255, 0.14)'
          : 'rgba(255, 255, 255, 0.72)';

    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={`Фильтр по валюте ${item.label}`}
        hitSlop={4}
      >
        <GlassView
          key={isDark ? 'currency-chip-glass-dark' : 'currency-chip-glass-light'}
          glassEffectStyle="regular"
          colorScheme={isDark ? 'dark' : 'light'}
          tintColor={glassTint}
          isInteractive={canToggle}
          style={styles.chipGlass}
        >
          <View
            pointerEvents="none"
            style={[
              styles.liquidRim,
              {
                borderColor: rimBorderColor,
                borderWidth: isHighlighted ? 1 : StyleSheet.hairlineWidth,
              },
            ]}
          />
          <Animated.View style={[styles.chipContent, contentOpacityStyle]}>
            <View style={[styles.dot, { backgroundColor: item.color }]} />
            <Text style={[styles.label, { color: labelColor }]} numberOfLines={1}>
              {item.label}
            </Text>
          </Animated.View>
        </GlassView>
      </Pressable>
    );
  }

  const backgroundColor = isHighlighted
    ? hexToRgba(item.color, isDark ? 0.2 : 0.14)
    : isMuted
      ? isDark
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.03)'
      : isDark
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.055)';

  const borderColor = isHighlighted
    ? hexToRgba(item.color, isDark ? 0.55 : 0.45)
    : isMuted
      ? isDark
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.07)'
      : isDark
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.10)';

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={`Фильтр по валюте ${item.label}`}
      hitSlop={4}
    >
      <Animated.View
        style={[
          styles.chipFallback,
          {
            backgroundColor,
            borderColor,
            borderWidth: isHighlighted ? 1 : StyleSheet.hairlineWidth,
          },
          fallbackAnimatedStyle,
        ]}
      >
        <View style={[styles.dot, { backgroundColor: item.color }]} />
        <Text style={[styles.label, { color: labelColor }]} numberOfLines={1}>
          {item.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

export const ReportCurrencyFilterStrip: React.FC<
  ReportCurrencyFilterStripProps
> = ({ items, selectedCodes, onToggleCode }) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const reducedMotion = Boolean(useReducedMotion());
  const liquidGlassEnabled = useLiquidGlassEnabled();

  if (items.length === 0) return null;

  const isFiltered = selectedCodes !== null;
  const canToggle = items.length > 1;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {items.map(item => {
          const isActive =
            !isFiltered || selectedCodes.includes(item.code.toUpperCase());
          return (
            <CurrencyFilterChip
              key={item.code}
              item={item}
              isFiltered={isFiltered}
              isActive={isActive}
              isDark={colors.isDark}
              canToggle={canToggle}
              liquidGlassEnabled={liquidGlassEnabled}
              textPrimary={pagePalette.textPrimary}
              textSecondary={pagePalette.textSecondary}
              reducedMotion={reducedMotion}
              onPress={onToggleCode}
            />
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 0,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 8,
    paddingVertical: 2,
  },
  chipGlass: {
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  chipContent: {
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liquidRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 16,
  },
  chipFallback: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
});

export default ReportCurrencyFilterStrip;
