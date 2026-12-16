import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { APP_FONT_FAMILY, HERO_CONTROL_SURFACE, useThemeColors } from '@/shared/theme';

export type QuickActionIcon =
  | { family?: 'ionicons'; name: keyof typeof Ionicons.glyphMap; size?: number }
  | { family: 'material'; name: keyof typeof MaterialIcons.glyphMap; size?: number }
  | { family: 'fa6'; name: string; size?: number };

export type QuickActionItem = {
  key: string;
  label: string;
  icon: QuickActionIcon;
  onPress: () => void;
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

export const QuickActions: React.FC<QuickActionsProps> = ({
  actions,
  iconColor,
}) => {
  const colors = useThemeColors();
  const resolvedIconColor = iconColor ?? HERO_CONTROL_SURFACE.foreground;

  return (
    <View style={styles.row}>
      {actions.map((action) => (
        <TouchableOpacity
          key={action.key}
          style={styles.item}
          activeOpacity={0.85}
          onPress={action.onPress}
        >
          <View
            style={[
              styles.iconBox,
              colors.isDark ? styles.iconBoxDark : styles.iconBoxLight,
            ]}
          >
            {renderActionIcon(action.icon, resolvedIconColor)}
          </View>
          <Text
            style={styles.label}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {action.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 6,
  },
  item: { flex: 1, alignItems: 'center' },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxLight: {
    backgroundColor: HERO_CONTROL_SURFACE.backgroundLight,
  },
  iconBoxDark: {
    backgroundColor: HERO_CONTROL_SURFACE.backgroundDark,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
    textAlign: 'center',
    color: HERO_CONTROL_SURFACE.foreground,
  },
});