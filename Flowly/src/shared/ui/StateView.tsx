import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getUserFacingErrorMessage } from '@/services/http/ApiError';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/shared/theme';

type IoniconName = keyof typeof Ionicons.glyphMap;

export interface LoadingStateProps {
  message?: string;
  style?: StyleProp<ViewStyle>;
}

export function LoadingState({ message, style }: LoadingStateProps) {
  const { pagePalette } = useTheme();
  return (
    <View style={[styles.center, style]}>
      <ActivityIndicator size="large" color={pagePalette.textSecondary} />
      {message ? (
        <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

export interface EmptyStateProps {
  icon?: IoniconName;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function EmptyState({
  icon = 'albums-outline',
  title,
  subtitle,
  actionLabel,
  onAction,
  style,
}: EmptyStateProps) {
  const { colors, pagePalette } = useTheme();
  return (
    <View style={[styles.center, style]}>
      <View style={[styles.iconBadge, { backgroundColor: colors.iconSurface }]}>
        <Ionicons name={icon} size={28} color={pagePalette.textSecondary} />
      </View>
      <Text style={[styles.title, { color: pagePalette.textPrimary }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  error?: unknown;
  retryLabel?: string;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function ErrorState({
  title = 'Не удалось загрузить данные',
  message,
  error,
  retryLabel = 'Повторить',
  onRetry,
  style,
}: ErrorStateProps) {
  const { colors, pagePalette } = useTheme();
  const resolvedMessage =
    message ?? (error !== undefined ? getUserFacingErrorMessage(error) : undefined);

  return (
    <View style={[styles.center, style]}>
      <View style={[styles.iconBadge, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="alert-circle-outline" size={28} color={colors.danger} />
      </View>
      <Text style={[styles.title, { color: pagePalette.textPrimary }]}>{title}</Text>
      {resolvedMessage ? (
        <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
          {resolvedMessage}
        </Text>
      ) : null}
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{retryLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.xxl,
    gap: SPACING.sm,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xxs,
  },
  title: {
    ...TYPOGRAPHY.sectionTitle,
    textAlign: 'center',
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  button: {
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.pill,
  },
  buttonText: {
    ...TYPOGRAPHY.bodyMedium,
  },
});

