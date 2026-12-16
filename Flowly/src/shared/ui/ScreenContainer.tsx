import React, { type ReactNode } from 'react';
import { StatusBar, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '@/shared/theme';

export interface ScreenContainerProps {
  children: ReactNode;
  edges?: readonly Edge[];
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
}

export function ScreenContainer({
  children,
  edges = ['top', 'bottom', 'left', 'right'],
  style,
  backgroundColor,
}: ScreenContainerProps) {
  const { colors, isDark } = useTheme();
  const bg = backgroundColor ?? colors.baseSurface;

  return (
    <SafeAreaView edges={edges} style={[styles.container, { backgroundColor: bg }, style]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

