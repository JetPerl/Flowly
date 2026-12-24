import React, { memo, useCallback, type ComponentProps } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  Button as SwiftUIButton,
  Divider,
  Host,
  Image as SwiftUIImage,
  Menu,
  Text as SwiftUIText,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  background,
  buttonStyle,
  clipShape,
  disabled as swiftDisabled,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  menuIndicator,
  menuStyle,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { APP_FONT_FAMILY, HERO_CONTROL_SURFACE, useThemeColors } from '@/shared/theme';

const ACTION_PRESS_IN_SPRING = { damping: 15, stiffness: 340, mass: 0.52 };
const ACTION_PRESS_OUT_SPRING = { damping: 16, stiffness: 260, mass: 0.58 };

export type QuickActionIcon =
  | { family?: 'ionicons'; name: keyof typeof Ionicons.glyphMap; size?: number }
  | { family: 'material'; name: keyof typeof MaterialIcons.glyphMap; size?: number }
  | { family: 'fa6'; name: string; size?: number };

export type QuickActionMenuItem = {
  key: string;
  label: string;
  systemImage: NonNullable<ComponentProps<typeof SwiftUIButton>['systemImage']>;
  role?: 'default' | 'destructive';
  disabled?: boolean;
  onPress: () => void;
};

export type QuickActionItem = {
  key: string;
  label: string;
  icon: QuickActionIcon;
  onPress?: () => void;
  menuSections?: QuickActionMenuItem[][];
};

type QuickActionsProps = {
  actions: QuickActionItem[];
  iconColor?: string;
};

function renderActionIcon(icon: QuickActionIcon, color: string) {
  const size = icon.size ?? 24;
  if (icon.family === 'material') {
    return <MaterialIcons name={icon.name} size={size} color={color} />;
  }
  if (icon.family === 'fa6') {
    return <FontAwesome6 name={icon.name} size={size} color={color} />;
  }
  return <Ionicons name={icon.name} size={size} color={color} />;
}

interface QuickActionCircleButtonProps {
  action: QuickActionItem;
  iconColor: string;
  isDark: boolean;
  circleBg: string;
  onPress?: () => void;
}

const QuickActionCircleButton = memo(function QuickActionCircleButtonInner({
  action,
  iconColor,
  circleBg,
  onPress,
}: QuickActionCircleButtonProps) {
  const press = useSharedValue(0);

  const handlePressIn = useCallback(() => {
    press.value = withSpring(1, ACTION_PRESS_IN_SPRING);
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, ACTION_PRESS_OUT_SPRING);
  }, [press]);

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.1]) }],
  }));

  const circleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [1, 0.72]),
  }));

  const iconAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [1, 0.42]),
  }));

  const labelAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [1, 0.42]),
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, containerAnimatedStyle]}>
        <Animated.View
          style={[
            styles.iconBox,
            { backgroundColor: circleBg },
            circleAnimatedStyle,
          ]}
        >
          <Animated.View style={iconAnimatedStyle}>
            {renderActionIcon(action.icon, iconColor)}
          </Animated.View>
        </Animated.View>
        <Animated.Text
          style={[styles.label, labelAnimatedStyle]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
        >
          {action.label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
});

const QuickActionMenuCircleButton = memo(function QuickActionMenuCircleButtonInner({
  action,
  iconColor,
  isDark,
  circleBg,
}: QuickActionCircleButtonProps) {
  const flatMenuChildren: React.ReactElement[] = [];
  action.menuSections?.forEach((section, sectionIndex) => {
    if (sectionIndex > 0) {
      flatMenuChildren.push(
        <Divider key={`${action.key}-divider-${sectionIndex}`} />,
      );
    }
    section.forEach(entry => {
      flatMenuChildren.push(
        <SwiftUIButton
          key={entry.key}
          label={entry.label}
          systemImage={entry.systemImage}
          role={entry.role}
          modifiers={entry.disabled ? [swiftDisabled(true)] : undefined}
          onPress={entry.onPress}
        />,
      );
    });
  });

  return (
    <Host
      colorScheme={isDark ? 'dark' : 'light'}
      alignment="top"
      style={[styles.item, styles.menuHost]}
    >
      <Menu
        modifiers={[
          menuStyle('button'),
          buttonStyle('plain'),
          menuIndicator('hidden'),
        ]}
        label={
          <VStack spacing={8} alignment="center">
            <ZStack
              modifiers={[
                frame({ width: 48, height: 48 }),
                background(circleBg, shapes.circle()),
                clipShape('circle'),
              ]}
            >
              <SwiftUIImage systemName="ellipsis" size={22} color={iconColor} />
            </ZStack>
            <SwiftUIText
              modifiers={[
                font({ size: 14, weight: 'semibold' }),
                foregroundStyle(HERO_CONTROL_SURFACE.foreground),
                lineLimit(1),
              ]}
            >
              {action.label}
            </SwiftUIText>
          </VStack>
        }
      >
        {flatMenuChildren}
      </Menu>
    </Host>
  );
});

export const QuickActions: React.FC<QuickActionsProps> = ({
  actions,
  iconColor,
}) => {
  const colors = useThemeColors();
  const resolvedIconColor = iconColor ?? HERO_CONTROL_SURFACE.foreground;
  const circleBg = colors.isDark
    ? HERO_CONTROL_SURFACE.backgroundDark
    : HERO_CONTROL_SURFACE.backgroundLight;

  const openFallbackMenu = useCallback((action: QuickActionItem) => {
    const sections = action.menuSections ?? [];
    const buttons: Array<{
      text: string;
      style?: 'default' | 'cancel' | 'destructive';
      onPress?: () => void;
    }> = [];

    for (const section of sections) {
      for (const entry of section) {
        if (entry.disabled) continue;
        buttons.push({
          text: entry.label,
          style: entry.role === 'destructive' ? 'destructive' : 'default',
          onPress: entry.onPress,
        });
      }
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert(action.label, undefined, buttons);
  }, []);

  return (
    <View style={styles.row}>
      {actions.map(action => {
        const hasMenu = Boolean(action.menuSections && action.menuSections.length > 0);

        if (hasMenu && Platform.OS === 'ios') {
          return (
            <QuickActionMenuCircleButton
              key={action.key}
              action={action}
              iconColor={resolvedIconColor}
              isDark={colors.isDark}
              circleBg={circleBg}
            />
          );
        }

        return (
          <QuickActionCircleButton
            key={action.key}
            action={action}
            iconColor={resolvedIconColor}
            isDark={colors.isDark}
            circleBg={circleBg}
            onPress={hasMenu ? () => openFallbackMenu(action) : action.onPress}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 6,
  },
  item: { flex: 1, alignItems: 'center' },
  itemInner: {
    alignItems: 'center',
  },
  menuHost: {
    height: 74,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    marginTop: 8,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.1,
    textAlign: 'center',
    color: HERO_CONTROL_SURFACE.foreground,
  },
});
