import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Constants from 'expo-constants';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ProfileIcon } from './components/ProfileIcon';
import { pickAndCompressAvatar } from './services/media/imageService';
import { getUserFacingErrorMessage } from './services/http';
import {
  DynamicIslandAvatarOverlay,
  computeDynamicIslandAvatarFrame,
  computeDynamicIslandMetrics,
  resolveDynamicIslandSnapTarget,
} from '@/features/profile';
import {
  getAppVersionLabel,
  SUPPORT_EMAIL,
} from '@/shared/legal/legalDocuments';
import {
  APP_FONT_FAMILY,
  THEME_PREFERENCE_LABELS,
  usePagePalette,
  useThemeColors,
  useThemePreference,
} from '@/shared/theme';
import { getIsOnline, useOutboxStore } from './core/offline';
import { useAvatar } from './avatar/AvatarContext';
import { useMainCurrency } from './currency/CurrencyContext';
import { useAuth } from './auth/AuthContext';
import { useTabScrollToTop } from '@/shared/hooks/useTabScrollToTop';

const NAV_ROW_HEIGHT = 44;
const NAME_ROW_HEIGHT = 28;
const NAME_MARGIN_TOP = 14;
const EMAIL_ROW_HEIGHT = 19;
const EMAIL_MARGIN_TOP = 4;
const COLLAPSED_NAME_SCALE = 17 / 22;
const SF_PRO_FONT = APP_FONT_FAMILY;

const ProfileScreen = () => {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { preference: themePreference } = useThemePreference();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { avatarUri, avatarSource, setAvatar, resetAvatar } = useAvatar();
  const { mainCurrency } = useMainCurrency();
  const { user, logout, logoutAll, verifySession } = useAuth();

  useFocusEffect(
    useCallback(() => {
      verifySession(false).catch(() => {});
    }, [verifySession]),
  );
  const [logoutAllLoading, setLogoutAllLoading] = useState(false);
  const liquidGlassEnabled = useMemo(
    () => Platform.OS === 'ios' && isLiquidGlassAvailable(),
    [],
  );

  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scrollY = useSharedValue(0);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMomentumRef = useRef(false);
  const hasSnappedForGestureRef = useRef(false);

  const islandMetrics = useMemo(
    () => computeDynamicIslandMetrics(insets.top, Platform.OS === 'ios'),
    [insets.top],
  );

  const collapseDistance = islandMetrics.collapseDistance;
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const headerFeatherHeight = headerHeight + 22;
  const nameCollapsedTop = insets.top + (NAV_ROW_HEIGHT - NAME_ROW_HEIGHT) / 2;

  const clearPendingSnap = useCallback(() => {
    if (snapTimerRef.current) {
      clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  useTabScrollToTop(scrollRef, clearPendingSnap);

  useEffect(() => {
    return () => {
      clearPendingSnap();
    };
  }, [clearPendingSnap]);

  const performSnapOnce = useCallback(
    (y: number, velocityY: number) => {
      if (hasSnappedForGestureRef.current) return;
      const targetY = resolveDynamicIslandSnapTarget(
        y,
        velocityY,
        collapseDistance,
      );
      if (targetY !== null) {
        hasSnappedForGestureRef.current = true;
        scrollRef.current?.scrollTo({ y: targetY, animated: true });
      }
    },
    [collapseDistance],
  );

  const handleBeginDragJS = useCallback(() => {
    clearPendingSnap();
    isMomentumRef.current = false;
    hasSnappedForGestureRef.current = false;
  }, [clearPendingSnap]);

  const handleEndDragJS = useCallback(
    (y: number, velocityY: number) => {
      clearPendingSnap();
      // Wait briefly to see if iOS starts a momentum deceleration phase;
      // if no momentum starts (user held still and lifted finger), snap once.
      snapTimerRef.current = setTimeout(() => {
        snapTimerRef.current = null;
        if (!isMomentumRef.current) {
          performSnapOnce(y, velocityY);
        }
      }, 60);
    },
    [clearPendingSnap, performSnapOnce],
  );

  const handleMomentumBeginJS = useCallback(() => {
    isMomentumRef.current = true;
    clearPendingSnap();
  }, [clearPendingSnap]);

  const handleMomentumEndJS = useCallback(
    (y: number) => {
      isMomentumRef.current = false;
      clearPendingSnap();
      performSnapOnce(y, 0);
    },
    [clearPendingSnap, performSnapOnce],
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      scrollY.value = event.contentOffset.y;
    },
    onBeginDrag: () => {
      scheduleOnRN(handleBeginDragJS);
    },
    onEndDrag: event => {
      scheduleOnRN(
        handleEndDragJS,
        event.contentOffset.y,
        event.velocity?.y ?? 0,
      );
    },
    onMomentumBegin: () => {
      scheduleOnRN(handleMomentumBeginJS);
    },
    onMomentumEnd: event => {
      scheduleOnRN(handleMomentumEndJS, event.contentOffset.y);
    },
  });

  // On pull-down (y < 0), keep the avatar stationary while Name + email scroll 1:1 with the blocks.
  // On upward scroll (y >= 0), keep them attached below the rising avatar and pin in the nav bar center.
  const morphingIdentityAnimatedStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    if (y < 0) {
      const restTop =
        islandMetrics.avatarRestCenterY +
        islandMetrics.avatarRestRadius +
        NAME_MARGIN_TOP;
      return {
        transform: [{ translateY: restTop - y }, { scale: 1 }],
      };
    }
    const frame = computeDynamicIslandAvatarFrame(y, islandMetrics);
    const attachedTop =
      frame.avatarCenterY + frame.avatarRadius + NAME_MARGIN_TOP - frame.progress * 8;
    const topY = Math.max(nameCollapsedTop, attachedTop);
    const scale = interpolate(
      y,
      [0, collapseDistance],
      [1, COLLAPSED_NAME_SCALE],
      Extrapolation.CLAMP,
    );
    return {
      transform: [{ translateY: topY }, { scale }],
    };
  });

  const emailAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [collapseDistance * 0.28, collapseDistance * 0.72],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  const headerBackdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [collapseDistance * 0.66, collapseDistance],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));

  const handleRemoveAvatar = useCallback(async () => {
    try {
      await resetAvatar();
    } catch (err: unknown) {
      Alert.alert(
        'Аватар',
        getUserFacingErrorMessage(err, 'Не удалось удалить аватар. Попробуйте снова.'),
      );
    }
  }, [resetAvatar]);

  const handlePickAvatar = useCallback(
    async (source: 'library' | 'camera') => {
      try {
        const picked = await pickAndCompressAvatar(source);
        if (picked.status === 'denied') {
          Alert.alert(
            'Нет доступа',
            source === 'camera'
              ? 'Разрешите доступ к камере, чтобы сделать снимок.'
              : 'Разрешите доступ к фото, чтобы выбрать аватар.',
          );
          return;
        }
        if (picked.status === 'ready') {
          await setAvatar(picked.uri);
        }
      } catch (err: unknown) {
        Alert.alert(
          'Аватар',
          getUserFacingErrorMessage(err, 'Не удалось загрузить изображение. Попробуйте снова.'),
        );
      }
    },
    [setAvatar],
  );

  const openAvatarAlert = useCallback(() => {
    const buttons: Array<{
      text: string;
      onPress?: () => void;
      style?: 'default' | 'cancel' | 'destructive';
    }> = [
      { text: 'Сделать снимок', onPress: () => void handlePickAvatar('camera') },
      { text: 'Выбрать фотографию', onPress: () => void handlePickAvatar('library') },
    ];
    if (avatarUri) {
      buttons.push({
        text: 'Удалить фото',
        onPress: () => void handleRemoveAvatar(),
        style: 'destructive',
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert('Аватар', 'Выберите действие', buttons);
  }, [avatarUri, handlePickAvatar, handleRemoveAvatar]);

  const performLogout = useCallback(async () => {
    await logout();
    router.replace('/(auth)/welcome');
  }, [logout, router]);

  const appVersionLabel = useMemo(
    () =>
      getAppVersionLabel(
        Constants.expoConfig?.version,
        Constants.nativeBuildVersion,
      ),
    [],
  );

  const handleOpenSupport = useCallback(async () => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=Flowly%20Support`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Поддержка', `Напишите нам на ${SUPPORT_EMAIL}`, undefined, {
        userInterfaceStyle: colors.isDark ? 'dark' : 'light',
      });
    }
  }, [colors.isDark]);

  const handleLogout = useCallback(() => {
    const pendingCount = useOutboxStore.getState().items.length;
    const message =
      pendingCount > 0
        ? `Есть несинхронизированные изменения (${pendingCount}). При выходе они будут удалены с устройства. Продолжить?`
        : 'Вы действительно хотите выйти?';
    Alert.alert('Выход из аккаунта', message, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Выйти',
        style: 'destructive',
        onPress: () => {
          performLogout().catch(() => {});
        },
      },
    ]);
  }, [performLogout]);

  const handleLogoutAllPress = useCallback(() => {
    if (!getIsOnline()) {
      Alert.alert(
        'Нет подключения к интернету',
        'Завершение сессий на всех устройствах доступно только при подключении к интернету.',
      );
      return;
    }
    const pendingCount = useOutboxStore.getState().items.length;
    const message =
      pendingCount > 0
        ? `Есть несинхронизированные изменения (${pendingCount}). При выходе они будут удалены с устройства. Все активные сессии Flowly будут завершены. Продолжить?`
        : 'Все активные сессии Flowly, включая текущее устройство, будут немедленно завершены. Потребуется войти заново.';
    Alert.alert('Выйти на всех устройствах', message, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Выйти везде',
        style: 'destructive',
        onPress: () => {
          setLogoutAllLoading(true);
          logoutAll()
            .then(() => {
              router.replace('/(auth)/welcome');
            })
            .catch(() => {
              router.replace('/(auth)/welcome');
            })
            .finally(() => {
              setLogoutAllLoading(false);
            });
        },
      },
    ]);
  }, [logoutAll, router]);

  const sectionCardStyle = {
    backgroundColor: pagePalette.block,
    borderColor: pagePalette.blockBorder,
    shadowOpacity: colors.isDark ? 0 : 0.04,
    elevation: colors.isDark ? 0 : 2,
  };

  const headerVeilColors = useMemo<[string, string, string, string]>(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.94)',
            'rgba(0, 0, 0, 0.78)',
            'rgba(0, 0, 0, 0.28)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.94)',
            'rgba(245, 246, 250, 0.78)',
            'rgba(245, 246, 250, 0.28)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const iconTint = colors.isDark ? '#FFFFFF' : '#000000';
  const logoutColor = colors.danger;
  const displayEmail = user?.email || 'Аккаунт не загружен';
  const displayName =
    user?.fullName?.trim() || (user?.email ? user.email.split('@')[0] : 'Профиль');

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      <Animated.ScrollView
        ref={scrollRef}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        alwaysBounceVertical
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: islandMetrics.avatarRestTop,
            paddingBottom:
              Platform.OS === 'ios' ? Math.max(insets.bottom + 110, 132) : 28,
            minHeight: windowHeight + collapseDistance,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          {/* Interactive circular hit target aligned directly under the Skia circular avatar */}
          <TouchableOpacity
            style={[
              styles.avatarHitTarget,
              {
                width: islandMetrics.avatarRestSize,
                height: islandMetrics.avatarRestSize,
                borderRadius: islandMetrics.avatarRestRadius,
              },
            ]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Изменить аватар"
            onPress={openAvatarAlert}
          />

          {/* Vertical spacer matching the attached name + email overlay */}
          <View style={styles.heroIdentitySpacer} />
        </View>

        <View style={[styles.listSection, sectionCardStyle]}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/currency-list')}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon name="currency-exchange" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: colors.textMain }]}>
              Основная валюта
            </Text>
            <Text style={[styles.rowValue, { color: pagePalette.textSecondary }]}>
              {mainCurrency?.toUpperCase()}
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/edit-profile')}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon name="user" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: colors.textMain }]}>
              Личная информация
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/security')}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon name="shield" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: colors.textMain }]}>
              Вход и безопасность
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/statement-import')}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon name="cloud-download" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: colors.textMain }]}>
              Импорт выписки
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.listSection, sectionCardStyle]}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/theme')}
            activeOpacity={0.75}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon name="color-palette" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: pagePalette.textPrimary }]}>
              Тема
            </Text>
            <Text style={[styles.rowValue, { color: pagePalette.textSecondary }]}>
              {THEME_PREFERENCE_LABELS[themePreference]}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.listSection, sectionCardStyle]}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/privacy-policy')}
            activeOpacity={0.75}
          >
            <View style={styles.iconSlot}>
              <Ionicons
                name="document-text-outline"
                size={22}
                color={iconTint}
              />
            </View>
            <Text style={[styles.rowText, { color: pagePalette.textPrimary }]}>
              Политика конфиденциальности
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/terms-of-service')}
            activeOpacity={0.75}
          >
            <View style={styles.iconSlot}>
              <Ionicons
                name="shield-checkmark-outline"
                size={22}
                color={iconTint}
              />
            </View>
            <Text style={[styles.rowText, { color: pagePalette.textPrimary }]}>
              Условия использования
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => void handleOpenSupport()}
            activeOpacity={0.75}
          >
            <View style={styles.iconSlot}>
              <Ionicons name="mail-outline" size={22} color={iconTint} />
            </View>
            <Text style={[styles.rowText, { color: pagePalette.textPrimary }]}>
              Поддержка
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.listSection, sectionCardStyle]}>
          <TouchableOpacity
            style={styles.row}
            onPress={handleLogout}
            activeOpacity={0.75}
          >
            <View style={styles.iconSlot}>
              <ProfileIcon
                name="exit-alt"
                size={22}
                color={logoutColor}
              />
            </View>
            <Text style={[styles.rowText, { color: logoutColor }]}>
              Выйти
            </Text>
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <TouchableOpacity
            style={styles.row}
            onPress={handleLogoutAllPress}
            disabled={logoutAllLoading}
            activeOpacity={0.75}
          >
            <MaterialIcons
              name="phonelink-off"
              size={22}
              color={logoutColor}
              style={styles.vectorIcon}
            />
            <Text style={[styles.rowText, { color: logoutColor }]}>
              Выйти на всех устройствах
            </Text>
            {logoutAllLoading ? (
              <ActivityIndicator size="small" color={pagePalette.textSecondary} />
            ) : null}
          </TouchableOpacity>
        </View>

        <Text style={[styles.versionFooter, { color: pagePalette.textSecondary }]}>
          {`Flowly · ${appVersionLabel}`}
        </Text>
      </Animated.ScrollView>

      {/* Soft top header blur backdrop appearing when scrolled into collapsed state */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.headerBackdrop,
          { height: headerFeatherHeight },
          headerBackdropAnimatedStyle,
        ]}
      >
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={36}
            tint={colors.isDark ? 'dark' : 'default'}
            style={[styles.blurFill, { height: headerHeight }]}
          />
        ) : null}
        <LinearGradient
          colors={headerVeilColors}
          locations={[0, 0.55, 0.82, 1]}
          style={[styles.blurFill, { height: headerFeatherHeight }]}
        />
      </Animated.View>

      {/* Name + email anchored directly to the avatar block, morphing smoothly into the centered header title */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.morphingIdentityContainer,
          morphingIdentityAnimatedStyle,
        ]}
      >
        <Text
          style={[styles.userName, { color: pagePalette.textPrimary }]}
          numberOfLines={1}
        >
          {displayName}
        </Text>
        <Animated.Text
          style={[
            styles.userEmail,
            { color: pagePalette.textSecondary },
            emailAnimatedStyle,
          ]}
          numberOfLines={1}
        >
          {displayEmail}
        </Animated.Text>
      </Animated.View>

      {/* Top-right action button rendered below the Dynamic Island avatar layer */}
      <View
        pointerEvents="box-none"
        style={[styles.headerActionWrap, { top: insets.top + 2 }]}
      >
        <Pressable
          onPress={openAvatarAlert}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Действия профиля"
          style={({ pressed }) => [
            styles.headerActionOuter,
            !liquidGlassEnabled && pressed && styles.headerActionPressed,
          ]}
        >
          {liquidGlassEnabled ? (
            <GlassView
              key={colors.isDark ? 'profile-more-dark' : 'profile-more-light'}
              glassEffectStyle="regular"
              colorScheme={colors.isDark ? 'dark' : 'light'}
              isInteractive
              style={styles.headerActionCircle}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={colors.textMain}
              />
            </GlassView>
          ) : (
            <View
              style={[
                styles.headerActionCircle,
                styles.headerActionFallback,
                {
                  backgroundColor: pagePalette.block,
                  borderColor: pagePalette.blockBorder,
                },
              ]}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={colors.textMain}
              />
            </View>
          )}
        </Pressable>
      </View>

      {/* Skia circular avatar with liquid metaball absorption into Dynamic Island or top screen edge */}
      <DynamicIslandAvatarOverlay
        scrollY={scrollY}
        avatarSource={avatarSource}
        metrics={islandMetrics}
        fallbackBgColor={colors.iconSurface}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  hero: {
    alignItems: 'center',
  },
  avatarHitTarget: {
    backgroundColor: 'transparent',
  },
  heroIdentitySpacer: {
    marginTop: NAME_MARGIN_TOP,
    height: NAME_ROW_HEIGHT + EMAIL_MARGIN_TOP + EMAIL_ROW_HEIGHT,
  },
  morphingIdentityContainer: {
    position: 'absolute',
    top: 0,
    left: 64,
    right: 64,
    height: NAME_ROW_HEIGHT,
    zIndex: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  userName: {
    fontFamily: SF_PRO_FONT,
    fontSize: 22,
    lineHeight: NAME_ROW_HEIGHT,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  userEmail: {
    position: 'absolute',
    top: NAME_ROW_HEIGHT + EMAIL_MARGIN_TOP,
    fontFamily: SF_PRO_FONT,
    fontSize: 14,
    lineHeight: EMAIL_ROW_HEIGHT,
    letterSpacing: -0.15,
    textAlign: 'center',
  },
  headerBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  headerActionWrap: {
    position: 'absolute',
    right: 16,
    zIndex: 18,
  },
  headerActionOuter: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  headerActionPressed: {
    opacity: 0.72,
  },
  headerActionCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionFallback: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  blurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  listSection: {
    marginTop: 24,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 56,
    marginRight: 16,
  },
  vectorIcon: {
    width: 34,
    textAlign: 'center',
  },
  iconSlot: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    fontFamily: SF_PRO_FONT,
    fontSize: 17,
    marginLeft: 6,
    fontWeight: '400',
    letterSpacing: -0.31,
  },
  rowValue: {
    fontFamily: SF_PRO_FONT,
    marginLeft: 'auto',
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: -0.31,
  },
  versionFooter: {
    fontFamily: SF_PRO_FONT,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 22,
    marginBottom: 8,
    opacity: 0.75,
  },
});

export default ProfileScreen;
