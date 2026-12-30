import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Button as SwiftUIButton, Capsule, Host, Menu } from '@expo/ui/swift-ui';
import { contentShape, frame, opacity, shapes } from '@expo/ui/swift-ui/modifiers';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { buildAuthorizedImageSource, cacheRemoteMedia } from '@/core/offline';
import { getAuthToken } from '@/services/http/tokenStore';
import { previewPhotoNatively } from '@/services/media/photoPreview';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';

const ACTION_PRESS_IN_SPRING = { damping: 16, stiffness: 360, mass: 0.55 };
const ACTION_PRESS_OUT_SPRING = { damping: 15, stiffness: 280, mass: 0.6 };

const ActionPillButton = memo(function ActionPillButtonInner({
  label,
  icon,
  textColor,
  backgroundColor,
  pressShadeBg,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  textColor: string;
  backgroundColor: string;
  pressShadeBg: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const press = useSharedValue(0);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    press.value = withSpring(1, ACTION_PRESS_IN_SPRING);
  }, [disabled, press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, ACTION_PRESS_OUT_SPRING);
  }, [press]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.04]) }],
  }));

  const shadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: press.value,
  }));

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.actionPillOuter}
    >
      <Animated.View
        style={[
          styles.operationActionPill,
          { backgroundColor },
          pillAnimatedStyle,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.actionPillShade,
            { backgroundColor: pressShadeBg },
            shadeAnimatedStyle,
          ]}
        />
        <View style={styles.operationActionIconElement}>{icon}</View>
        <Text
          style={[styles.operationActionText, { color: textColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

const PhotoMenuActionPill = memo(function PhotoMenuActionPillInner({
  icon,
  textColor,
  backgroundColor,
  pressShadeBg,
  isDark,
  hasPhoto,
  onTakePhoto,
  onPickPhoto,
  onRemovePhoto,
}: {
  icon: React.ReactNode;
  textColor: string;
  backgroundColor: string;
  pressShadeBg: string;
  isDark: boolean;
  hasPhoto: boolean;
  onTakePhoto: () => void;
  onPickPhoto: () => void;
  onRemovePhoto?: () => void;
}) {
  const press = useSharedValue(0);

  const handleAndroidPress = useCallback(() => {
    const buttons: Array<{
      text: string;
      onPress?: () => void;
      style?: 'default' | 'cancel' | 'destructive';
    }> = [
      { text: 'Сделать снимок', onPress: onTakePhoto },
      { text: 'Выбрать фотографию', onPress: onPickPhoto },
    ];
    if (hasPhoto && onRemovePhoto) {
      buttons.push({
        text: 'Удалить фото',
        style: 'destructive',
        onPress: onRemovePhoto,
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert('Фото', 'Выберите источник изображения', buttons);
  }, [hasPhoto, onPickPhoto, onRemovePhoto, onTakePhoto]);

  const handlePressIn = useCallback(() => {
    press.value = withSpring(1, ACTION_PRESS_IN_SPRING);
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, ACTION_PRESS_OUT_SPRING);
  }, [press]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.04]) }],
  }));

  const shadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: press.value,
  }));

  if (Platform.OS !== 'ios') {
    return (
      <ActionPillButton
        label="Фото"
        icon={icon}
        textColor={textColor}
        backgroundColor={backgroundColor}
        pressShadeBg={pressShadeBg}
        disabled={false}
        onPress={handleAndroidPress}
      />
    );
  }

  return (
    <View
      style={styles.actionPillOuter}
      onTouchStart={handlePressIn}
      onTouchEnd={handlePressOut}
      onTouchCancel={handlePressOut}
    >
      <Animated.View
        style={[
          styles.operationActionPill,
          { backgroundColor },
          pillAnimatedStyle,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.actionPillShade,
            { backgroundColor: pressShadeBg },
            shadeAnimatedStyle,
          ]}
        />
        <View style={styles.operationActionIconElement}>{icon}</View>
        <Text
          style={[styles.operationActionText, { color: textColor }]}
          numberOfLines={1}
        >
          Фото
        </Text>
      </Animated.View>

      {/* Native iOS pull-down UIMenu anchored directly to the Photo pill */}
      <Host
        colorScheme={isDark ? 'dark' : 'light'}
        ignoreSafeArea="all"
        style={StyleSheet.absoluteFill}
      >
        <Menu
          label={
            <Capsule
              modifiers={[
                frame({ maxWidth: Infinity, maxHeight: Infinity }),
                opacity(0.01),
                contentShape(shapes.capsule()),
              ]}
            />
          }
        >
          <SwiftUIButton
            label="Сделать снимок"
            systemImage="camera.fill"
            onPress={onTakePhoto}
          />
          <SwiftUIButton
            label="Выбрать фотографию"
            systemImage="photo.fill"
            onPress={onPickPhoto}
          />
          {hasPhoto && onRemovePhoto ? (
            <SwiftUIButton
              label="Удалить фото"
              systemImage="trash"
              role="destructive"
              onPress={onRemovePhoto}
            />
          ) : null}
        </Menu>
      </Host>
    </View>
  );
});

function useLiquidGlassEnabled() {
  return useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);
}

export interface SaveOperationButtonProps {
  isSaving: boolean;
  isDeleting: boolean;
  disabled?: boolean;
  onSave: () => void;
}

export function SaveOperationButton({
  isSaving,
  isDeleting,
  disabled = false,
  onSave,
}: SaveOperationButtonProps) {
  const colors = useThemeColors();
  const liquidGlassEnabled = useLiquidGlassEnabled();
  const busy = isSaving || isDeleting;
  const isDisabled = busy || disabled;
  const showDisabledAppearance = disabled && !busy;
  const buttonBg = showDisabledAppearance
    ? colors.isDark
      ? '#828283'
      : '#888888'
    : colors.isDark
      ? '#FFFFFF'
      : '#000000';
  const buttonTextColor = showDisabledAppearance
    ? colors.isDark
      ? '#17181B'
      : '#FBFBFB'
    : colors.isDark
      ? '#121417'
      : '#FFFFFF';
  const glassColorScheme = colors.isDark ? 'light' : 'dark';
  const label = isSaving
    ? 'Сохраняем...'
    : isDeleting
      ? 'Удаляем...'
      : 'Сохранить операцию';

  return (
    <Pressable
      onPress={onSave}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel="Сохранить операцию"
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [
        styles.primaryButtonOuter,
        busy && styles.buttonBusy,
        !liquidGlassEnabled && pressed && !isDisabled && styles.pressedFallback,
      ]}
    >
      {liquidGlassEnabled ? (
        <GlassView
          key={colors.isDark ? 'save-glass-dark' : 'save-glass-light'}
          glassEffectStyle="regular"
          tintColor={buttonBg}
          colorScheme={glassColorScheme}
          isInteractive={!isDisabled}
          style={styles.operationPrimaryGlass}
        >
          <View
            style={[
              styles.operationPrimarySolidFill,
              { backgroundColor: buttonBg },
            ]}
          >
            <Text
              style={[
                styles.operationPrimaryButtonText,
                { color: buttonTextColor },
              ]}
            >
              {label}
            </Text>
          </View>
        </GlassView>
      ) : (
        <View
          style={[
            styles.operationPrimaryGlass,
            styles.operationPrimarySolidFill,
            { backgroundColor: buttonBg },
          ]}
        >
          <Text
            style={[
              styles.operationPrimaryButtonText,
              { color: buttonTextColor },
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export interface TransactionActionsSectionProps {
  isSaving: boolean;
  isDeleting: boolean;
  isPinned: boolean;
  canModifyExisting: boolean;
  resolvedPhotoUri: string | null;
  onDuplicate: () => void;
  onTogglePinned: () => void;
  onTakePhoto: () => void;
  onPickPhoto: () => void;
  onRemovePhoto?: () => void;
  onDelete: () => void;
}

export function TransactionActionsSection({
  isSaving,
  isDeleting,
  isPinned,
  canModifyExisting,
  resolvedPhotoUri,
  onDuplicate,
  onTogglePinned,
  onTakePhoto,
  onPickPhoto,
  onRemovePhoto,
  onDelete,
}: TransactionActionsSectionProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [photoViewerVisible, setPhotoViewerVisible] = useState(false);
  const [openingNativePreview, setOpeningNativePreview] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!resolvedPhotoUri || !/^https?:\/\//i.test(resolvedPhotoUri)) {
      return;
    }
    void getAuthToken()
      .then(token => {
        if (active) setAuthToken(token);
      })
      .catch(() => {
        if (active) setAuthToken(null);
      });
    return () => {
      active = false;
    };
  }, [resolvedPhotoUri]);

  const photoImageSource = useMemo(
    () => buildAuthorizedImageSource(resolvedPhotoUri, authToken),
    [authToken, resolvedPhotoUri],
  );

  const handleOpenPhoto = useCallback(async () => {
    if (!resolvedPhotoUri || openingNativePreview) return;
    setOpeningNativePreview(true);
    try {
      const localUri = /^https?:\/\//i.test(resolvedPhotoUri)
        ? (await cacheRemoteMedia(resolvedPhotoUri)) ?? resolvedPhotoUri
        : resolvedPhotoUri;
      const opened = await previewPhotoNatively(localUri);
      if (opened) {
        return;
      }
    } finally {
      setOpeningNativePreview(false);
    }
    setPhotoViewerVisible(true);
  }, [openingNativePreview, resolvedPhotoUri]);

  const busy = isSaving || isDeleting;
  const neutralActionColor = modalPalette.textPrimary;

  const pillBg = modalPalette.isDark ? modalPalette.blockElevated : '#E6E6E6';
  const pillBgDisabled = modalPalette.isDark ? modalPalette.block : '#EFEFEF';
  const pressShadeBg = modalPalette.isDark
    ? 'rgba(0, 0, 0, 0.22)'
    : 'rgba(0, 0, 0, 0.10)';

  const handleConfirmRemovePhoto = useCallback(() => {
    if (!onRemovePhoto) return;
    Alert.alert('Удалить фото?', 'Изображение будет откреплено от операции.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          setPhotoViewerVisible(false);
          onRemovePhoto();
        },
      },
    ]);
  }, [onRemovePhoto]);

  const isDuplicateDisabled = !canModifyExisting || busy;
  const isPinDisabled = busy;
  const isDeleteDisabled = !canModifyExisting || busy;

  const duplicateColor = isDuplicateDisabled ? colors.disabledText : neutralActionColor;
  const pinColor = isPinDisabled ? colors.disabledText : neutralActionColor;
  const deleteColor = isDeleteDisabled ? colors.disabledText : colors.danger;

  return (
    <>
      {resolvedPhotoUri ? (
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={handleOpenPhoto}
          disabled={openingNativePreview}
          accessibilityRole="button"
          accessibilityLabel="Открыть фотографию"
          style={[
            styles.photoPreviewCard,
            {
              borderColor: modalPalette.blockBorder,
              backgroundColor: modalPalette.block,
            },
          ]}
        >
          <Image
            source={photoImageSource ?? { uri: resolvedPhotoUri }}
            style={styles.photoPreviewImage}
            resizeMode="cover"
          />
          {openingNativePreview ? (
            <View style={styles.photoPreviewLoading}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          ) : null}
        </TouchableOpacity>
      ) : null}

      <View style={styles.operationActionsGrid}>
        <ActionPillButton
          label="Дублировать"
          icon={<FontAwesome6 name="copy" size={17} color={duplicateColor} />}
          textColor={duplicateColor}
          backgroundColor={isDuplicateDisabled ? pillBgDisabled : pillBg}
          pressShadeBg={pressShadeBg}
          disabled={isDuplicateDisabled}
          onPress={onDuplicate}
        />

        <ActionPillButton
          label={isPinned ? 'Открепить' : 'Закрепить'}
          icon={
            <MaterialCommunityIcons
              name={isPinned ? 'pin-off' : 'pin'}
              size={18}
              color={pinColor}
            />
          }
          textColor={pinColor}
          backgroundColor={isPinDisabled ? pillBgDisabled : pillBg}
          pressShadeBg={pressShadeBg}
          disabled={isPinDisabled}
          onPress={onTogglePinned}
        />

        <PhotoMenuActionPill
          icon={<Ionicons name="camera" size={18} color={neutralActionColor} />}
          textColor={neutralActionColor}
          backgroundColor={pillBg}
          pressShadeBg={pressShadeBg}
          isDark={modalPalette.isDark}
          hasPhoto={Boolean(resolvedPhotoUri)}
          onTakePhoto={onTakePhoto}
          onPickPhoto={onPickPhoto}
          onRemovePhoto={onRemovePhoto ? handleConfirmRemovePhoto : undefined}
        />

        <ActionPillButton
          label="Удалить"
          icon={<FontAwesome6 name="trash-alt" size={17} color={deleteColor} />}
          textColor={deleteColor}
          backgroundColor={isDeleteDisabled ? pillBgDisabled : pillBg}
          pressShadeBg={pressShadeBg}
          disabled={isDeleteDisabled}
          onPress={onDelete}
        />
      </View>

      {resolvedPhotoUri ? (
        <Modal
          visible={photoViewerVisible}
          transparent
          animationType="fade"
          presentationStyle="overFullScreen"
          statusBarTranslucent
          onRequestClose={() => setPhotoViewerVisible(false)}
        >
          <View style={styles.viewerBackdrop}>
            <StatusBar barStyle="light-content" />
            <ScrollView
              style={styles.viewerScroll}
              contentContainerStyle={styles.viewerScrollContent}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
              bouncesZoom
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Pressable
                onPress={() => setPhotoViewerVisible(false)}
                style={[
                  styles.viewerImageFrame,
                  { width: screenWidth, height: screenHeight },
                ]}
              >
                <Image
                  source={photoImageSource ?? { uri: resolvedPhotoUri }}
                  style={{ width: screenWidth, height: screenHeight * 0.82 }}
                  resizeMode="contain"
                />
              </Pressable>
            </ScrollView>

            <View
              pointerEvents="box-none"
              style={[
                styles.viewerTopBar,
                { top: Math.max(insets.top + 8, 20) },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setPhotoViewerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Закрыть просмотр фото"
                style={styles.viewerCircleBtn}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>

              {onRemovePhoto ? (
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={handleConfirmRemovePhoto}
                  accessibilityRole="button"
                  accessibilityLabel="Удалить фото"
                  style={styles.viewerCircleBtn}
                >
                  <Ionicons name="trash-outline" size={21} color="#FFFFFF" />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  primaryButtonOuter: {
    borderRadius: 27,
  },
  operationPrimaryGlass: {
    height: 54,
    borderRadius: 27,
  },
  operationPrimarySolidFill: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  buttonBusy: {
    opacity: 0.6,
  },
  pressedFallback: {
    opacity: 0.78,
  },
  operationPrimaryButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  operationActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
    justifyContent: 'space-between',
  },
  actionPillOuter: {
    width: '48.8%',
    marginBottom: 10,
    borderRadius: 22,
  },
  operationActionPill: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  actionPillShade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 22,
  },
  operationActionIconElement: {
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  operationActionText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    letterSpacing: -0.2,
  },
  photoPreviewCard: {
    marginTop: 8,
    marginBottom: 12,
    marginHorizontal: 20,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  photoPreviewImage: {
    width: '100%',
    aspectRatio: 1,
  },
  photoPreviewLoading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: '#000000',
  },
  viewerScroll: {
    flex: 1,
  },
  viewerScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImageFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerTopBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewerCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
