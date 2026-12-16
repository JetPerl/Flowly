import React, { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import DateTimePicker from '@react-native-community/datetimepicker';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import CategoryIcon from '@/components/CategoryIcon';
import type { TransactionDraft } from '@/context/_TransactionDraftContext';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';

const DEFAULT_INLINE_PICKER_HEIGHT = 408;

export interface TransactionDetailsSectionProps {
  draft: TransactionDraft;
  isTransfer: boolean;
  formattedDateLabel: string;
  safeDate: Date;
  datePickerVisible: boolean;
  noteInputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  onOpenCategoryPicker: () => void;
  onToggleDatePicker: () => void;
  onDateChange: (eventOrDate: unknown, maybeDate?: Date) => void;
  onTimeChange: (eventOrTime: unknown, maybeTime?: Date) => void;
  onOpenTagsPicker: () => void;
  onRecipientChange: (value: string) => void;
  onRecipientFocus?: () => void;
  onNoteChange: (value: string) => void;
  onNoteFocus: () => void;
}

export function TransactionDetailsSection({
  draft,
  isTransfer,
  formattedDateLabel,
  safeDate,
  datePickerVisible,
  noteInputRef,
  onOpenCategoryPicker,
  onToggleDatePicker,
  onDateChange,
  onTimeChange,
  onOpenTagsPicker,
  onRecipientChange,
  onRecipientFocus,
  onNoteChange,
  onNoteFocus,
}: TransactionDetailsSectionProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const { width: windowWidth } = useWindowDimensions();
  const inlinePickerWidth = Math.max(320, windowWidth - 32);
  const inlinePickerMinHeight = Math.max(345, Math.round(inlinePickerWidth * 0.95));
  const datePickerAccentColor = colors.isDark ? '#FFFFFF' : '#000000';
  const [measuredPickerHeight, setMeasuredPickerHeight] = useState(DEFAULT_INLINE_PICKER_HEIGHT);
  const pickerProgress = useSharedValue(datePickerVisible ? 1 : 0);

  useEffect(() => {
    pickerProgress.value = withTiming(datePickerVisible ? 1 : 0, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  }, [datePickerVisible, pickerProgress]);

  const handlePickerLayout = (event: LayoutChangeEvent) => {
    const nextHeight = Math.ceil(event.nativeEvent.layout.height);
    if (nextHeight > 0 && Math.abs(nextHeight - measuredPickerHeight) > 1) {
      setMeasuredPickerHeight(nextHeight);
    }
  };

  const pickerContainerAnimatedStyle = useAnimatedStyle(() => ({
    height: pickerProgress.value * measuredPickerHeight,
    opacity: pickerProgress.value,
  }));

  const pickerContentAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - pickerProgress.value) * -8 }],
  }));

  const secondaryTextColor = modalPalette.textSecondary;
  const mutedTextColor = modalPalette.isDark ? modalPalette.textSecondary : colors.textMuted;

  const renderEntityValue = (
    entity: { name: string; icon?: string | null; color?: string | null } | undefined,
    placeholder: string,
  ) => {
    if (!entity) {
      return (
        <Text style={[styles.operationFieldValueMuted, { color: mutedTextColor }]}>
          {placeholder}
        </Text>
      );
    }
    return (
      <View style={styles.operationFieldValueWithIcon}>
        <CategoryIcon
          name={entity.icon || 'wallet'}
          color={entity.color || colors.iconPrimary}
          backgroundColor="transparent"
          size={28}
          style={styles.operationFieldCategoryIcon}
        />
        <Text style={[styles.operationFieldValue, { color: colors.textMain }]}>
          {entity.name}
        </Text>
      </View>
    );
  };

  const renderTagsValue = () => {
    if (!draft.tags || draft.tags.length === 0) {
      return (
        <Text style={[styles.operationFieldValueMuted, { color: mutedTextColor }]}>
          Добавить
        </Text>
      );
    }

    const visibleTags = draft.tags.slice(0, 3);
    const hiddenCount = draft.tags.length - visibleTags.length;

    return (
      <View style={styles.tagsChips}>
        {visibleTags.map(tag => (
          <View
            key={tag.id}
            style={[
              styles.tagBadge,
              {
                borderColor:
                  tag.color ||
                  (colors.isDark ? 'rgba(52,211,153,0.35)' : 'rgba(43,175,140,0.2)'),
                backgroundColor: colors.primarySoft,
              },
            ]}
          >
            <FontAwesome6
              name="tag"
              size={14}
              color={tag.color || secondaryTextColor}
              style={styles.tagBadgeIcon}
            />
            <Text style={[styles.tagBadgeText, { color: colors.textMain }]} numberOfLines={1}>
              {tag.name}
            </Text>
          </View>
        ))}
        {hiddenCount > 0 ? (
          <View
            style={[
              styles.tagBadge,
              {
                borderColor: colors.border,
                backgroundColor: colors.elevatedSurface,
              },
            ]}
          >
            <Text style={[styles.tagBadgeText, { color: colors.textMain }]}>
              +{hiddenCount}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.operationDetailsBlock}>
      {!isTransfer ? (
        <TouchableOpacity
          style={[styles.operationFieldRow, { borderBottomColor: colors.divider }]}
          activeOpacity={0.7}
          onPress={onOpenCategoryPicker}
        >
          <Text style={[styles.operationFieldLabel, { color: secondaryTextColor }]}>
            Категория
          </Text>
          <View style={styles.operationFieldValueWithIcon}>
            {renderEntityValue(draft.category, 'Выберите категорию')}
          </View>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={[styles.operationFieldRow, { borderBottomColor: colors.divider }]}
        activeOpacity={0.7}
        onPress={onToggleDatePicker}
      >
        <Text style={[styles.operationFieldLabel, { color: secondaryTextColor }]}>Дата</Text>
        <View style={styles.operationFieldValueWithIcon}>
          <Text style={[styles.operationFieldValue, { color: colors.textMain }]}>
            {formattedDateLabel}
          </Text>
        </View>
      </TouchableOpacity>

      {Platform.OS === 'ios' ? (
        <Animated.View
          pointerEvents={datePickerVisible ? 'auto' : 'none'}
          style={[styles.datePickerCollapseWrapper, pickerContainerAnimatedStyle]}
        >
          <Animated.View
            onLayout={handlePickerLayout}
            style={[styles.datePickerBlock, pickerContentAnimatedStyle]}
          >
            <View style={styles.inlinePickerContainer}>
              <DateTimePicker
                value={safeDate}
                mode="date"
                display="inline"
                themeVariant={colors.isDark ? 'dark' : 'light'}
                locale="ru-RU"
                onChange={onDateChange}
                style={[
                  styles.inlinePicker,
                  { minWidth: inlinePickerWidth, minHeight: inlinePickerMinHeight },
                ]}
                accentColor={datePickerAccentColor}
              />
            </View>

            <View style={styles.timeRow}>
              <Text style={[styles.timeLabel, { color: colors.textMain }]}>Время</Text>
              <View style={styles.compactTimePickerWrapper}>
                <DateTimePicker
                  value={safeDate}
                  mode="time"
                  display="compact"
                  themeVariant={colors.isDark ? 'dark' : 'light'}
                  onChange={onTimeChange}
                  style={styles.compactTimePicker}
                  locale="ru-RU"
                  textColor={colors.textMain}
                  accentColor={datePickerAccentColor}
                />
              </View>
            </View>
            <View style={[styles.timeDivider, { backgroundColor: colors.divider }]} />
          </Animated.View>
        </Animated.View>
      ) : datePickerVisible ? (
        <View style={styles.androidDatePickerBlock}>
          <DateTimePicker
            value={safeDate}
            mode="date"
            display="default"
            onChange={onDateChange}
          />
          <DateTimePicker
            value={safeDate}
            mode="time"
            display="default"
            onChange={onTimeChange}
          />
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.operationFieldRow, { borderBottomColor: colors.divider }]}
        activeOpacity={0.7}
        onPress={onOpenTagsPicker}
      >
        <Text style={[styles.operationFieldLabel, { color: secondaryTextColor }]}>Метки</Text>
        <View style={[styles.operationFieldValueWithIcon, styles.tagsValueWrapper]}>
          {renderTagsValue()}
        </View>
      </TouchableOpacity>

      {!isTransfer ? (
        <View style={[styles.operationFieldRow, { borderBottomColor: colors.divider }]}>
          <Text style={[styles.operationFieldLabel, { color: secondaryTextColor }]}>
            Получатель
          </Text>
          <TextInput
            style={[styles.operationFieldInput, { color: colors.textMain }]}
            placeholder="Добавьте получателя"
            placeholderTextColor={mutedTextColor}
            keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            value={draft.recipient}
            onChangeText={onRecipientChange}
            onFocus={onRecipientFocus}
            returnKeyType="done"
            autoCorrect={false}
          />
        </View>
      ) : null}

      <View style={[styles.operationFieldRow, { borderBottomColor: colors.divider }]}>
        <Text style={[styles.operationFieldLabel, { color: secondaryTextColor }]}>
          Примечание
        </Text>
        <TextInput
          ref={noteInputRef}
          style={[styles.operationFieldInput, { color: colors.textMain }]}
          placeholder="Добавьте примечание"
          placeholderTextColor={mutedTextColor}
          keyboardAppearance={colors.isDark ? 'dark' : 'light'}
          value={draft.note}
          onChangeText={onNoteChange}
          onFocus={onNoteFocus}
          returnKeyType="done"
          autoCorrect={false}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  operationDetailsBlock: {
    paddingHorizontal: 20,
    paddingTop: 0,
    paddingBottom: 20,
    backgroundColor: 'transparent',
    marginTop: 4,
  },
  datePickerCollapseWrapper: {
    marginHorizontal: -20,
    overflow: 'hidden',
  },
  datePickerBlock: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 6,
    paddingBottom: 14,
  },
  inlinePickerContainer: {
    width: '100%',
    paddingHorizontal: 16,
    alignItems: 'center',
    overflow: 'hidden',
  },
  inlinePicker: {
    alignSelf: 'center',
  },
  androidDatePickerBlock: {
    paddingVertical: 8,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 4,
  },
  timeLabel: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  compactTimePickerWrapper: {
    paddingHorizontal: 2,
    paddingVertical: 2,
    borderRadius: 12,
    overflow: 'hidden',
  },
  compactTimePicker: {
    minWidth: 120,
    height: 34,
  },
  timeDivider: {
    marginTop: 12,
    marginHorizontal: 20,
    height: StyleSheet.hairlineWidth,
  },
  operationFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  operationFieldLabel: {
    ...MODAL_TYPOGRAPHY.rowTitle,
    fontSize: 17,
    lineHeight: 23,
  },
  operationFieldValue: {
    ...MODAL_TYPOGRAPHY.rowTitle,
    fontSize: 17,
    lineHeight: 23,
  },
  operationFieldValueMuted: {
    ...MODAL_TYPOGRAPHY.rowTitle,
    fontSize: 17,
    lineHeight: 23,
  },
  operationFieldValueWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tagsValueWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  operationFieldCategoryIcon: {
    marginRight: 2,
  },
  operationFieldInput: {
    flex: 1,
    ...MODAL_TYPOGRAPHY.rowTitle,
    fontSize: 17,
    lineHeight: 23,
    textAlign: 'right',
    minWidth: 120,
    paddingVertical: 4,
  },
  tagsChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
  },
  tagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  tagBadgeIcon: {
    marginRight: 6,
  },
  tagBadgeText: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
  },
});

