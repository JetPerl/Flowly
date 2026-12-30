import React, { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { APP_FONT_FAMILY, SCREEN_HORIZONTAL_PADDING } from '@/shared/theme';
import { BottomFeatheredBlur, ModalPrimaryButton } from '@/shared/ui';

export function useOnboardingBottomMetrics() {
  const insets = useStableSafeAreaInsets();
  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(54 + bottomBarPaddingBottom - insets.bottom + 18, 76)
      : 54 + bottomBarPaddingBottom + 18;
  return {
    insets,
    bottomBarPaddingBottom,
    bottomBlurHeight,
    scrollBottomPadding,
  };
}

export function createOnboardingSkipHeaderOptions({
  label = 'Пропустить',
  tintColor,
  disabled = false,
  onSkip,
}: {
  label?: string;
  tintColor: string;
  disabled?: boolean;
  onSkip: () => void;
}) {
  if (Platform.OS === 'ios') {
    return {
      unstable_headerRightItems: () => [
        {
          type: 'button' as const,
          label,
          tintColor,
          disabled,
          onPress: onSkip,
        },
      ],
    };
  }

  return {
    headerRight: () => (
      <Pressable
        onPress={onSkip}
        disabled={disabled}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.skipHeaderBtn,
          disabled && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.skipHeaderText, { color: tintColor }]}>
          {label}
        </Text>
      </Pressable>
    ),
  };
}

export interface OnboardingBottomBarProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  bottomBarPaddingBottom: number;
  bottomBlurHeight: number;
}

export const OnboardingBottomBar = memo(function OnboardingBottomBarInner({
  label,
  onPress,
  disabled = false,
  loading = false,
  bottomBarPaddingBottom,
  bottomBlurHeight,
}: OnboardingBottomBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.bottomBar,
        { paddingBottom: bottomBarPaddingBottom },
      ]}
    >
      <BottomFeatheredBlur
        tone="page"
        height={bottomBlurHeight}
        bottomOffset={-bottomBarPaddingBottom}
      />
      <ModalPrimaryButton
        label={label}
        loading={loading}
        disabled={disabled}
        onPress={onPress}
        accessibilityLabel={label}
      />
    </View>
  );
});

export interface OnboardingFloatingTextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  editable?: boolean;
  maxLength?: number;
  keyboardType?: 'default' | 'decimal-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  surfaceBg: string;
  textColor: string;
  labelColor: string;
  clearBtnBg: string;
  clearIconColor: string;
  isDark: boolean;
}

export const OnboardingFloatingTextField = memo(
  function OnboardingFloatingTextFieldInner({
    label,
    value,
    onChangeText,
    editable = true,
    maxLength,
    keyboardType = 'default',
    autoCapitalize = 'sentences',
    surfaceBg,
    textColor,
    labelColor,
    clearBtnBg,
    clearIconColor,
    isDark,
  }: OnboardingFloatingTextFieldProps) {
    const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
    const [focused, setFocused] = useState(false);

    const isFloated = !editable || focused || value.length > 0;
    const labelProgress = useSharedValue(isFloated ? 1 : 0);

    useEffect(() => {
      labelProgress.value = withTiming(isFloated ? 1 : 0, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      });
    }, [isFloated, labelProgress]);

    const labelAnimatedStyle = useAnimatedStyle(() => ({
      top: interpolate(labelProgress.value, [0, 1], [19, 9]),
      fontSize: interpolate(labelProgress.value, [0, 1], [16, 12]),
      lineHeight: interpolate(labelProgress.value, [0, 1], [22, 16]),
    }));

    return (
      <Pressable
        onPress={() => {
          if (editable) inputRef.current?.focus();
        }}
        style={[styles.fieldCard, { backgroundColor: surfaceBg }]}
      >
        <View style={styles.fieldCol}>
          <Animated.Text
            pointerEvents="none"
            numberOfLines={1}
            style={[
              styles.floatingLabel,
              { color: labelColor },
              labelAnimatedStyle,
            ]}
          >
            {label}
          </Animated.Text>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            editable={editable}
            maxLength={maxLength}
            keyboardType={keyboardType}
            returnKeyType="done"
            autoCapitalize={autoCapitalize}
            autoCorrect={false}
            keyboardAppearance={isDark ? 'dark' : 'light'}
            accessibilityLabel={label}
            style={[styles.fieldInput, { color: textColor }]}
          />
        </View>

        {editable && value.length > 0 ? (
          <Pressable
            onPress={() => onChangeText('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Очистить ${label.toLowerCase()}`}
            style={[styles.clearBtn, { backgroundColor: clearBtnBg }]}
          >
            <Ionicons name="close" size={14} color={clearIconColor} />
          </Pressable>
        ) : null}
      </Pressable>
    );
  },
);

export const SoftCheckmarkIcon = memo(function SoftCheckmarkIconInner({
  size = 34,
  color,
  strokeWidth = 2.6,
}: {
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5.5 13.2L10.3 17.8L19.5 7.6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

const styles = StyleSheet.create({
  skipHeaderBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  skipHeaderText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.25,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
  fieldCard: {
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  fieldCol: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  floatingLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontFamily: APP_FONT_FAMILY,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  fieldInput: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    height: 60,
    paddingTop: 22,
    paddingBottom: 6,
    margin: 0,
  },
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
});

