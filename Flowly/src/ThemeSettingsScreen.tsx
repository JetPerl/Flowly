import React, { useCallback } from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { ProfileIcon } from './components/ProfileIcon';
import type { ProfileIconName } from './icons/profileIcons';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  THEME_PREFERENCE_LABELS,
  usePagePalette,
  useThemeColors,
  useThemePreference,
  type ThemePreference,
} from '@/shared/theme';

type ThemeOptionItem =
  | {
      value: ThemePreference;
      title: string;
      subtitle: string;
      iconFamily: 'profile';
      icon: ProfileIconName;
    }
  | {
      value: ThemePreference;
      title: string;
      subtitle: string;
      iconFamily: 'materialCommunity';
      icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
    };

const THEME_OPTIONS: readonly ThemeOptionItem[] = [
  {
    value: 'light',
    title: THEME_PREFERENCE_LABELS.light,
    subtitle: 'Всегда светлое оформление',
    iconFamily: 'profile',
    icon: 'sun',
  },
  {
    value: 'dark',
    title: THEME_PREFERENCE_LABELS.dark,
    subtitle: 'Всегда тёмное оформление',
    iconFamily: 'profile',
    icon: 'new-moon',
  },
  {
    value: 'system',
    title: THEME_PREFERENCE_LABELS.system,
    subtitle: 'Как в настройках устройства',
    iconFamily: 'materialCommunity',
    icon: 'theme-light-dark',
  },
];

const ThemeSettingsScreen: React.FC = () => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { preference, setPreference } = useThemePreference();
  const iconTint = pagePalette.isDark ? '#FFFFFF' : '#000000';

  const handleSelect = useCallback(
    (next: ThemePreference) => {
      if (next === preference) return;
      Haptics.selectionAsync().catch(() => {});
      setPreference(next).catch(() => {});
    },
    [preference, setPreference],
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: pagePalette.background }]}
      edges={['left', 'right']}
    >
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        indicatorStyle={pagePalette.isDark ? 'white' : 'black'}
      >
        <View
          style={[
            styles.listCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          {THEME_OPTIONS.map((option, index) => {
            const isSelected = preference === option.value;
            const isLast = index === THEME_OPTIONS.length - 1;

            return (
              <TouchableOpacity
                key={option.value}
                activeOpacity={0.75}
                onPress={() => handleSelect(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={option.title}
                style={[
                  styles.row,
                  !isLast && styles.rowDivider,
                  !isLast && { borderBottomColor: colors.divider },
                ]}
              >
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: colors.iconSurface },
                  ]}
                >
                  {option.iconFamily === 'materialCommunity' ? (
                    <MaterialCommunityIcons
                      name={option.icon}
                      size={20}
                      color={iconTint}
                    />
                  ) : (
                    <ProfileIcon
                      name={option.icon}
                      size={20}
                      color={iconTint}
                    />
                  )}
                </View>

                <View style={styles.textBlock}>
                  <Text
                    style={[styles.title, { color: pagePalette.textPrimary }]}
                    numberOfLines={1}
                  >
                    {option.title}
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: pagePalette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {option.subtitle}
                  </Text>
                </View>

                <View style={styles.checkmarkSlot}>
                  {isSelected ? (
                    <View
                      style={[
                        styles.selectedBadgeCircle,
                        { backgroundColor: pagePalette.textPrimary },
                      ]}
                    >
                      <FontAwesome6
                        name="check"
                        size={11}
                        color={pagePalette.block}
                      />
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 12,
    paddingBottom: 32,
  },
  listCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.08,
    marginTop: 2,
  },
  checkmarkSlot: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  selectedBadgeCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ThemeSettingsScreen;

