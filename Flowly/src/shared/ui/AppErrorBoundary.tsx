import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  Appearance,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { captureAppException } from '@/core/monitoring';
import { APP_FONT_FAMILY } from '@/shared/theme';
import BlackLogoTransparentSvg from '../../../assets/logo/black-logo-transparent.svg';
import WhiteLogoTransparentSvg from '../../../assets/logo/white-logo-transparent.svg';

export interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Unhandled render error caught by AppErrorBoundary:', error, errorInfo);
    captureAppException(error, { componentStack: errorInfo.componentStack });
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDark = Appearance.getColorScheme() === 'dark';
    const backgroundColor = isDark ? '#000000' : '#FFFFFF';
    const titleColor = isDark ? '#FFFFFF' : '#0B0D10';
    const subtitleColor = isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(11, 13, 16, 0.65)';
    const buttonBg = isDark ? '#FFFFFF' : '#0B0D10';
    const buttonTextColor = isDark ? '#0B0D10' : '#FFFFFF';
    const LogoSvg = isDark ? WhiteLogoTransparentSvg : BlackLogoTransparentSvg;

    return (
      <View style={[styles.container, { backgroundColor }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <LogoSvg width={56} height={56} />
        <Text style={[styles.title, { color: titleColor }]}>
          Что-то пошло не так
        </Text>
        <Text style={[styles.subtitle, { color: subtitleColor }]}>
          Произошла непредвиденная ошибка интерфейса. Попробуйте повторить действие.
        </Text>
        <Pressable
          onPress={this.handleRetry}
          accessibilityRole="button"
          accessibilityLabel="Попробовать снова"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: buttonBg },
            pressed && styles.buttonPressed,
          ]}
        >
          <Text style={[styles.buttonText, { color: buttonTextColor }]}>
            Попробовать снова
          </Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  title: {
    marginTop: 22,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 10,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  button: {
    marginTop: 28,
    height: 50,
    minWidth: 210,
    borderRadius: 25,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
});

