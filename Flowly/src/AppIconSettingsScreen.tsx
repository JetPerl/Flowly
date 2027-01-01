import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import * as Haptics from 'expo-haptics';
import { isNativeModuleAvailable } from '../modules/flowly-app-icon';
import {
  APP_ICON_OPTIONS,
  useAppIconStore,
  type AppIconId,
} from '@/features/appearance/appIcon';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';

const AppIconSettingsScreen: React.FC = () => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const iconId = useAppIconStore(state => state.iconId);
  const isChanging = useAppIconStore(state => state.isChanging);
  const hydrate = useAppIconStore(state => state.hydrate);
  const setAppIcon = useAppIconStore(state => state.setAppIcon);
  const [pendingId, setPendingId] = useState<AppIconId | null>(null);
  const nativeAvailable = isNativeModuleAvailable();

  useEffect(() => {
    hydrate().catch(() => {});
  }, [hydrate]);

  const activeOption = useMemo(
    () =>
      APP_ICON_OPTIONS.find(option => option.id === iconId) ??
      APP_ICON_OPTIONS[0],
    [iconId],
  );

  const handleSelect = useCallback(
    async (nextId: AppIconId) => {
      if (isChanging || nextId === iconId) return;
      Haptics.selectionAsync().catch(() => {});
      setPendingId(nextId);
      const result = await setAppIcon(nextId);
      setPendingId(null);

      if (!result.ok) {
        if (result.error) {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Error,
          ).catch(() => {});
          Alert.alert(
            'Не удалось изменить значок',
            result.error,
            [{ text: 'Понятно' }],
            { userInterfaceStyle: pagePalette.isDark ? 'dark' : 'light' },
          );
        }
        return;
      }

      if (!result.appliedNatively) {
        Alert.alert(
          'Значок выбран',
          'Выбор сохранён. Чтобы значок изменился на экране «Домой», пересоберите приложение (npx expo run:ios или npx expo run:android).',
          [{ text: 'Понятно' }],
          { userInterfaceStyle: pagePalette.isDark ? 'dark' : 'light' },
        );
      }
    },
    [iconId, isChanging, pagePalette.isDark, setAppIcon],
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: pagePalette.background }]}
      edges={['left', 'right']}
    >
      <StatusBar
        barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        indicatorStyle={pagePalette.isDark ? 'white' : 'black'}
      >
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          <View
            style={[
              styles.heroIconWrap,
              {
                borderColor: pagePalette.isDark
                  ? 'rgba(255, 255, 255, 0.14)'
                  : 'rgba(0, 0, 0, 0.08)',
              },
            ]}
          >
            <Image
              source={activeOption.preview}
              style={styles.heroIcon}
              resizeMode="cover"
            />
          </View>
          <Text
            style={[styles.previewTitle, { color: pagePalette.textPrimary }]}
          >
            Flowly · {activeOption.title}
          </Text>
          <Text
            style={[
              styles.previewSubtitle,
              { color: pagePalette.textSecondary },
            ]}
          >
            {activeOption.subtitle}
          </Text>
        </View>

        <View
          style={[
            styles.listCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          {APP_ICON_OPTIONS.map((option, index) => {
            const isSelected = iconId === option.id;
            const isLoadingRow = isChanging && pendingId === option.id;
            const isLast = index === APP_ICON_OPTIONS.length - 1;

            return (
              <TouchableOpacity
                key={option.id}
                activeOpacity={0.75}
                disabled={isChanging}
                onPress={() => handleSelect(option.id)}
                accessibilityRole="radio"
                accessibilityState={{
                  selected: isSelected,
                  disabled: isChanging,
                }}
                accessibilityLabel={option.title}
                style={[
                  styles.row,
                  !isLast && styles.rowDivider,
                  !isLast && { borderBottomColor: colors.divider },
                ]}
              >
                <View
                  style={[
                    styles.rowIconWrap,
                    {
                      borderColor: pagePalette.isDark
                        ? 'rgba(255, 255, 255, 0.14)'
                        : 'rgba(0, 0, 0, 0.08)',
                    },
                  ]}
                >
                  <Image
                    source={option.preview}
                    style={styles.rowIcon}
                    resizeMode="cover"
                  />
                </View>

                <View style={styles.textBlock}>
                  <Text
                    style={[styles.title, { color: pagePalette.textPrimary }]}
                    numberOfLines={1}
                  >
                    {option.title}
                  </Text>
                  <Text
                    style={[
                      styles.subtitle,
                      { color: pagePalette.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {option.subtitle}
                  </Text>
                </View>

                <View style={styles.checkmarkSlot}>
                  {isLoadingRow ? (
                    <ActivityIndicator
                      size="small"
                      color={pagePalette.textPrimary}
                    />
                  ) : isSelected ? (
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

        {!nativeAvailable ? (
          <Text
            style={[styles.footnote, { color: pagePalette.textSecondary }]}
          >
            Для смены значка на экране «Домой» требуется пересборка нативной
            версии приложения.
          </Text>
        ) : null}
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
    gap: 16,
  },
  previewCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  heroIconWrap: {
    width: 84,
    height: 84,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: 14,
  },
  heroIcon: {
    width: '100%',
    height: '100%',
  },
  previewTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.41,
  },
  previewSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.08,
    marginTop: 4,
    textAlign: 'center',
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
    paddingVertical: 12,
    gap: 14,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexShrink: 0,
  },
  rowIcon: {
    width: '100%',
    height: '100%',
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
  footnote: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 8,
    textAlign: 'center',
  },
});

export default AppIconSettingsScreen;

