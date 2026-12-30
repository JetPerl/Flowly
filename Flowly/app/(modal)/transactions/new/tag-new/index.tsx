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
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { Button as SwiftUIButton, Capsule, Host, Menu } from '@expo/ui/swift-ui';
import { contentShape, frame, opacity, shapes } from '@expo/ui/swift-ui/modifiers';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DEFAULT_CATEGORY_COLOR,
  getCategoryColorLabel,
  normalizeCategoryColor,
  resolveTagIconGlyph,
  validateEntityName,
} from '@/components/crud/entityConstants';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { getIsOnline, isTempId } from '@/core/offline';
import { queryKeys } from '@/core/query/queryKeys';
import { getTagById } from '@/entities/tag/api';
import {
  findFreshestCachedTag,
  useCreateTagMutation,
  useDeleteTagMutation,
  useResetTagMutation,
  useUpdateTagMutation,
} from '@/entities/tag/queries';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  createModalHeaderButtons,
  CrudFormSkeleton,
  ModalPrimaryButton,
} from '@/shared/ui';
import type { TagDto, TagUpdateRequest } from '@/types/tag';

const ANDROID_SWITCH_TRACK_DARK = {
  false: 'rgba(255, 255, 255, 0.2)',
  true: '#30D158',
};
const ANDROID_SWITCH_TRACK_LIGHT = {
  false: 'rgba(15, 23, 42, 0.16)',
  true: '#34C759',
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

interface TagFormSnapshot {
  name: string;
  color: string;
  icon: string;
  isHidden: boolean;
}

interface DirtyFields {
  name: boolean;
  color: boolean;
  icon: boolean;
  isHidden: boolean;
}

function getTagCircleBg(tagColor: string, isDark: boolean): string {
  if (tagColor) {
    return `${tagColor}${isDark ? '26' : '1C'}`;
  }
  return isDark ? 'rgba(255, 255, 255, 0.10)' : '#EAECEF';
}

interface FloatingTextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  editable?: boolean;
  maxLength?: number;
  surfaceBg: string;
  textColor: string;
  labelColor: string;
  clearBtnBg: string;
  clearIconColor: string;
  isDark: boolean;
}

const FloatingTextField = memo(function FloatingTextFieldInner({
  label,
  value,
  onChangeText,
  editable = true,
  maxLength,
  surfaceBg,
  textColor,
  labelColor,
  clearBtnBg,
  clearIconColor,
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
          autoCapitalize="sentences"
          autoCorrect={false}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          accessibilityLabel={label}
          style={[styles.fieldInput, { color: textColor }]}
        />
      </View>

      {editable && value.length > 0 ? (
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

const TagColorPreviewDot: React.FC<{
  color: string;
  size: number;
  isDark: boolean;
}> = memo(({ color, size, isDark }) => {
  const normalized = normalizeCategoryColor(color);
  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(15, 23, 42, 0.16)';

  if (!normalized) {
    return (
      <View
        style={[
          styles.colorPreviewDot,
          styles.defaultColorDot,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor,
          },
        ]}
      >
        <View style={styles.defaultColorSplitWrap}>
          <View style={[styles.defaultColorHalf, styles.defaultColorLight]} />
          <View style={[styles.defaultColorHalf, styles.defaultColorDark]} />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.colorPreviewDot,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: normalized,
          borderColor,
        },
      ]}
    />
  );
});

export default function TagFormModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { draft, setTags } = useTransactionDraft();
  const registerAppearancePicker = usePickerSessionStore(
    s => s.registerAppearancePicker,
  );

  const editId =
    typeof params.id === 'string' && params.id.trim()
      ? Number(params.id)
      : null;
  const isEdit = editId !== null && Number.isFinite(editId) && editId !== 0;

  const cachedTag = useMemo<TagDto | null>(() => {
    if (!isEdit || !editId) return null;
    return findFreshestCachedTag(queryClient, editId);
  }, [editId, isEdit, queryClient]);

  const [loading, setLoading] = useState(isEdit && !cachedTag);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [allowCloseWithoutPrompt, setAllowCloseWithoutPrompt] = useState(false);
  const [isNativeDismissing, setIsNativeDismissing] = useState(false);

  const createTagMutation = useCreateTagMutation();
  const updateTagMutation = useUpdateTagMutation();
  const resetTagMutation = useResetTagMutation();
  const deleteTagMutation = useDeleteTagMutation();

  const initialColor = normalizeCategoryColor(cachedTag?.color);

  const [name, setName] = useState(cachedTag?.name || '');
  const [color, setColor] = useState<string>(initialColor);
  const [icon, setIcon] = useState<string>(cachedTag?.icon || 'tag');
  const [isHidden, setIsHidden] = useState(Boolean(cachedTag?.isHidden));
  const [isSystem, setIsSystem] = useState(Boolean(cachedTag?.isSystem));
  const [isCustomized, setIsCustomized] = useState(
    Boolean(cachedTag?.isCustomized),
  );
  const [serverIsHidden, setServerIsHidden] = useState(
    Boolean(cachedTag?.isHidden),
  );
  const [initialSnapshot, setInitialSnapshot] = useState<TagFormSnapshot>({
    name: cachedTag?.name || '',
    color: initialColor,
    icon: cachedTag?.icon || 'tag',
    isHidden: Boolean(cachedTag?.isHidden),
  });
  const [errorText, setErrorText] = useState<string | null>(null);

  const dirtyFieldsRef = useRef<DirtyFields>({
    name: false,
    color: false,
    icon: false,
    isHidden: false,
  });
  const discardAlertOpenRef = useRef(false);
  const shouldPreventCloseRef = useRef(false);

  useEffect(() => {
    if (!isEdit || !editId || isTempId(editId) || !getIsOnline()) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const tag = await getTagById(editId);
        if (!active) return;
        queryClient.setQueryData(queryKeys.tags.detail(editId), tag);

        const nextName = tag.name || '';
        const nextColor = normalizeCategoryColor(tag.color);
        const nextIcon = tag.icon || 'tag';
        const nextHidden = Boolean(tag.isHidden);

        setIsSystem(Boolean(tag.isSystem));
        setIsCustomized(Boolean(tag.isCustomized));
        setServerIsHidden(nextHidden);
        setInitialSnapshot({
          name: nextName,
          color: nextColor,
          icon: nextIcon,
          isHidden: nextHidden,
        });

        const dirty = dirtyFieldsRef.current;
        if (!dirty.name) setName(nextName);
        if (!dirty.color) setColor(nextColor);
        if (!dirty.icon) setIcon(nextIcon);
        if (!dirty.isHidden) setIsHidden(nextHidden);
      } catch (e: unknown) {
        if (!active) return;
        if (!cachedTag) {
          const msg =
            e instanceof Error ? e.message : 'Не удалось загрузить метку.';
          Alert.alert('Ошибка', msg);
          router.back();
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [cachedTag, editId, isEdit, queryClient, router]);

  const normalizedColor = normalizeCategoryColor(color);
  const normalizedInitialColor = normalizeCategoryColor(initialSnapshot.color);
  const hasFormDiff =
    name.trim() !== initialSnapshot.name.trim() ||
    icon !== initialSnapshot.icon ||
    normalizedColor !== normalizedInitialColor ||
    isHidden !== initialSnapshot.isHidden;
  const hasUnsavedChanges = !loading && hasFormDiff;
  const shouldPreventClose =
    hasUnsavedChanges && !allowCloseWithoutPrompt && !isNativeDismissing;
  shouldPreventCloseRef.current = shouldPreventClose;

  // Never enable `usePreventRemove` after UIKit has already started dismissing the modal sheet,
  // otherwise the route unmounts natively while remaining stuck in JS navigation state.
  useEffect(() => {
    const navs: TransitionAwareNavigator[] = [];
    const current = navigation as unknown as TransitionAwareNavigator | undefined;
    if (current) navs.push(current);
    const parent = current?.getParent?.();
    if (parent) navs.push(parent);
    const grandParent = parent?.getParent?.();
    if (grandParent) navs.push(grandParent);
    const greatGrandParent = grandParent?.getParent?.();
    if (greatGrandParent) navs.push(greatGrandParent);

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

  const handleOpenIconPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        setIcon(picked.icon);
      }
      if (picked.color !== undefined) {
        dirtyFieldsRef.current.color = true;
        setColor(normalizeCategoryColor(picked.color));
      }
    });
    router.push({
      pathname: '/transactions/new/appearance-picker',
      params: {
        sessionId,
        mode: 'icon',
        entity: 'tag',
        selectedIcon: icon,
        selectedColor: normalizedColor,
      },
    });
  }, [icon, normalizedColor, registerAppearancePicker, router]);

  const handleOpenColorPicker = useCallback(() => {
    const sessionId = registerAppearancePicker(picked => {
      if (picked.color !== undefined) {
        dirtyFieldsRef.current.color = true;
        setColor(normalizeCategoryColor(picked.color));
      }
      if (picked.icon) {
        dirtyFieldsRef.current.icon = true;
        setIcon(picked.icon);
      }
    });
    router.push({
      pathname: '/transactions/new/color-picker',
      params: {
        sessionId,
        entity: 'tag',
        selectedColor: normalizedColor,
      },
    });
  }, [normalizedColor, registerAppearancePicker, router]);

  const handleResetToDefaultColor = useCallback(() => {
    dirtyFieldsRef.current.color = true;
    setColor(DEFAULT_CATEGORY_COLOR);
  }, []);

  const handleAndroidHeroPress = useCallback(() => {
    const buttons: Array<{
      text: string;
      style?: 'default' | 'cancel' | 'destructive';
      onPress?: () => void;
    }> = [
      { text: 'Выбрать иконку', onPress: handleOpenIconPicker },
      { text: 'Выбрать цвет', onPress: handleOpenColorPicker },
    ];
    if (normalizedColor !== DEFAULT_CATEGORY_COLOR) {
      buttons.push({
        text: 'Стандартный цвет',
        onPress: handleResetToDefaultColor,
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });

    Alert.alert('Оформление метки', undefined, buttons, {
      cancelable: true,
      userInterfaceStyle: modalPalette.isDark ? 'dark' : 'light',
    });
  }, [
    handleOpenColorPicker,
    handleOpenIconPicker,
    handleResetToDefaultColor,
    modalPalette.isDark,
    normalizedColor,
  ]);

  const handleSave = useCallback(async () => {
    const nameError = validateEntityName(name, 'Название метки', 1, 50);
    if (nameError) {
      setErrorText(nameError);
      return;
    }

    setErrorText(null);
    setSaving(true);
    try {
      if (isEdit && editId) {
        const payload: TagUpdateRequest = {};
        const trimmedName = name.trim();
        if (trimmedName !== initialSnapshot.name.trim()) {
          payload.name = trimmedName;
        }
        if (normalizedColor !== normalizedInitialColor) {
          payload.color = normalizedColor;
        }
        if (icon !== initialSnapshot.icon) {
          payload.icon = icon;
        }
        if (isHidden !== initialSnapshot.isHidden) {
          payload.isHidden = isHidden;
        }

        const changedKeys = Object.keys(payload);
        if (changedKeys.length === 0) {
          setAllowCloseWithoutPrompt(true);
          disableClosePrevention();
          router.back();
          return;
        }

        const updated = await updateTagMutation.mutateAsync({
          id: editId,
          payload,
        });

        if (updated.isHidden && draft.tags.some(t => t.id === updated.id)) {
          setTags(draft.tags.filter(t => t.id !== updated.id));
        } else if (draft.tags.some(t => t.id === updated.id)) {
          setTags(
            draft.tags.map(t =>
              t.id === updated.id
                ? {
                    id: updated.id,
                    name: updated.name,
                    color: updated.color || null,
                    icon: updated.icon,
                  }
                : t,
            ),
          );
        }
      } else {
        await createTagMutation.mutateAsync({
          name: name.trim(),
          color: normalizedColor || null,
          icon,
        });
      }
      setAllowCloseWithoutPrompt(true);
      disableClosePrevention();
      router.back();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Не удалось сохранить метку';
      setErrorText(msg);
    } finally {
      setSaving(false);
    }
  }, [
    createTagMutation,
    disableClosePrevention,
    draft.tags,
    editId,
    icon,
    initialSnapshot.icon,
    initialSnapshot.isHidden,
    initialSnapshot.name,
    isEdit,
    isHidden,
    name,
    normalizedColor,
    normalizedInitialColor,
    router,
    setTags,
    updateTagMutation,
  ]);

  const handleReset = useCallback(() => {
    if (!isEdit || !editId || !isSystem) return;
    Alert.alert(
      'Сбросить метку?',
      'Стандартная метка вернётся к исходным названию, цвету, иконке и видимости.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сбросить',
          onPress: async () => {
            setBusyAction(true);
            try {
              const reset = await resetTagMutation.mutateAsync(editId);
              if (draft.tags.some(t => t.id === reset.id)) {
                setTags(
                  draft.tags.map(t =>
                    t.id === reset.id
                      ? {
                          id: reset.id,
                          name: reset.name,
                          color: reset.color || null,
                          icon: reset.icon,
                        }
                      : t,
                  ),
                );
              }
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось сбросить метку';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [
    disableClosePrevention,
    draft.tags,
    editId,
    isEdit,
    isSystem,
    resetTagMutation,
    router,
    setTags,
  ]);

  const handleDelete = useCallback(() => {
    if (!isEdit || !editId || isSystem) return;
    Alert.alert(
      'Удалить метку?',
      'Метка будет отвязана от всех операций и удалена без возможности восстановления.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            setBusyAction(true);
            try {
              await deleteTagMutation.mutateAsync(editId);
              if (draft.tags.some(t => t.id === editId)) {
                setTags(draft.tags.filter(t => t.id !== editId));
              }
              setAllowCloseWithoutPrompt(true);
              disableClosePrevention();
              router.back();
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : 'Не удалось удалить метку';
              Alert.alert('Ошибка', msg);
            } finally {
              setBusyAction(false);
            }
          },
        },
      ],
    );
  }, [
    deleteTagMutation,
    disableClosePrevention,
    draft.tags,
    editId,
    isEdit,
    isSystem,
    router,
    setTags,
  ]);

  const hasChanges = !isEdit || hasFormDiff;
  const canSave =
    !loading && !saving && !busyAction && name.trim().length > 0 && hasChanges;
  const canReset = isSystem && (isCustomized || serverIsHidden);
  const isFormDisabled = saving || busyAction;

  const resolvedIconColor = normalizedColor || colors.iconPrimary;
  const heroCircleBg = getTagCircleBg(normalizedColor, modalPalette.isDark);
  const tagGlyph = resolveTagIconGlyph(icon);

  const inputSurfaceBg = modalPalette.isDark
    ? modalPalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = modalPalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = modalPalette.isDark ? '#1C1C1E' : '#FFFFFF';

  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const scrollBottomPadding =
    Platform.OS === 'ios'
      ? Math.max(54 + bottomBarPaddingBottom - insets.bottom + 14, 72)
      : 54 + bottomBarPaddingBottom + 14;
  const ctaLabel = isEdit
    ? saving
      ? 'Сохраняем...'
      : busyAction
        ? 'Выполняем...'
        : 'Сохранить метку'
    : saving
      ? 'Создаём...'
      : 'Создать метку';

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: () => router.back(),
      }),
    [modalPalette.textPrimary, router],
  );

  return (
    <View
      style={[styles.container, { backgroundColor: modalPalette.background }]}
    >
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: isEdit ? 'Метка' : 'Новая метка',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          ...headerButtons,
        }}
      />

      {loading ? (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
              paddingBottom: Math.max(insets.bottom + 24, 36),
            },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <CrudFormSkeleton variant="tag" />
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.content,
              {
                paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
                paddingBottom: scrollBottomPadding,
              },
            ]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode={
              Platform.OS === 'ios' ? 'interactive' : 'on-drag'
            }
            keyboardShouldPersistTaps="handled"
            indicatorStyle={colors.isDark ? 'white' : 'black'}
          >
            {/* Hero tag emblem */}
            <View style={styles.heroSection}>
              <View style={styles.heroHost}>
                <View
                  style={[
                    styles.heroCircle,
                    { backgroundColor: heroCircleBg },
                  ]}
                >
                  <Ionicons
                    name={tagGlyph}
                    size={48}
                    color={resolvedIconColor}
                  />
                </View>

                <View
                  pointerEvents="none"
                  style={[
                    styles.heroBadge,
                    {
                      backgroundColor: modalPalette.isDark
                        ? '#FFFFFF'
                        : '#1C1C1E',
                      borderColor: modalPalette.background,
                    },
                  ]}
                >
                  <Ionicons
                    name="pencil"
                    size={14}
                    color={modalPalette.isDark ? '#1C1C1E' : '#FFFFFF'}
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
                        label="Выбрать иконку"
                        systemImage="square.grid.2x2"
                        onPress={handleOpenIconPicker}
                      />
                      <SwiftUIButton
                        label="Выбрать цвет"
                        systemImage="paintpalette"
                        onPress={handleOpenColorPicker}
                      />
                      {normalizedColor !== DEFAULT_CATEGORY_COLOR ? (
                        <SwiftUIButton
                          label="Стандартный цвет"
                          systemImage="arrow.counterclockwise"
                          onPress={handleResetToDefaultColor}
                        />
                      ) : null}
                    </Menu>
                  </Host>
                ) : (
                  <Pressable
                    onPress={handleAndroidHeroPress}
                    disabled={isFormDisabled}
                    accessibilityRole="button"
                    accessibilityLabel="Изменить оформление метки"
                    style={StyleSheet.absoluteFill}
                  />
                )}
              </View>
            </View>

            <View style={styles.formStack}>
              {/* Floating label name input */}
              <View style={styles.fieldBlock}>
                <FloatingTextField
                  label="Название метки"
                  value={name}
                  onChangeText={val => {
                    dirtyFieldsRef.current.name = true;
                    setName(val);
                    if (errorText) setErrorText(null);
                  }}
                  editable={!isFormDisabled}
                  maxLength={50}
                  surfaceBg={inputSurfaceBg}
                  textColor={modalPalette.textPrimary}
                  labelColor={modalPalette.textSecondary}
                  clearBtnBg={clearBtnBg}
                  clearIconColor={clearIconColor}
                  isDark={colors.isDark}
                />
                {errorText ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {errorText}
                  </Text>
                ) : null}
              </View>

              {/* Card 1: Appearance */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                <Pressable
                  onPress={handleOpenIconPicker}
                  disabled={isFormDisabled}
                  accessibilityRole="button"
                  accessibilityLabel="Иконка"
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="shapes"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Иконка
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      Настроить значок метки
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <View
                      style={[
                        styles.iconPreviewCircle,
                        { backgroundColor: heroCircleBg },
                      ]}
                    >
                      <Ionicons
                        name={tagGlyph}
                        size={22}
                        color={resolvedIconColor}
                      />
                    </View>
                  </View>
                </Pressable>

                <Pressable
                  onPress={handleOpenColorPicker}
                  disabled={isFormDisabled}
                  accessibilityRole="button"
                  accessibilityLabel="Цвет"
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name="color-palette"
                      size={20}
                      color={modalPalette.textPrimary}
                    />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: modalPalette.textPrimary },
                      ]}
                    >
                      Цвет
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: modalPalette.textSecondary },
                      ]}
                    >
                      {getCategoryColorLabel(normalizedColor)}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <TagColorPreviewDot
                      color={normalizedColor}
                      size={32}
                      isDark={modalPalette.isDark}
                    />
                  </View>
                </Pressable>
              </View>

              {/* Card 2: Visibility (edit mode) */}
              {isEdit ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: modalPalette.block,
                      borderColor: modalPalette.blockBorder,
                    },
                  ]}
                >
                  <View style={styles.switchRow}>
                    <View style={styles.rowIconSlot}>
                      <Ionicons
                        name="eye-off"
                        size={20}
                        color={modalPalette.textPrimary}
                      />
                    </View>
                    <View style={styles.rowTextCol}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: modalPalette.textPrimary },
                        ]}
                      >
                        Скрыть метку
                      </Text>
                      <Text
                        style={[
                          styles.rowSubtitle,
                          { color: modalPalette.textSecondary },
                        ]}
                      >
                        Пропадёт из списка выбора, но история операций сохранится
                      </Text>
                    </View>
                    <Switch
                      value={isHidden}
                      onValueChange={next => {
                        dirtyFieldsRef.current.isHidden = true;
                        setIsHidden(next);
                      }}
                      disabled={isFormDisabled}
                      style={styles.switchControl}
                      {...(Platform.OS === 'android'
                        ? {
                            trackColor: colors.isDark
                              ? ANDROID_SWITCH_TRACK_DARK
                              : ANDROID_SWITCH_TRACK_LIGHT,
                            thumbColor: '#FFFFFF',
                          }
                        : undefined)}
                    />
                  </View>
                </View>
              ) : null}

              {/* Card 3: Destructive / Reset action (edit mode) */}
              {isEdit ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: modalPalette.block,
                      borderColor: modalPalette.blockBorder,
                    },
                  ]}
                >
                  {!isSystem ? (
                    <Pressable
                      onPress={handleDelete}
                      disabled={isFormDisabled}
                      accessibilityRole="button"
                      accessibilityLabel="Удалить метку"
                      style={({ pressed }) => [
                        styles.row,
                        pressed && styles.rowPressed,
                        isFormDisabled && styles.rowDisabled,
                      ]}
                    >
                      <View style={styles.rowIconSlot}>
                        <Ionicons
                          name="trash-outline"
                          size={20}
                          color={colors.danger}
                        />
                      </View>
                      <View style={styles.rowTextCol}>
                        <Text
                          style={[styles.rowTitle, { color: colors.danger }]}
                        >
                          Удалить метку
                        </Text>
                        <Text
                          style={[
                            styles.rowSubtitle,
                            { color: modalPalette.textSecondary },
                          ]}
                        >
                          Метка будет отвязана от всех операций
                        </Text>
                      </View>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={handleReset}
                      disabled={isFormDisabled || !canReset}
                      accessibilityRole="button"
                      accessibilityLabel="Сбросить к стандарту"
                      accessibilityState={{
                        disabled: isFormDisabled || !canReset,
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && canReset && styles.rowPressed,
                        (isFormDisabled || !canReset) && styles.rowDisabled,
                      ]}
                    >
                      <View style={styles.rowIconSlot}>
                        <Ionicons
                          name="refresh-outline"
                          size={20}
                          color={modalPalette.textPrimary}
                        />
                      </View>
                      <View style={styles.rowTextCol}>
                        <Text
                          style={[
                            styles.rowTitle,
                            { color: modalPalette.textPrimary },
                          ]}
                        >
                          Сбросить к стандарту
                        </Text>
                        <Text
                          style={[
                            styles.rowSubtitle,
                            { color: modalPalette.textSecondary },
                          ]}
                        >
                          {canReset
                            ? 'Вернуть исходные название, иконку и цвет'
                            : 'Используются стандартные параметры'}
                        </Text>
                      </View>
                    </Pressable>
                  )}
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {!loading ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.bottomBar,
            { paddingBottom: bottomBarPaddingBottom },
          ]}
        >
          <BottomFeatheredBlur
            height={bottomBlurHeight}
            bottomOffset={-bottomBarPaddingBottom}
          />
          <ModalPrimaryButton
            label={ctaLabel}
            onPress={() => {
              void handleSave();
            }}
            disabled={!canSave}
            loading={saving}
            accessibilityLabel={ctaLabel}
          />
        </View>
      ) : null}
    </View>
  );
}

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
  heroSection: {
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 22,
  },
  heroHost: {
    width: 100,
    height: 100,
    position: 'relative',
  },
  heroCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadge: {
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
  fieldBlock: {
    gap: 6,
  },
  errorText: {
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
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  rowPressed: {
    opacity: 0.78,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconPreviewCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorPreviewDot: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  defaultColorDot: {
    overflow: 'hidden',
  },
  defaultColorSplitWrap: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    transform: [{ rotate: '45deg' }, { scale: 1.5 }],
  },
  defaultColorHalf: {
    flex: 1,
    height: '100%',
  },
  defaultColorLight: {
    backgroundColor: '#FFFFFF',
  },
  defaultColorDark: {
    backgroundColor: '#212121',
  },
  switchControl: {
    marginTop: 2,
    flexShrink: 0,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
});
