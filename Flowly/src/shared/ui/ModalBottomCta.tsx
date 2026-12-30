import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import {
  APP_FONT_FAMILY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';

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

export interface ModalPrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}

/**
 * Unified solid black/white Liquid Glass primary CTA for modal screens.
 * The solid fill lives inside GlassView's contentView (never as backgroundColor
 * on GlassView itself) so interactive stretch/drag never exposes a second layer.
 */
export function ModalPrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  accessibilityLabel,
}: ModalPrimaryButtonProps) {
  const colors = useThemeColors();
  const liquidGlassEnabled = useLiquidGlassEnabled();
  const isDisabled = disabled || loading;
  const showDisabledAppearance = disabled && !loading;
  const buttonBg = showDisabledAppearance
    ? colors.isDark
      ? '#828283'
      : '#888888'
    : colors.isDark
      ? '#FFFFFF'
      : '#000000';
  const buttonTextColor = showDisabledAppearance
    ? colors.isDark
      ? '#17181B'
      : '#FBFBFB'
    : colors.isDark
      ? '#121417'
      : '#FFFFFF';
  const glassColorScheme = colors.isDark ? 'light' : 'dark';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [
        styles.outer,
        !liquidGlassEnabled && pressed && !isDisabled && styles.pressedFallback,
      ]}
    >
      {liquidGlassEnabled ? (
        <GlassView
          key={colors.isDark ? 'cta-glass-dark' : 'cta-glass-light'}
          glassEffectStyle="regular"
          tintColor={buttonBg}
          colorScheme={glassColorScheme}
          isInteractive={!isDisabled}
          style={styles.glass}
        >
          <View style={[styles.solidFill, { backgroundColor: buttonBg }]}>
            {loading ? (
              <ActivityIndicator size="small" color={buttonTextColor} />
            ) : null}
            <Text style={[styles.label, { color: buttonTextColor }]}>
              {label}
            </Text>
          </View>
        </GlassView>
      ) : (
        <View
          style={[
            styles.glass,
            styles.solidFill,
            { backgroundColor: buttonBg },
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={buttonTextColor} />
          ) : null}
          <Text style={[styles.label, { color: buttonTextColor }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export interface BottomFeatheredBlurProps {
  height: number;
  topOffset?: number;
  bottomOffset?: number;
  tone?: 'modal' | 'page';
}

/**
 * Seamless bottom progressive blur matching `topHeaderBlurOverlay` in mirror order:
 * strongest/lowest BlurView first, progressively gentler/taller bands layered on top,
 * veiled by an 8-stop translucent LinearGradient fading smoothly to 0 at the top.
 */
export function BottomFeatheredBlur({
  height,
  topOffset = -38,
  bottomOffset = 0,
  tone = 'modal',
}: BottomFeatheredBlurProps) {
  const modalPalette = useModalPalette();
  const blurTint = modalPalette.isDark ? 'dark' : 'light';

  const blurBands = useMemo(
    () => [
      { key: 'bb1', height: Math.max(0, Math.round(height - 66)), intensity: 18 },
      { key: 'bb2', height: Math.max(0, Math.round(height - 55)), intensity: 15 },
      { key: 'bb3', height: Math.max(0, Math.round(height - 45)), intensity: 12 },
      { key: 'bb4', height: Math.max(0, Math.round(height - 36)), intensity: 9 },
      { key: 'bb5', height: Math.max(0, Math.round(height - 28)), intensity: 6 },
      { key: 'bb6', height: Math.max(0, Math.round(height - 22)), intensity: 4 },
      { key: 'bb7', height: Math.max(0, Math.round(height - 17)), intensity: 2 },
      { key: 'bb8', height: Math.max(0, Math.round(height - 14)), intensity: 1 },
    ],
    [height],
  );

  const veilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(() => {
    const rgb =
      tone === 'page'
        ? modalPalette.isDark
          ? '0, 0, 0'
          : '245, 246, 250'
        : modalPalette.isDark
          ? '28, 28, 30'
          : '247, 247, 247';
    return [
      `rgba(${rgb}, 0)`,
      `rgba(${rgb}, 0.02)`,
      `rgba(${rgb}, 0.06)`,
      `rgba(${rgb}, 0.16)`,
      `rgba(${rgb}, 0.34)`,
      `rgba(${rgb}, 0.56)`,
      `rgba(${rgb}, 0.78)`,
      `rgba(${rgb}, 0.90)`,
    ];
  }, [modalPalette.isDark, tone]);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.blurOverlay,
        { top: topOffset, bottom: bottomOffset },
      ]}
    >
      {Platform.OS === 'ios'
        ? blurBands.map(band => (
            <BlurView
              key={band.key}
              intensity={band.intensity}
              tint={blurTint}
              pointerEvents="none"
              style={[styles.blurFill, { height: band.height }]}
            />
          ))
        : null}
      <LinearGradient
        pointerEvents="none"
        colors={veilColors}
        locations={[0, 0.06, 0.14, 0.24, 0.36, 0.5, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderRadius: 27,
  },
  glass: {
    height: 54,
    borderRadius: 27,
  },
  solidFill: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  pressedFallback: {
    opacity: 0.78,
  },
  blurOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  blurFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});

