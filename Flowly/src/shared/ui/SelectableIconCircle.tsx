import React, { memo, useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Mask, Path, Rect } from 'react-native-svg';
import { useThemeColors } from '@/shared/theme';

export function parseSvgFill(color: string): {
  fill: string;
  fillOpacity?: number;
} {
  const match = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})$/.exec(color.trim());
  if (match) {
    return {
      fill: `#${match[1]}`,
      fillOpacity: parseInt(match[2], 16) / 255,
    };
  }
  return { fill: color };
}

interface AnimatedCheckBadgeProps {
  editProgress: SharedValue<number>;
  badgeSize: number;
  badgeRadius: number;
  badgeOffset: number;
  checkSize: number;
  backgroundColor: string;
  checkColor: string;
}

const AnimatedCheckBadge = memo(function AnimatedCheckBadgeInner({
  editProgress,
  badgeSize,
  badgeRadius,
  badgeOffset,
  checkSize,
  backgroundColor,
  checkColor,
}: AnimatedCheckBadgeProps) {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - editProgress.value,
    transform: [{ scale: interpolate(editProgress.value, [0, 1], [1, 0.6]) }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.badge,
        {
          right: -badgeOffset,
          bottom: -badgeOffset,
          width: badgeSize,
          height: badgeSize,
          borderRadius: badgeRadius,
          backgroundColor,
        },
        animatedStyle,
      ]}
    >
      <Svg width={checkSize} height={checkSize} viewBox="0 0 14 14" fill="none">
        <Path
          d="M2.6 7.4L5.6 10.3L11.4 4.1"
          stroke={checkColor}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
});

export interface SelectableIconCircleProps {
  size?: number;
  circleBackgroundColor: string;
  selected?: boolean;
  hideBadge?: boolean;
  editProgress?: SharedValue<number>;
  badgeBackgroundColor?: string;
  badgeCheckColor?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const SelectableIconCircle: React.FC<SelectableIconCircleProps> = memo(
  function SelectableIconCircleInner({
    size = 40,
    circleBackgroundColor,
    selected = false,
    hideBadge = false,
    editProgress,
    badgeBackgroundColor,
    badgeCheckColor,
    style,
    children,
  }) {
    const colors = useThemeColors();
    const rawId = useId();
    const maskId = `sel-icon-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const badgeSize = size >= 44 ? 16 : 14;
    const badgeRadius = badgeSize / 2;
    const badgeOffset = 2;
    const cutoutGap = size >= 44 ? 2.2 : 2;
    const badgeCenter = size + badgeOffset - badgeRadius;
    const checkSize = size >= 44 ? 12 : 11;

    const resolvedBadgeBg =
      badgeBackgroundColor ?? (colors.isDark ? '#FFFFFF' : '#111827');
    const resolvedCheckColor =
      badgeCheckColor ?? (colors.isDark ? '#121417' : '#FFFFFF');

    const { fill, fillOpacity } = parseSvgFill(circleBackgroundColor);
    const showCutout = selected && !hideBadge;

    return (
      <View style={[styles.host, { width: size, height: size }, style]}>
        {showCutout ? (
          <Svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              <Mask id={maskId}>
                <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
                <Circle
                  cx={badgeCenter}
                  cy={badgeCenter}
                  r={badgeRadius + cutoutGap}
                  fill="#000000"
                />
              </Mask>
            </Defs>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={size / 2}
              fill={fill}
              fillOpacity={fillOpacity}
              mask={`url(#${maskId})`}
            />
          </Svg>
        ) : (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: size / 2,
                backgroundColor: circleBackgroundColor,
              },
            ]}
          />
        )}

        <View
          style={[styles.iconContent, { width: size, height: size }]}
          pointerEvents="none"
        >
          {children}
        </View>

        {selected && editProgress ? (
          <AnimatedCheckBadge
            editProgress={editProgress}
            badgeSize={badgeSize}
            badgeRadius={badgeRadius}
            badgeOffset={badgeOffset}
            checkSize={checkSize}
            backgroundColor={resolvedBadgeBg}
            checkColor={resolvedCheckColor}
          />
        ) : showCutout ? (
          <View
            pointerEvents="none"
            style={[
              styles.badge,
              {
                right: -badgeOffset,
                bottom: -badgeOffset,
                width: badgeSize,
                height: badgeSize,
                borderRadius: badgeRadius,
                backgroundColor: resolvedBadgeBg,
              },
            ]}
          >
            <Svg
              width={checkSize}
              height={checkSize}
              viewBox="0 0 14 14"
              fill="none"
            >
              <Path
                d="M2.6 7.4L5.6 10.3L11.4 4.1"
                stroke={resolvedCheckColor}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  host: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

