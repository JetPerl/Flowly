import React, { memo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { APP_FONT_FAMILY, useModalPalette, usePagePalette } from '@/shared/theme';

export function formatSearchEmptySubtitle(query?: string | null): string {
  const trimmed = query?.trim();
  return trimmed ? `По запросу «${trimmed}» ничего не найдено` : 'Ничего не найдено';
}

export interface SearchEmptyStateCardProps {
  query?: string | null;
  title?: string;
  subtitle?: string;
  variant?: 'modal' | 'page';
  framed?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const SearchEmptyStateCard = memo(function SearchEmptyStateCardInner({
  query,
  title = 'Нет результатов',
  subtitle,
  variant = 'modal',
  framed = false,
  style,
}: SearchEmptyStateCardProps) {
  const modalPalette = useModalPalette();
  const pagePalette = usePagePalette();
  const palette = variant === 'page' ? pagePalette : modalPalette;
  const resolvedSubtitle = subtitle ?? formatSearchEmptySubtitle(query);

  return (
    <View
      accessibilityRole="text"
      style={[
        styles.container,
        framed
          ? [
              styles.framed,
              {
                backgroundColor: palette.block,
                borderColor: palette.blockBorder,
              },
            ]
          : null,
        style,
      ]}
    >
      <Svg
        width={56}
        height={56}
        viewBox="0 0 56 56"
        fill="none"
        style={styles.icon}
      >
        <Circle
          cx={24.5}
          cy={24.5}
          r={14.5}
          stroke={palette.textPrimary}
          strokeWidth={4.5}
        />
        <Line
          x1={35.2}
          y1={35.2}
          x2={45.5}
          y2={45.5}
          stroke={palette.textPrimary}
          strokeWidth={4.8}
          strokeLinecap="round"
        />
      </Svg>

      <Text style={[styles.title, { color: palette.textPrimary }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
        {resolvedSubtitle}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    paddingTop: 56,
    paddingBottom: 44,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  framed: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    marginBottom: 28,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.2,
    textAlign: 'center',
    marginTop: 8,
  },
});

export default SearchEmptyStateCard;

