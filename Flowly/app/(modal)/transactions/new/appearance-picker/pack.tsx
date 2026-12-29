import React, { useCallback, useMemo } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  findIconPackById,
  resolveTagIconGlyph,
  type AppearanceEntity,
} from '@/components/crud/entityConstants';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
} from '@/shared/theme';

const SUBTITLE_BY_ENTITY: Record<AppearanceEntity, string> = {
  account:
    'Выберите иконку оформления — она поможет быстро отличать счёт среди остальных.',
  category:
    'Выберите иконку оформления — она поможет быстро отличать категорию среди остальных.',
  tag: 'Выберите иконку оформления — она поможет быстро отличать метку среди остальных.',
};

const SCROLL_THRESHOLD = 30;

export default function IconPackDetailSheet() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const modalPalette = useModalPalette();
  const params = useLocalSearchParams<{
    sessionId?: string;
    entity?: string;
    packId?: string;
    packTitle?: string;
    selectedIcon?: string;
    selectedColor?: string;
    mode?: string;
  }>();

  const sessionId =
    typeof params.sessionId === 'string' && params.sessionId.trim()
      ? params.sessionId
      : undefined;
  const entity: AppearanceEntity =
    params.entity === 'account' ||
    params.entity === 'category' ||
    params.entity === 'tag'
      ? params.entity
      : 'category';
  const packId = typeof params.packId === 'string' ? params.packId : '';
  const packTitle =
    typeof params.packTitle === 'string' ? params.packTitle : '';
  const selectedIcon =
    typeof params.selectedIcon === 'string'
      ? params.selectedIcon.trim().toLowerCase()
      : '';
  const selectedColor =
    typeof params.selectedColor === 'string' && params.selectedColor.trim()
      ? params.selectedColor.trim()
      : undefined;
  const mode = typeof params.mode === 'string' ? params.mode : 'icon';

  const resolveAppearancePicker = usePickerSessionStore(
    s => s.resolveAppearancePicker,
  );

  const pack = useMemo(() => findIconPackById(entity, packId), [entity, packId]);
  const icons = useMemo(() => pack?.icons ?? [], [pack]);
  const heroIconName = icons[0];
  const isScrollable = icons.length > SCROLL_THRESHOLD;

  const handleSelectIcon = useCallback(
    (iconName: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (sessionId) {
        resolveAppearancePicker(
          sessionId,
          mode === 'both' && selectedColor
            ? { icon: iconName, color: selectedColor }
            : { icon: iconName },
        );
      }
      const parentStackNav = navigation.getParent();
      if (parentStackNav && parentStackNav.canGoBack()) {
        parentStackNav.goBack();
      } else {
        router.back();
      }
    },
    [mode, navigation, resolveAppearancePicker, router, selectedColor, sessionId],
  );

  const cardBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(0, 0, 0, 0.04)';
  const titleColor = modalPalette.isDark ? '#FFFFFF' : modalPalette.textPrimary;
  const subtitleColor = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.84)'
    : 'rgba(17, 24, 39, 0.72)';
  const defaultIconTint = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.88)'
    : '#374151';
  const selectedBg = modalPalette.isDark ? '#FFFFFF' : modalPalette.textPrimary;
  const selectedIconTint = modalPalette.isDark ? '#111827' : '#FFFFFF';

  const iconItems = icons.map(iconName => {
    const isSelected = iconName.toLowerCase() === selectedIcon;
    const tint = isSelected ? selectedIconTint : defaultIconTint;
    return (
      <TouchableOpacity
        key={iconName}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={iconName}
        accessibilityState={{ selected: isSelected }}
        onPress={() => handleSelectIcon(iconName)}
        style={styles.iconSlot}
      >
        <View
          style={[
            styles.iconCircle,
            isSelected && { backgroundColor: selectedBg },
          ]}
        >
          {entity === 'tag' ? (
            <Ionicons name={resolveTagIconGlyph(iconName)} size={24} color={tint} />
          ) : (
            <CategoryIcon
              name={iconName}
              color={tint}
              backgroundColor="transparent"
              size={34}
            />
          )}
        </View>
      </TouchableOpacity>
    );
  });

  return (
    <View
      style={[
        styles.sheet,
        {
          paddingBottom:
            Platform.OS === 'ios'
              ? insets.bottom > 0
                ? 10
                : 16
              : Math.max(insets.bottom + 10, 16),
        },
      ]}
    >
      <View style={styles.heroIconWrap}>
        {heroIconName ? (
          entity === 'tag' ? (
            <Ionicons
              name={resolveTagIconGlyph(heroIconName)}
              size={36}
              color={titleColor}
            />
          ) : (
            <CategoryIcon
              name={heroIconName}
              color={titleColor}
              backgroundColor="transparent"
              size={48}
            />
          )
        ) : (
          <Ionicons name="shapes" size={36} color={titleColor} />
        )}
      </View>

      <Text style={[styles.title, { color: titleColor }]}>
        {pack?.title || packTitle || 'Выбор иконки'}
      </Text>
      <Text style={[styles.subtitle, { color: subtitleColor }]}>
        {SUBTITLE_BY_ENTITY[entity]}
      </Text>

      <View style={[styles.paletteCard, { backgroundColor: cardBg }]}>
        {isScrollable ? (
          <ScrollView
            style={styles.scrollableGrid}
            contentContainerStyle={styles.iconGrid}
            showsVerticalScrollIndicator
            indicatorStyle={modalPalette.isDark ? 'white' : 'black'}
          >
            {iconItems}
          </ScrollView>
        ) : (
          <View style={styles.iconGrid}>{iconItems}</View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingTop: 48,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  heroIconWrap: {
    alignSelf: 'center',
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.45,
    textAlign: 'center',
    marginTop: 24,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 22,
    paddingHorizontal: 10,
  },
  paletteCard: {
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  scrollableGrid: {
    height: 320,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  iconSlot: {
    width: '16.6667%',
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

