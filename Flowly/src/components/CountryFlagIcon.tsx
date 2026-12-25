import React, { memo, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {
  resolveCountryFlagIcon,
  resolveCurrencyFlagIcon,
} from '@/icons/countryIcons';
import { useThemeColors } from '@/shared/theme';

export interface CountryFlagIconProps {
  countryCode?: string | null;
  currencyCode?: string | null;
  size: number;
  backgroundColor?: string;
  borderColor?: string;
  fallbackText?: string | null;
  fallbackTextStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
}

export const CountryFlagIcon = memo(function CountryFlagIconInner({
  countryCode,
  currencyCode,
  size,
  backgroundColor,
  borderColor,
  fallbackText,
  fallbackTextStyle,
  style,
}: CountryFlagIconProps) {
  const colors = useThemeColors();
  const resolvedBorderColor = borderColor ?? colors.border;
  const FlagComponent = useMemo(
    () =>
      countryCode
        ? resolveCountryFlagIcon(countryCode)
        : resolveCurrencyFlagIcon(currencyCode),
    [countryCode, currencyCode],
  );

  const circleStyle = useMemo<ViewStyle>(
    () => ({
      width: size,
      height: size,
      borderRadius: size / 2,
      ...(backgroundColor ? { backgroundColor } : undefined),
    }),
    [backgroundColor, size],
  );

  return (
    <View style={[styles.container, circleStyle, style]}>
      {FlagComponent ? (
        <FlagComponent width={size} height={size} />
      ) : fallbackText ? (
        <Text style={fallbackTextStyle}>{fallbackText}</Text>
      ) : null}
      <View
        pointerEvents="none"
        style={[
          styles.borderOverlay,
          {
            borderRadius: size / 2,
            borderColor: resolvedBorderColor,
          },
        ]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  borderOverlay: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
  },
});

export default CountryFlagIcon;

