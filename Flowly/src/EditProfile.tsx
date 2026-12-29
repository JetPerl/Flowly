import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import DateTimePicker from '@react-native-community/datetimepicker';
import { LinearGradient } from 'expo-linear-gradient';
import { Button as SwiftUIButton, Capsule, Host, Menu } from '@expo/ui/swift-ui';
import { contentShape, frame, opacity, shapes } from '@expo/ui/swift-ui/modifiers';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSymbolicAvatarGradient } from '@/features/profile';
import { buildUserInitials } from '@/features/security/lockScreenHelpers';
import { useAuth } from './auth/AuthContext';
import { useAvatar } from './avatar/AvatarContext';
import { usePickerSessionStore } from './features/pickers/pickerSessionStore';
import { getUserFacingErrorMessage } from './services/http';
import { pickAndCompressAvatar } from './services/media/imageService';
import {
  APP_FONT_FAMILY,
  usePagePalette,
  useThemeColors,
} from './theme/useThemeColors';
import { SCREEN_HORIZONTAL_PADDING } from '@/shared/theme';
import { getModalSaveAccentColor } from '@/shared/ui';
import type { UpdateUserProfileRequest, UserGender } from '@/types/auth';

const MIN_BIRTH_DATE = new Date(Date.UTC(1900, 0, 1, 0, 0, 0));
const DEFAULT_SPINNER_COLLAPSE_HEIGHT = 262;
const RU_MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

const GENDER_LABELS: Record<UserGender, string> = {
  MALE: 'Мужчина',
  FEMALE: 'Женщина',
};

type NavigationTransitionEvent = {
  data?: {
    closing?: boolean;
  };
};

type TransitionAwareNavigator = {
  addListener?: (
    eventName: string,
    listener: (event: NavigationTransitionEvent) => void,
  ) => () => void;
  getParent?: () => TransitionAwareNavigator | undefined;
};

interface ProfileFormSnapshot {
  fullName: string;
  birthDate: string | null;
  gender: UserGender | null;
  country: string;
}

interface DirtyFields {
  fullName: boolean;
  birthDate: boolean;
  gender: boolean;
  country: boolean;
}

function formatIsoToDisplay(iso: string | null): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return '';
  const monthName = RU_MONTHS_GENITIVE[Number(match[2]) - 1];
  if (!monthName) return '';
  return `${match[3]} ${monthName} ${match[1]} г.`;
}

function parseIsoToPickerDate(iso: string | null): Date {
  if (iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]) - 1;
      const d = Number(match[3]);
      const parsed = new Date(Date.UTC(y, m, d, 12, 0, 0));
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  return new Date(Date.UTC(2000, 0, 1, 12, 0, 0));
}

function formatPickerDateToIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface FloatingTextFieldProps {
  label: string;
  value: string;
  onChangeText?: (text: string) => void;
  editable?: boolean;
  maxLength?: number;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  surfaceBg: string;
  textColor: string;
  labelColor: string;
  clearBtnBg: string;
  clearIconColor: string;
  rightIcon?: React.ReactNode;
  isDark: boolean;
}

const FloatingTextField = memo(function FloatingTextFieldInner({
  label,
  value,
  onChangeText,
  editable = true,
  maxLength,
  autoCapitalize = 'words',
  surfaceBg,
  textColor,
  labelColor,
  clearBtnBg,
  clearIconColor,
  rightIcon,
  isDark,
}: FloatingTextFieldProps) {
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
          returnKeyType="done"
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          accessibilityLabel={label}
          style={[styles.fieldInput, { color: textColor }]}
        />
      </View>

      {rightIcon ? (
        <View style={styles.rightSlot}>{rightIcon}</View>
      ) : editable && value.length > 0 && onChangeText ? (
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
});

const EditProfile = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const spinnerWidth = Math.max(280, windowWidth - 32);
  const maxBirthDate = useMemo(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59));
  }, []);
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { user, updateProfile } = useAuth();
  const { avatarUri, setAvatar, resetAvatar, uploading: avatarUploading } =
    useAvatar();
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [avatarUri]);

  const avatarInitials = useMemo(() => buildUserInitials(user), [user]);
  const avatarGradientColors = useMemo(
    () => getSymbolicAvatarGradient(colors.isDark),
    [colors.isDark],
  );

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [birthDate, setBirthDate] = useState<string | null>(user?.birthDate ?? null);
  const [gender, setGender] = useState<UserGender | null>(user?.gender ?? null);
  const [country, setCountry] = useState(user?.country ?? '');
  const [initialSnapshot, setInitialSnapshot] = useState<ProfileFormSnapshot>({
    fullName: user?.fullName ?? '',
    birthDate: user?.birthDate ?? null,
    gender: user?.gender ?? null,
    country: user?.country ?? '',
  });
  const dirtyFieldsRef = useRef<DirtyFields>({
    fullName: false,
    birthDate: false,
    gender: false,
    country: false,
  });

  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [measuredDatePickerHeight, setMeasuredDatePickerHeight] = useState(
    DEFAULT_SPINNER_COLLAPSE_HEIGHT,
  );
  const datePickerProgress = useSharedValue(0);
  const [saving, setSaving] = useState(false);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);
  const [allowCloseWithoutPrompt, setAllowCloseWithoutPrompt] = useState(false);
  const [isNativeDismissing, setIsNativeDismissing] = useState(false);
  const discardAlertOpenRef = useRef(false);
  const shouldPreventCloseRef = useRef(false);

  const birthLabelProgress = useSharedValue(birthDate ? 1 : 0);
  const genderLabelProgress = useSharedValue(gender ? 1 : 0);
  const countryLabelProgress = useSharedValue(country.trim().length > 0 ? 1 : 0);

  useEffect(() => {
    datePickerProgress.value = withTiming(datePickerVisible ? 1 : 0, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  }, [datePickerProgress, datePickerVisible]);

  const handleDatePickerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = Math.ceil(event.nativeEvent.layout.height);
      if (nextHeight > 0 && Math.abs(nextHeight - measuredDatePickerHeight) > 1) {
        setMeasuredDatePickerHeight(nextHeight);
      }
    },
    [measuredDatePickerHeight],
  );

  const datePickerContainerAnimatedStyle = useAnimatedStyle(() => ({
    height: datePickerProgress.value * measuredDatePickerHeight,
    opacity: datePickerProgress.value,
  }));

  const datePickerContentAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - datePickerProgress.value) * -8 }],
  }));

  useEffect(() => {
    birthLabelProgress.value = withTiming(birthDate || datePickerVisible ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [birthDate, birthLabelProgress, datePickerVisible]);

  useEffect(() => {
    genderLabelProgress.value = withTiming(gender ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [gender, genderLabelProgress]);

  useEffect(() => {
    countryLabelProgress.value = withTiming(country.trim().length > 0 ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [country, countryLabelProgress]);

  const birthLabelAnimatedStyle = useAnimatedStyle(() => ({
    top: interpolate(birthLabelProgress.value, [0, 1], [19, 9]),
    fontSize: interpolate(birthLabelProgress.value, [0, 1], [16, 12]),
    lineHeight: interpolate(birthLabelProgress.value, [0, 1], [22, 16]),
  }));

  const genderLabelAnimatedStyle = useAnimatedStyle(() => ({
    top: interpolate(genderLabelProgress.value, [0, 1], [19, 9]),
    fontSize: interpolate(genderLabelProgress.value, [0, 1], [16, 12]),
    lineHeight: interpolate(genderLabelProgress.value, [0, 1], [22, 16]),
  }));

  const countryLabelAnimatedStyle = useAnimatedStyle(() => ({
    top: interpolate(countryLabelProgress.value, [0, 1], [19, 9]),
    fontSize: interpolate(countryLabelProgress.value, [0, 1], [16, 12]),
    lineHeight: interpolate(countryLabelProgress.value, [0, 1], [22, 16]),
  }));

  // Keep form synced with updated profile from server for non-dirty fields
  useEffect(() => {
    if (!user) return;
    const nextSnapshot: ProfileFormSnapshot = {
      fullName: user.fullName ?? '',
      birthDate: user.birthDate ?? null,
      gender: user.gender ?? null,
      country: user.country ?? '',
    };
    setInitialSnapshot(nextSnapshot);
    const dirty = dirtyFieldsRef.current;
    if (!dirty.fullName) setFullName(nextSnapshot.fullName);
    if (!dirty.birthDate) setBirthDate(nextSnapshot.birthDate);
    if (!dirty.gender) setGender(nextSnapshot.gender);
    if (!dirty.country) setCountry(nextSnapshot.country);
  }, [user]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, event => {
      setDatePickerVisible(false);
      if (Platform.OS !== 'ios') {
        setAndroidKeyboardHeight(event.endCoordinates?.height ?? 0);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (Platform.OS !== 'ios') {
        setAndroidKeyboardHeight(0);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const hasChanges =
    fullName.trim() !== initialSnapshot.fullName.trim() ||
    birthDate !== initialSnapshot.birthDate ||
    gender !== initialSnapshot.gender ||
    country.trim() !== initialSnapshot.country.trim();

  const shouldPreventClose =
    hasChanges && !allowCloseWithoutPrompt && !isNativeDismissing;
  shouldPreventCloseRef.current = shouldPreventClose;

  useEffect(() => {
    const navs: TransitionAwareNavigator[] = [];
    const current = navigation as unknown as TransitionAwareNavigator | undefined;
    if (current) navs.push(current);
    const parent = current?.getParent?.();
    if (parent) navs.push(parent);
    const grandParent = parent?.getParent?.();
    if (grandParent) navs.push(grandParent);

    const unsubscribers: Array<() => void> = [];
    for (const nav of navs) {
      if (typeof nav.addListener !== 'function') continue;
      unsubscribers.push(
        nav.addListener('transitionStart', event => {
          if (event?.data?.closing && !shouldPreventCloseRef.current) {
            setIsNativeDismissing(true);
          }
        }),
      );
      unsubscribers.push(
        nav.addListener('transitionEnd', event => {
          if (event?.data?.closing === false) {
            setIsNativeDismissing(false);
          }
        }),
      );
      unsubscribers.push(
        nav.addListener('gestureCancel', () => {
          setIsNativeDismissing(false);
        }),
      );
    }

    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, [navigation]);

  const disableClosePrevention = usePreventRemove(
    shouldPreventClose,
    ({ repeat }) => {
      if (discardAlertOpenRef.current) return;
      discardAlertOpenRef.current = true;
      Alert.alert(
        'Закрыть без изменений?',
        'Внесённые изменения не будут сохранены.',
        [
          {
            text: 'Остаться',
            style: 'cancel',
            onPress: () => {
              discardAlertOpenRef.current = false;
            },
          },
          {
            text: 'Закрыть',
            style: 'destructive',
            onPress: () => {
              discardAlertOpenRef.current = false;
              setAllowCloseWithoutPrompt(true);
              repeat();
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            discardAlertOpenRef.current = false;
          },
        },
      );
    },
  );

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
          getUserFacingErrorMessage(err, 'Не удалось загрузить аватар. Попробуйте снова.'),
        );
      }
    },
    [setAvatar],
  );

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

  const handleAndroidAvatarPress = useCallback(() => {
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
        style: 'destructive',
        onPress: () => void handleRemoveAvatar(),
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert('Аватар', 'Выберите действие', buttons);
  }, [avatarUri, handlePickAvatar, handleRemoveAvatar]);

  const handleSelectGender = useCallback((next: UserGender | null) => {
    dirtyFieldsRef.current.gender = true;
    setGender(next);
  }, []);

  const handleAndroidGenderPress = useCallback(() => {
    Keyboard.dismiss();
    setDatePickerVisible(false);
    const buttons: Array<{
      text: string;
      onPress?: () => void;
      style?: 'default' | 'cancel' | 'destructive';
    }> = [
      { text: 'Мужчина', onPress: () => handleSelectGender('MALE') },
      { text: 'Женщина', onPress: () => handleSelectGender('FEMALE') },
    ];
    if (gender !== null) {
      buttons.push({
        text: 'Не указывать',
        style: 'destructive',
        onPress: () => handleSelectGender(null),
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert('Пол', 'Выберите вариант', buttons);
  }, [gender, handleSelectGender]);

  const handleToggleDatePicker = useCallback(() => {
    Keyboard.dismiss();
    setDatePickerVisible(prev => !prev);
  }, []);

  const handleOpenCitizenshipPicker = useCallback(() => {
    Keyboard.dismiss();
    setDatePickerVisible(false);
    const sessionId = usePickerSessionStore
      .getState()
      .registerCitizenshipPicker(nextValue => {
        dirtyFieldsRef.current.country = true;
        setCountry(nextValue);
      });
    router.push({
      pathname: '/(modal)/citizenship',
      params: { sessionId, selected: country },
    });
  }, [country, router]);

  const handleDateChange = useCallback(
    (_event: unknown, selectedDate?: Date) => {
      if (Platform.OS !== 'ios') {
        setDatePickerVisible(false);
      }
      if (!selectedDate) return;
      dirtyFieldsRef.current.birthDate = true;
      setBirthDate(formatPickerDateToIso(selectedDate));
    },
    [],
  );

  const handleSave = useCallback(async () => {
    if (saving || !hasChanges) return;
    Keyboard.dismiss();

    const payload: UpdateUserProfileRequest = {};
    const trimmedName = fullName.trim();
    const trimmedCountry = country.trim();

    if (trimmedName !== initialSnapshot.fullName.trim()) {
      payload.fullName = trimmedName;
    }
    if (trimmedCountry !== initialSnapshot.country.trim()) {
      payload.country = trimmedCountry;
    }
    if (birthDate !== initialSnapshot.birthDate) {
      if (birthDate === null) {
        payload.clearBirthDate = true;
      } else {
        payload.birthDate = birthDate;
      }
    }
    if (gender !== initialSnapshot.gender) {
      if (gender === null) {
        payload.clearGender = true;
      } else {
        payload.gender = gender;
      }
    }

    setSaving(true);
    try {
      await updateProfile(payload);
      dirtyFieldsRef.current = {
        fullName: false,
        birthDate: false,
        gender: false,
        country: false,
      };
      setInitialSnapshot({
        fullName: trimmedName,
        birthDate,
        gender,
        country: trimmedCountry,
      });
      setAllowCloseWithoutPrompt(true);
      disableClosePrevention();
      router.back();
    } catch (err: unknown) {
      Alert.alert(
        'Ошибка сохранения',
        getUserFacingErrorMessage(err, 'Не удалось сохранить профиль. Попробуйте ещё раз.'),
      );
    } finally {
      setSaving(false);
    }
  }, [
    birthDate,
    country,
    disableClosePrevention,
    fullName,
    gender,
    hasChanges,
    initialSnapshot.birthDate,
    initialSnapshot.country,
    initialSnapshot.fullName,
    initialSnapshot.gender,
    router,
    saving,
    updateProfile,
  ]);

  const inputSurfaceBg = pagePalette.isDark ? pagePalette.blockElevated : '#EAECEF';
  const clearBtnBg = pagePalette.isDark ? 'rgba(255, 255, 255, 0.22)' : '#B8BCC4';
  const clearIconColor = pagePalette.isDark ? '#1C1C1E' : '#FFFFFF';
  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const pickerDateValue = useMemo(() => parseIsoToPickerDate(birthDate), [birthDate]);
  const birthDateDisplay = useMemo(() => formatIsoToDisplay(birthDate), [birthDate]);
  const genderDisplay = gender ? GENDER_LABELS[gender] : '';
  const canSave = !saving && !avatarUploading && hasChanges;

  const headerRightOptions = useMemo(() => {
    if (Platform.OS === 'ios') {
      return {
        unstable_headerRightItems: () =>
          saving
            ? [
                {
                  type: 'custom' as const,
                  element: (
                    <View
                      style={[
                        styles.headerSaveCircle,
                        styles.headerSaveCircleLoading,
                        { backgroundColor: saveAccentColor },
                      ]}
                    >
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  ),
                  hidesSharedBackground: true,
                },
              ]
            : [
                {
                  type: 'button' as const,
                  label: 'Сохранить',
                  icon: {
                    type: 'sfSymbol' as const,
                    name: 'checkmark' as const,
                  },
                  variant: 'prominent' as const,
                  tintColor: saveAccentColor,
                  disabled: !canSave,
                  onPress: handleSave,
                },
              ],
      };
    }

    return {
      headerRight: () => (
        <Pressable
          onPress={handleSave}
          disabled={!canSave}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Сохранить профиль"
          style={[
            styles.headerSaveCircle,
            { backgroundColor: saveAccentColor },
            !canSave && styles.headerSaveCircleDisabled,
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="checkmark" size={20} color="#FFFFFF" />
          )}
        </Pressable>
      ),
    };
  }, [canSave, handleSave, saveAccentColor, saving]);

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerRightOptions} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
            paddingBottom: Math.max(insets.bottom + 24, 36) + androidKeyboardHeight,
          },
        ]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        {/* Avatar picker */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarHost}>
            <View style={styles.avatar}>
              <LinearGradient
                colors={avatarGradientColors}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {avatarInitials ? (
                <Text
                  style={[
                    styles.avatarInitials,
                    avatarInitials.length > 1 && styles.avatarInitialsMulti,
                  ]}
                >
                  {avatarInitials}
                </Text>
              ) : (
                <Ionicons name="person" size={44} color="#FFFFFF" />
              )}
              {avatarUri && !avatarLoadFailed ? (
                <Image
                  source={{ uri: avatarUri }}
                  onError={() => setAvatarLoadFailed(true)}
                  style={[StyleSheet.absoluteFill, styles.avatarImage]}
                />
              ) : null}
            </View>
            {avatarUploading ? (
              <View style={styles.avatarOverlay}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : null}
            <View
              pointerEvents="none"
              style={[
                styles.cameraBadge,
                {
                  backgroundColor: pagePalette.isDark ? '#FFFFFF' : '#1C1C1E',
                  borderColor: pagePalette.background,
                },
              ]}
            >
              <Ionicons
                name="camera"
                size={15}
                color={pagePalette.isDark ? '#1C1C1E' : '#FFFFFF'}
              />
            </View>

            {Platform.OS === 'ios' ? (
              <Host
                colorScheme={colors.isDark ? 'dark' : 'light'}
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
                    onPress={() => void handlePickAvatar('camera')}
                  />
                  <SwiftUIButton
                    label="Выбрать фотографию"
                    systemImage="photo.fill"
                    onPress={() => void handlePickAvatar('library')}
                  />
                  {avatarUri ? (
                    <SwiftUIButton
                      label="Удалить фото"
                      systemImage="trash"
                      role="destructive"
                      onPress={() => void handleRemoveAvatar()}
                    />
                  ) : null}
                </Menu>
              </Host>
            ) : (
              <Pressable
                onPress={handleAndroidAvatarPress}
                disabled={avatarUploading}
                accessibilityRole="button"
                accessibilityLabel="Изменить аватар"
                style={StyleSheet.absoluteFill}
              />
            )}
          </View>
        </View>

        {/* Editable fields */}
        <View style={styles.formStack}>
          <FloatingTextField
            label="Имя"
            value={fullName}
            onChangeText={val => {
              dirtyFieldsRef.current.fullName = true;
              setFullName(val);
            }}
            editable={!saving}
            maxLength={100}
            autoCapitalize="words"
            surfaceBg={inputSurfaceBg}
            textColor={pagePalette.textPrimary}
            labelColor={pagePalette.textSecondary}
            clearBtnBg={clearBtnBg}
            clearIconColor={clearIconColor}
            isDark={colors.isDark}
          />

          <View style={styles.emailBlock}>
            <FloatingTextField
              label="Email"
              value={user?.email ?? ''}
              editable={false}
              autoCapitalize="none"
              surfaceBg={inputSurfaceBg}
              textColor={pagePalette.textSecondary}
              labelColor={pagePalette.textSecondary}
              clearBtnBg={clearBtnBg}
              clearIconColor={clearIconColor}
              isDark={colors.isDark}
              rightIcon={
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={pagePalette.textSecondary}
                />
              }
            />
            <Text style={[styles.helperText, { color: pagePalette.textSecondary }]}>
              Email пока нельзя изменить
            </Text>
          </View>

          {/* Birth date field + standard native spinner/dialog picker */}
          <View style={[styles.dateFieldBlock, { backgroundColor: inputSurfaceBg }]}>
            <Pressable
              onPress={handleToggleDatePicker}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Дата рождения"
              style={styles.dateHeaderRow}
            >
              <View style={styles.fieldCol}>
                <Animated.Text
                  pointerEvents="none"
                  numberOfLines={1}
                  style={[
                    styles.floatingLabel,
                    { color: pagePalette.textSecondary },
                    birthLabelAnimatedStyle,
                  ]}
                >
                  Дата рождения
                </Animated.Text>
                <Text
                  numberOfLines={1}
                  style={[styles.fieldValueText, { color: pagePalette.textPrimary }]}
                >
                  {birthDateDisplay}
                </Text>
              </View>

              {birthDate ? (
                <Pressable
                  onPress={() => {
                    dirtyFieldsRef.current.birthDate = true;
                    setBirthDate(null);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Очистить дату рождения"
                  style={[styles.clearBtn, { backgroundColor: clearBtnBg }]}
                >
                  <Ionicons name="close" size={14} color={clearIconColor} />
                </Pressable>
              ) : (
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={pagePalette.textSecondary}
                  style={styles.trailingIcon}
                />
              )}
            </Pressable>

            {Platform.OS === 'ios' ? (
              <Animated.View
                pointerEvents={datePickerVisible ? 'auto' : 'none'}
                style={[styles.datePickerCollapseWrapper, datePickerContainerAnimatedStyle]}
              >
                <Animated.View
                  onLayout={handleDatePickerLayout}
                  style={[styles.datePickerInner, datePickerContentAnimatedStyle]}
                >
                  <View style={[styles.pickerDivider, { backgroundColor: colors.divider }]} />
                  <View style={styles.spinnerContainer}>
                    <DateTimePicker
                      value={pickerDateValue}
                      mode="date"
                      display="spinner"
                      locale="ru-RU"
                      timeZoneName="UTC"
                      minimumDate={MIN_BIRTH_DATE}
                      maximumDate={maxBirthDate}
                      themeVariant={colors.isDark ? 'dark' : 'light'}
                      onChange={handleDateChange}
                      style={[styles.iosSpinner, { minWidth: spinnerWidth }]}
                    />
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => setDatePickerVisible(false)}
                    style={[
                      styles.spinnerDoneBtn,
                      { borderTopColor: colors.divider },
                    ]}
                  >
                    <Text
                      style={[
                        styles.spinnerDoneText,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      Готово
                    </Text>
                  </TouchableOpacity>
                </Animated.View>
              </Animated.View>
            ) : datePickerVisible ? (
              <DateTimePicker
                value={pickerDateValue}
                mode="date"
                display="default"
                timeZoneName="UTC"
                minimumDate={MIN_BIRTH_DATE}
                maximumDate={maxBirthDate}
                onChange={handleDateChange}
              />
            ) : null}
          </View>

          {/* Gender picker styled like the Photo pull-down menu in TransactionActionsSection */}
          <View style={[styles.fieldCard, { backgroundColor: inputSurfaceBg }]}>
            <View style={styles.fieldCol}>
              <Animated.Text
                pointerEvents="none"
                numberOfLines={1}
                style={[
                  styles.floatingLabel,
                  { color: pagePalette.textSecondary },
                  genderLabelAnimatedStyle,
                ]}
              >
                Пол
              </Animated.Text>
              <Text
                numberOfLines={1}
                style={[styles.fieldValueText, { color: pagePalette.textPrimary }]}
              >
                {genderDisplay}
              </Text>
            </View>

            <Ionicons
              name="chevron-down"
              size={18}
              color={pagePalette.textSecondary}
              style={styles.trailingIcon}
            />

            {Platform.OS === 'ios' ? (
              <Host
                colorScheme={colors.isDark ? 'dark' : 'light'}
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
                    label="Мужчина"
                    systemImage="figure.stand"
                    onPress={() => handleSelectGender('MALE')}
                  />
                  <SwiftUIButton
                    label="Женщина"
                    systemImage="figure.stand.dress"
                    onPress={() => handleSelectGender('FEMALE')}
                  />
                  {gender !== null ? (
                    <SwiftUIButton
                      label="Не указывать"
                      systemImage="xmark.circle"
                      role="destructive"
                      onPress={() => handleSelectGender(null)}
                    />
                  ) : null}
                </Menu>
              </Host>
            ) : (
              <Pressable
                onPress={handleAndroidGenderPress}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Выбрать пол"
                style={StyleSheet.absoluteFill}
              />
            )}
          </View>

          <View style={styles.emailBlock}>
            <Pressable
              onPress={handleOpenCitizenshipPicker}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Гражданство"
              style={[styles.fieldCard, { backgroundColor: inputSurfaceBg }]}
            >
              <View style={styles.fieldCol}>
                <Animated.Text
                  pointerEvents="none"
                  numberOfLines={1}
                  style={[
                    styles.floatingLabel,
                    { color: pagePalette.textSecondary },
                    countryLabelAnimatedStyle,
                  ]}
                >
                  Гражданство
                </Animated.Text>
                <Text
                  numberOfLines={1}
                  style={[styles.fieldValueText, { color: pagePalette.textPrimary }]}
                >
                  {country}
                </Text>
              </View>

              {country.trim().length > 0 ? (
                <Pressable
                  onPress={() => {
                    dirtyFieldsRef.current.country = true;
                    setCountry('');
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Очистить гражданство"
                  style={[styles.clearBtn, { backgroundColor: clearBtnBg }]}
                >
                  <Ionicons name="close" size={14} color={clearIconColor} />
                </Pressable>
              ) : (
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={pagePalette.textSecondary}
                  style={styles.trailingIcon}
                />
              )}
            </Pressable>
            <Text style={[styles.helperText, { color: pagePalette.textSecondary }]}>
              Укажите все имеющиеся у вас гражданства. Эта информация необходима для соблюдения требований местного законодательства.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: 22,
    marginTop: 6,
  },
  avatarHost: {
    width: 100,
    height: 100,
    position: 'relative',
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatarInitials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 42,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  avatarInitialsMulti: {
    fontSize: 36,
  },
  avatarOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 50,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formStack: {
    gap: 14,
  },
  emailBlock: {
    gap: 6,
  },
  helperText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    paddingHorizontal: 16,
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
  fieldValueText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    paddingTop: 18,
  },
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  rightSlot: {
    marginLeft: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trailingIcon: {
    marginLeft: 10,
  },
  dateFieldBlock: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  dateHeaderRow: {
    paddingHorizontal: 16,
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  datePickerCollapseWrapper: {
    overflow: 'hidden',
  },
  datePickerInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  pickerDivider: {
    height: StyleSheet.hairlineWidth,
  },
  spinnerContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iosSpinner: {
    alignSelf: 'center',
    height: 216,
  },
  spinnerDoneBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  spinnerDoneText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  headerSaveCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSaveCircleLoading: {
    opacity: 0.7,
  },
  headerSaveCircleDisabled: {
    opacity: 0.5,
  },
});

export default EditProfile;
