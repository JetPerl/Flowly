import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ComponentRef,
  type RefObject,
} from 'react';
import {
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import type { SearchBarCommands } from 'react-native-screens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/auth/AuthContext';
import { useAvatar } from '@/avatar/AvatarContext';
import { buildUserInitials } from '@/features/security/lockScreenHelpers';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  useThemeColors,
} from '@/shared/theme';

export const MAIN_HEADER_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
export const MAIN_SEARCH_ACTIVE_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
export const MAIN_HEADER_TOP_PADDING = 0;
export const MAIN_HEADER_BOTTOM_PADDING = 8;

type StackScreenOptions = NonNullable<
  ComponentProps<typeof Stack.Screen>['options']
>;

type MainHeaderBarProps = {
  searchBarRef: RefObject<SearchBarCommands | null>;
  isSearchActive?: boolean;
  searchQuery?: string;
  onChangeSearchQuery: (query: string) => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onSearchBlur: () => void;
  onSearchSubmit: () => void;
  onOpenProfile: () => void;
  onImportStatement: () => void;
  onOpenScreenSettings: () => void;
};

export const MainHeaderBar: React.FC<MainHeaderBarProps> = React.memo(
  function MainHeaderBar({
    searchBarRef,
    isSearchActive = false,
    searchQuery = '',
    onChangeSearchQuery,
    onOpenSearch,
    onCloseSearch,
    onSearchBlur,
    onSearchSubmit,
    onOpenProfile,
    onImportStatement,
    onOpenScreenSettings,
  }) {
    const colors = useThemeColors();
    const insets = useStableSafeAreaInsets();
    const { user } = useAuth();
    const { avatarUri } = useAvatar();
    const avatarInitials = useMemo(() => buildUserInitials(user), [user]);
    const androidInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

    useEffect(() => {
      if (Platform.OS === 'ios' || !isSearchActive) return;
      const frameId = requestAnimationFrame(() => {
        androidInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frameId);
    }, [isSearchActive]);

    const controlFg = colors.isDark ? '#FFFFFF' : '#000000';
    const androidControlBg = colors.isDark
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.78)';
    const androidSearchPillBg = colors.isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(255, 255, 255, 0.92)';
    const androidSearchHint = colors.isDark
      ? 'rgba(255, 255, 255, 0.6)'
      : 'rgba(0, 0, 0, 0.5)';

    const avatarInner = useMemo(
      () =>
        avatarUri ? (
          <View style={styles.avatarImageClip}>
            <LinearGradient
              colors={
                colors.isDark ? ['#525866', '#3A3F4B'] : ['#A3AAB8', '#868E9E']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {avatarInitials ? (
              <Text
                style={[
                  styles.avatarFallbackInitials,
                  avatarInitials.length > 1
                    ? styles.avatarInitialsMulti
                    : undefined,
                ]}
              >
                {avatarInitials}
              </Text>
            ) : (
              <Ionicons name="person" size={18} color="#FFFFFF" />
            )}
            <Image
              source={{ uri: avatarUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          </View>
        ) : avatarInitials ? (
          <Text
            style={[
              styles.avatarInitials,
              { color: controlFg },
              avatarInitials.length > 1
                ? styles.avatarInitialsMulti
                : undefined,
            ]}
          >
            {avatarInitials}
          </Text>
        ) : (
          <Ionicons name="person" size={19} color={controlFg} />
        ),
      [avatarInitials, avatarUri, colors.isDark, controlFg],
    );

    const handleAndroidMorePress = useCallback(() => {
      Alert.alert(
        'Действия',
        undefined,
        [
          { text: 'Импорт выписки', onPress: onImportStatement },
          { text: 'Параметры экрана', onPress: onOpenScreenSettings },
          { text: 'Отмена', style: 'cancel' },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    }, [colors.isDark, onImportStatement, onOpenScreenSettings]);

    const handleAndroidCloseSearch = useCallback(() => {
      Keyboard.dismiss();
      onCloseSearch();
    }, [onCloseSearch]);

    const handleAndroidClearSearch = useCallback(() => {
      onChangeSearchQuery('');
      androidInputRef.current?.focus();
    }, [onChangeSearchQuery]);

    const headerOptions = useMemo<StackScreenOptions>(() => {
      if (Platform.OS !== 'ios') {
        return {
          headerShown: false,
        };
      }

      const baseOptions: StackScreenOptions = {
        headerShown: true,
        headerTransparent: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: 'transparent' },
        headerTitle: '',
        headerTintColor: controlFg,
        headerUserInterfaceStyle: colors.isDark ? 'dark' : 'light',
      };

      return {
        ...baseOptions,
        scrollEdgeEffects: { top: 'soft' },
        unstable_headerLeftItems: () => [
          {
            type: 'custom',
            element: (
              <Pressable
                onPress={onOpenProfile}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Профиль"
                style={styles.iosAvatarButton}
              >
                {avatarInner}
              </Pressable>
            ),
            hidesSharedBackground: false,
          },
        ],
        unstable_headerRightItems: () => [
          {
            type: 'menu',
            label: 'Ещё',
            icon: {
              type: 'sfSymbol',
              name: 'ellipsis',
            },
            menu: {
              multiselectable: true,
              items: [
                {
                  type: 'action',
                  label: 'Импорт выписки',
                  icon: {
                    type: 'sfSymbol',
                    name: 'square.and.arrow.down',
                  },
                  onPress: onImportStatement,
                },
                {
                  type: 'action',
                  label: 'Параметры экрана',
                  icon: {
                    type: 'sfSymbol',
                    name: 'slider.horizontal.3',
                  },
                  onPress: onOpenScreenSettings,
                },
              ],
            },
          },
        ],
        headerSearchBarOptions: {
          ref: searchBarRef,
          placeholder: 'Поиск',
          placement: 'integratedButton',
          allowToolbarIntegration: false,
          hideWhenScrolling: false,
          hideNavigationBar: false,
          obscureBackground: false,
          textColor: controlFg,
          tintColor: controlFg,
          onFocus: onOpenSearch,
          onBlur: onSearchBlur,
          onCancelButtonPress: onCloseSearch,
          onSearchButtonPress: onSearchSubmit,
          onChangeText: event => onChangeSearchQuery(event.nativeEvent.text),
        },
      };
    }, [
      avatarInner,
      colors.isDark,
      controlFg,
      onChangeSearchQuery,
      onCloseSearch,
      onImportStatement,
      onOpenProfile,
      onOpenScreenSettings,
      onOpenSearch,
      onSearchBlur,
      onSearchSubmit,
      searchBarRef,
    ]);

    if (Platform.OS === 'ios') {
      return <Stack.Screen options={headerOptions} />;
    }

    return (
      <>
        <Stack.Screen options={headerOptions} />
        <View
          pointerEvents="box-none"
          style={[
            styles.androidHeaderBar,
            { top: insets.top, height: MAIN_HEADER_ROW_HEIGHT },
          ]}
        >
          {isSearchActive ? (
            <View style={styles.androidSearchRow}>
              <View
                style={[
                  styles.androidSearchPill,
                  { backgroundColor: androidSearchPillBg },
                ]}
              >
                <Ionicons name="search" size={18} color={androidSearchHint} />
                <TextInput
                  ref={androidInputRef}
                  value={searchQuery}
                  onChangeText={onChangeSearchQuery}
                  placeholder="Поиск"
                  placeholderTextColor={androidSearchHint}
                  returnKeyType="search"
                  onSubmitEditing={onSearchSubmit}
                  style={[styles.androidSearchInput, { color: controlFg }]}
                />
                {searchQuery.length > 0 ? (
                  <Pressable
                    onPress={handleAndroidClearSearch}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Очистить поиск"
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={androidSearchHint}
                    />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                onPress={handleAndroidCloseSearch}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Закрыть поиск"
                style={({ pressed }) => [
                  styles.androidCircleButton,
                  styles.androidSearchCloseBtn,
                  { backgroundColor: androidControlBg },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="close" size={20} color={controlFg} />
              </Pressable>
            </View>
          ) : (
            <>
              <Pressable
                onPress={onOpenProfile}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Профиль"
                style={({ pressed }) => [
                  styles.androidCircleButton,
                  { backgroundColor: androidControlBg },
                  pressed && styles.pressed,
                ]}
              >
                {avatarInner}
              </Pressable>

              <View style={styles.androidRightActions}>
                <Pressable
                  onPress={handleAndroidMorePress}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Ещё"
                  style={({ pressed }) => [
                    styles.androidCircleButton,
                    { backgroundColor: androidControlBg },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={20}
                    color={controlFg}
                  />
                </Pressable>
                <Pressable
                  onPress={onOpenSearch}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Поиск"
                  style={({ pressed }) => [
                    styles.androidCircleButton,
                    { backgroundColor: androidControlBg },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="search" size={20} color={controlFg} />
                </Pressable>
              </View>
            </>
          )}
        </View>
      </>
    );
  },
);

const styles = StyleSheet.create({
  iosAvatarButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  androidHeaderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 30,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  androidRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  androidCircleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  androidSearchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  androidSearchPill: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  androidSearchInput: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    paddingVertical: 0,
    includeFontPadding: false,
  },
  androidSearchCloseBtn: {
    marginLeft: 10,
  },
  avatarImageClip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '700',
    includeFontPadding: false,
  },
  avatarFallbackInitials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  avatarInitialsMulti: {
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  pressed: {
    opacity: 0.72,
  },
});

export default MainHeaderBar;
