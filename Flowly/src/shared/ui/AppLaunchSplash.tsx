import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { APP_FONT_FAMILY, useThemeColors } from '@/shared/theme';
import { FlowlyLogo } from './FlowlyLogo';

export interface AppLaunchSplashProps {
  /** Render as an absolute full-screen overlay (e.g. app-switcher privacy cover). */
  overlay?: boolean;
  /** Controls fade visibility; when transitioned to false, fades out and invokes onFadeOutComplete. */
  visible?: boolean;
  /** Starts at opacity 0 and fades in smoothly on mount. */
  fadeIn?: boolean;
  /** Called once the fade-out animation completes. */
  onFadeOutComplete?: () => void;
}

export const AppLaunchSplash: React.FC<AppLaunchSplashProps> = ({
  overlay = false,
  visible = true,
  fadeIn = false,
  onFadeOutComplete,
}) => {
  const colors = useThemeColors();
  const backgroundColor = colors.isDark ? '#000000' : '#FFFFFF';
  const textColor = colors.isDark ? '#FFFFFF' : '#0B0D10';

  const opacity = useSharedValue(fadeIn ? 0 : visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }

    opacity.value = withTiming(
      0,
      {
        duration: 340,
        easing: Easing.out(Easing.cubic),
      },
      finished => {
        if (finished && onFadeOutComplete) {
          scheduleOnRN(onFadeOutComplete);
        }
      },
    );
  }, [onFadeOutComplete, opacity, visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.container,
        overlay && styles.overlay,
        { backgroundColor },
        animatedStyle,
      ]}
    >
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.lockup}>
        <FlowlyLogo
          variant="mark-transparent"
          tone={colors.isDark ? 'white' : 'black'}
          size={44}
        />
        <Text style={[styles.wordmark, { color: textColor }]}>Flowly</Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 98,
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  wordmark: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.9,
  },
});
