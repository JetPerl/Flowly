import React from 'react';
import {
    StyleSheet,
    View,
    type StyleProp,
    type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { usePagePalette } from '@/shared/theme';
import { useThemeColors } from '../theme/useThemeColors';

type Props = {
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
    contentStyle?: StyleProp<ViewStyle>;
    layout?: React.ComponentProps<typeof Animated.View>['layout'];
    variant?: 'gradient' | 'solid';
};

export const SurfaceCard: React.FC<Props> = ({
    children,
    style,
    contentStyle,
    layout,
    variant = 'gradient',
}) => {
    const colors = useThemeColors();
    const pagePalette = usePagePalette();

    const gradientColors = colors.isDark
        ? (['rgba(255, 255, 255, 0.085)', 'rgba(255, 255, 255, 0.04)'] as const)
        : (['rgba(255, 255, 255, 0.78)', 'rgba(255, 255, 255, 0.62)'] as const);

    const isSolid = variant === 'solid';
    const outerStyle = [
        styles.outer,
        isSolid
            ? [
                  styles.solidRadius,
                  {
                      backgroundColor: pagePalette.block,
                      borderColor: pagePalette.blockBorder,
                  },
              ]
            : colors.isDark
              ? styles.outerDark
              : styles.outerLight,
        style,
    ];

    const clipStyle = [styles.innerClip, isSolid && styles.solidRadius];

    const innerContent = (
        <>
            {variant === 'gradient' ? (
                <LinearGradient
                    colors={gradientColors}
                    start={{ x: 0.15, y: 0 }}
                    end={{ x: 0.85, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                />
            ) : null}
            <View style={contentStyle}>{children}</View>
        </>
    );

    if (layout) {
        return (
            <Animated.View layout={layout} style={outerStyle}>
                <Animated.View layout={layout} style={clipStyle}>
                    {innerContent}
                </Animated.View>
            </Animated.View>
        );
    }

    return (
        <View style={outerStyle}>
            <View style={clipStyle}>{innerContent}</View>
        </View>
    );
};

const styles = StyleSheet.create({
    outer: {
        borderRadius: 24,
        borderWidth: StyleSheet.hairlineWidth,
    },
    solidRadius: {
        borderRadius: 22,
    },
    outerDark: {
        backgroundColor: 'rgba(18, 22, 32, 0.42)',
        borderColor: 'rgba(255, 255, 255, 0.09)',
    },
    outerLight: {
        backgroundColor: 'transparent',
        borderColor: 'rgba(15, 23, 42, 0.08)',
    },
    innerClip: {
        borderRadius: 24,
        overflow: 'hidden',
    },
});

export default SurfaceCard;