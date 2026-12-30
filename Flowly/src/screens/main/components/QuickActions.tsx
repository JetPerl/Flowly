import React, { memo, useCallback, useState, type ComponentProps, type ComponentRef } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import {
  APP_FONT_FAMILY,
  HERO_CONTROL_SURFACE,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';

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
  rowRef?: React.RefObject<ComponentRef<typeof View> | null>;
  firstActionRef?: React.RefObject<ComponentRef<typeof View> | null>;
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
      ignoreSafeArea="all"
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

function mapSystemImageToIonicon(systemImage: string): keyof typeof Ionicons.glyphMap {
  switch (systemImage) {
    case 'doc.text':
      return 'document-text-outline';
    case 'dollarsign.arrow.circlepath':
      return 'swap-horizontal-outline';
    case 'paintpalette':
      return 'color-palette-outline';
    case 'trash':
      return 'trash-outline';
    case 'plus':
      return 'add-circle-outline';
    default:
      return 'ellipsis-horizontal-circle-outline';
  }
}

export const QuickActions: React.FC<QuickActionsProps> = memo(function QuickActionsInner({
  actions,
  iconColor,
  rowRef,
  firstActionRef,
}) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const [activeFallbackAction, setActiveFallbackAction] = useState<QuickActionItem | null>(null);
  const resolvedIconColor = iconColor ?? HERO_CONTROL_SURFACE.foreground;
  const circleBg = colors.isDark
    ? HERO_CONTROL_SURFACE.backgroundDark
    : HERO_CONTROL_SURFACE.backgroundLight;

  const openFallbackMenu = useCallback((action: QuickActionItem) => {
    setActiveFallbackAction(action);
  }, []);

  const closeFallbackMenu = useCallback(() => {
    setActiveFallbackAction(null);
  }, []);

  const handleFallbackItemPress = useCallback((entry: QuickActionMenuItem) => {
    if (entry.disabled) return;
    setActiveFallbackAction(null);
    entry.onPress();
  }, []);

  const fallbackSections = activeFallbackAction?.menuSections ?? [];
  const sheetBottomPadding = Math.max(insets.bottom, 16) + 8;
  const cardBorderStyle = modalPalette.isDark
    ? undefined
    : { borderWidth: StyleSheet.hairlineWidth, borderColor: modalPalette.blockBorder };

  return (
    <>
      <View ref={rowRef} collapsable={false} style={styles.row}>
        {actions.map((action, index) => {
          const hasMenu = Boolean(action.menuSections && action.menuSections.length > 0);

          const node =
            hasMenu && Platform.OS === 'ios' ? (
              <QuickActionMenuCircleButton
                key={action.key}
                action={action}
                iconColor={resolvedIconColor}
                isDark={colors.isDark}
                circleBg={circleBg}
              />
            ) : (
              <QuickActionCircleButton
                key={action.key}
                action={action}
                iconColor={resolvedIconColor}
                isDark={colors.isDark}
                circleBg={circleBg}
                onPress={hasMenu ? () => openFallbackMenu(action) : action.onPress}
              />
            );

          if (index === 0 && firstActionRef) {
            return (
              <View
                key={action.key}
                ref={firstActionRef}
                collapsable={false}
                style={styles.firstActionAnchor}
              >
                {node}
              </View>
            );
          }

          return node;
        })}
      </View>

      {Platform.OS !== 'ios' ? (
        <Modal
          visible={Boolean(activeFallbackAction)}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={closeFallbackMenu}
        >
          <View style={styles.sheetRoot}>
            <Pressable
              style={styles.sheetBackdrop}
              onPress={closeFallbackMenu}
              accessibilityRole="button"
              accessibilityLabel="Закрыть меню"
            />
            <View
              style={[
                styles.sheetContainer,
                {
                  backgroundColor: modalPalette.background,
                  paddingBottom: sheetBottomPadding,
                },
              ]}
            >
              <View
                style={[
                  styles.sheetHandle,
                  {
                    backgroundColor: modalPalette.isDark
                      ? 'rgba(255, 255, 255, 0.28)'
                      : 'rgba(15, 23, 42, 0.18)',
                  },
                ]}
              />

              <View style={styles.sheetSections}>
                {fallbackSections.map((section, sectionIndex) => (
                  <View
                    key={`${activeFallbackAction?.key ?? 'menu'}-section-${sectionIndex}`}
                    style={[
                      styles.sheetCard,
                      { backgroundColor: modalPalette.block },
                      cardBorderStyle,
                    ]}
                  >
                    {section.map((entry, entryIndex) => {
                      const isDestructive = entry.role === 'destructive';
                      const rowColor = isDestructive
                        ? colors.danger
                        : entry.disabled
                          ? modalPalette.textSecondary
                          : modalPalette.textPrimary;

                      return (
                        <View key={entry.key}>
                          {entryIndex > 0 ? (
                            <View
                              style={[
                                styles.sheetDivider,
                                { backgroundColor: modalPalette.blockBorder },
                              ]}
                            />
                          ) : null}
                          <TouchableOpacity
                            activeOpacity={0.65}
                            disabled={entry.disabled}
                            onPress={() => handleFallbackItemPress(entry)}
                            accessibilityRole="button"
                            accessibilityLabel={entry.label}
                            accessibilityState={{ disabled: Boolean(entry.disabled) }}
                            style={[
                              styles.sheetRow,
                              entry.disabled ? styles.sheetRowDisabled : undefined,
                            ]}
                          >
                            <Ionicons
                              name={mapSystemImageToIonicon(entry.systemImage)}
                              size={21}
                              color={rowColor}
                            />
                            <Text
                              style={[styles.sheetRowLabel, { color: rowColor }]}
                              numberOfLines={1}
                            >
                              {entry.label}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                ))}

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={closeFallbackMenu}
                  accessibilityRole="button"
                  accessibilityLabel="Отмена"
                  style={[
                    styles.sheetCancelCard,
                    { backgroundColor: modalPalette.block },
                    cardBorderStyle,
                  ]}
                >
                  <Text
                    style={[
                      styles.sheetCancelLabel,
                      { color: modalPalette.textPrimary },
                    ]}
                  >
                    Отмена
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 4,
    paddingBottom: 6,
  },
  item: { flex: 1, alignItems: 'center' },
  firstActionAnchor: { flex: 1 },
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
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  sheetContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetSections: {
    gap: 12,
  },
  sheetCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  sheetRowDisabled: {
    opacity: 0.45,
  },
  sheetRowLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    flex: 1,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 51,
  },
  sheetCancelCard: {
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancelLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
  },
});
