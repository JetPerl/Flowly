import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import {
  Button as SwiftUIButton,
  ContextMenu,
  Group,
  Host,
  Menu,
  Picker,
  RNHostView,
  Section,
  Text as SwiftUIText,
} from '@expo/ui/swift-ui';
import {
  contentShape,
  onTapGesture,
  pickerStyle,
  shapes,
  tag,
} from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { OperationRow } from '@/components/operations';
import {
  OPERATIONS_MAX_COUNT_OPTIONS,
  type OperationRowAttributes,
  type OperationsMaxCount,
} from '@/features/dashboard/domain/mainScreenSettings';
import {
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { AccountResponse } from '@/types/account';
import { getOperationTitle, type HistoryItem } from '@/utils/operationHelpers';

const IOS_CONTEXT_MENU_DISMISS_MS = 220;
const OPERATION_ROW_EASING = Easing.bezier(0.22, 1, 0.36, 1);

export const OPERATION_ROW_LAYOUT = LinearTransition.duration(260).easing(
  OPERATION_ROW_EASING,
);
export const OPERATION_ROW_ENTERING = FadeIn.duration(200)
  .delay(60)
  .easing(OPERATION_ROW_EASING);
export const OPERATION_ROW_EXITING = FadeOut.duration(90).easing(
  OPERATION_ROW_EASING,
);

export interface MainOperationContextMenuProps {
  item: HistoryItem;
  accountsById: Record<number, AccountResponse>;
  displayAttributes?: Partial<OperationRowAttributes>;
  operationsMaxCount: OperationsMaxCount;
  isSlideActive: boolean;
  onPress: (item: HistoryItem) => void;
  onChangeMaxCount: (count: OperationsMaxCount) => void;
  onTogglePin: (item: HistoryItem) => void;
  onDuplicate: (item: HistoryItem) => void;
  onHide: (item: HistoryItem) => void;
  onDelete: (item: HistoryItem) => void;
  showDivider?: boolean;
  dividerColor?: string;
}

export const MainOperationContextMenu: React.FC<MainOperationContextMenuProps> =
  React.memo(function MainOperationContextMenu({
    item,
    accountsById,
    displayAttributes,
    operationsMaxCount,
    isSlideActive,
    onPress,
    onChangeMaxCount,
    onTogglePin,
    onDuplicate,
    onHide,
    onDelete,
    showDivider = false,
    dividerColor,
  }) {
    const colors = useThemeColors();
    const pagePalette = usePagePalette();
    const { width: windowWidth } = useWindowDimensions();
    const fallbackPreviewWidth = Math.max(
      240,
      windowWidth - SCREEN_HORIZONTAL_PADDING * 2,
    );
    const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
    const isMountedRef = useRef(true);
    const isActionLockedRef = useRef(false);
    const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleLayout = useCallback((event: LayoutChangeEvent) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width);
      if (nextWidth > 0) {
        setMeasuredWidth(prev =>
          prev !== null && Math.abs(prev - nextWidth) <= 1 ? prev : nextWidth,
        );
      }
    }, []);

    const previewWidth = measuredWidth ?? fallbackPreviewWidth;

    const title = getOperationTitle(item);
    const isPinned = Boolean(item.isPinned);

    useEffect(() => {
      isMountedRef.current = true;
      return () => {
        isMountedRef.current = false;
        if (unlockTimerRef.current !== null) {
          clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = null;
        }
      };
    }, []);

    const scheduleIosMenuAction = useCallback(
      (action: () => void, options?: { requireMounted?: boolean }) => {
        if (Platform.OS !== 'ios') {
          action();
          return;
        }
        isActionLockedRef.current = true;
        if (unlockTimerRef.current !== null) {
          clearTimeout(unlockTimerRef.current);
        }
        unlockTimerRef.current = setTimeout(() => {
          unlockTimerRef.current = null;
          isActionLockedRef.current = false;
        }, IOS_CONTEXT_MENU_DISMISS_MS + 120);

        setTimeout(() => {
          isActionLockedRef.current = false;
          if (options?.requireMounted && !isMountedRef.current) {
            return;
          }
          action();
        }, IOS_CONTEXT_MENU_DISMISS_MS);
      },
      [],
    );

    const handlePress = useCallback(() => {
      if (isActionLockedRef.current) return;
      onPress(item);
    }, [item, onPress]);

    const handleDeleteConfirmed = useCallback(() => {
      onDelete(item);
    }, [item, onDelete]);

    const openDeleteConfirmAlert = useCallback(() => {
      Alert.alert(
        'Удалить операцию?',
        'Действие нельзя отменить.',
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: handleDeleteConfirmed,
          },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    }, [colors.isDark, handleDeleteConfirmed]);

    const handleIosChangeMaxCount = useCallback(
      (selection: number | string | null) => {
        const next = Number(selection) as OperationsMaxCount;
        if (
          !OPERATIONS_MAX_COUNT_OPTIONS.includes(next) ||
          next === operationsMaxCount
        ) {
          return;
        }
        scheduleIosMenuAction(() => onChangeMaxCount(next));
      },
      [onChangeMaxCount, operationsMaxCount, scheduleIosMenuAction],
    );

    const handleIosTogglePin = useCallback(() => {
      scheduleIosMenuAction(() => onTogglePin(item));
    }, [item, onTogglePin, scheduleIosMenuAction]);

    const handleIosDuplicate = useCallback(() => {
      scheduleIosMenuAction(() => onDuplicate(item), { requireMounted: true });
    }, [item, onDuplicate, scheduleIosMenuAction]);

    const handleIosHide = useCallback(() => {
      scheduleIosMenuAction(() => onHide(item));
    }, [item, onHide, scheduleIosMenuAction]);

    const handleIosDeletePress = useCallback(() => {
      scheduleIosMenuAction(openDeleteConfirmAlert, { requireMounted: true });
    }, [openDeleteConfirmAlert, scheduleIosMenuAction]);

    const handleAndroidOpenCountPicker = useCallback(() => {
      Alert.alert(
        'Количество: до',
        undefined,
        [
          ...OPERATIONS_MAX_COUNT_OPTIONS.map(count => ({
            text:
              count === operationsMaxCount ? `✓ ${count}` : String(count),
            onPress: () => {
              if (count !== operationsMaxCount) {
                onChangeMaxCount(count);
              }
            },
          })),
          { text: 'Отмена', style: 'cancel' as const },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    }, [colors.isDark, onChangeMaxCount, operationsMaxCount]);

    const handleAndroidLongPress = useCallback(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
        () => {},
      );
      Alert.alert(
        title,
        undefined,
        [
          {
            text: `Количество: до ${operationsMaxCount}`,
            onPress: handleAndroidOpenCountPicker,
          },
          {
            text: isPinned ? 'Открепить' : 'Закрепить',
            onPress: () => onTogglePin(item),
          },
          {
            text: 'Дублировать',
            onPress: () => onDuplicate(item),
          },
          {
            text: 'Скрыть',
            onPress: () => onHide(item),
          },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: openDeleteConfirmAlert,
          },
          { text: 'Отмена', style: 'cancel' },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    }, [
      colors.isDark,
      handleAndroidOpenCountPicker,
      isPinned,
      item,
      onDuplicate,
      onHide,
      onTogglePin,
      openDeleteConfirmAlert,
      operationsMaxCount,
      title,
    ]);

    return (
      <Animated.View
        onLayout={Platform.OS === 'ios' ? handleLayout : undefined}
        layout={isSlideActive ? OPERATION_ROW_LAYOUT : undefined}
        entering={isSlideActive ? OPERATION_ROW_ENTERING : undefined}
        exiting={isSlideActive ? OPERATION_ROW_EXITING : undefined}
      >
        {Platform.OS === 'ios' ? (
          <Host
            matchContents={{ vertical: true }}
            colorScheme={colors.isDark ? 'dark' : 'light'}
            ignoreSafeArea="all"
            style={styles.host}
          >
            <ContextMenu>
              <ContextMenu.Trigger>
                <Group
                  modifiers={[
                    contentShape(shapes.rectangle()),
                    onTapGesture(handlePress),
                  ]}
                >
                  <RNHostView matchContents={{ vertical: true }}>
                    <OperationRow
                      item={item}
                      accountsById={accountsById}
                      showDivider={false}
                      dateDisplay="full"
                      displayAttributes={displayAttributes}
                    />
                  </RNHostView>
                </Group>
              </ContextMenu.Trigger>
              {isSlideActive ? (
                <ContextMenu.Preview>
                  <RNHostView matchContents>
                    <View
                      style={[
                        styles.previewSurface,
                        {
                          width: previewWidth,
                          backgroundColor: pagePalette.blockElevated,
                        },
                      ]}
                    >
                      <OperationRow
                        item={item}
                        accountsById={accountsById}
                        showDivider={false}
                        dateDisplay="full"
                        displayAttributes={displayAttributes}
                      />
                    </View>
                  </RNHostView>
                </ContextMenu.Preview>
              ) : null}
              <ContextMenu.Items>
                <Section>
                  <Menu label="Количество: до" systemImage="line.3.horizontal">
                    <Picker
                      label=""
                      selection={operationsMaxCount}
                      onSelectionChange={handleIosChangeMaxCount}
                      modifiers={[pickerStyle('inline')]}
                    >
                      {OPERATIONS_MAX_COUNT_OPTIONS.map(count => (
                        <SwiftUIText key={count} modifiers={[tag(count)]}>
                          {String(count)}
                        </SwiftUIText>
                      ))}
                    </Picker>
                  </Menu>
                </Section>
                <Section>
                  <SwiftUIButton
                    label={isPinned ? 'Открепить' : 'Закрепить'}
                    systemImage={isPinned ? 'pin.slash' : 'pin'}
                    onPress={handleIosTogglePin}
                  />
                  <SwiftUIButton
                    label="Дублировать"
                    systemImage="doc.on.doc"
                    onPress={handleIosDuplicate}
                  />
                  <SwiftUIButton
                    label="Скрыть"
                    systemImage="eye.slash"
                    onPress={handleIosHide}
                  />
                  <SwiftUIButton
                    label="Удалить"
                    systemImage="trash"
                    role="destructive"
                    onPress={handleIosDeletePress}
                  />
                </Section>
              </ContextMenu.Items>
            </ContextMenu>
          </Host>
        ) : (
          <OperationRow
            item={item}
            accountsById={accountsById}
            onPress={handlePress}
            onLongPress={handleAndroidLongPress}
            showDivider={false}
            dateDisplay="full"
            displayAttributes={displayAttributes}
          />
        )}

        {showDivider ? (
          <View
            style={[
              styles.divider,
              { backgroundColor: dividerColor ?? colors.divider },
            ]}
          />
        ) : null}
      </Animated.View>
    );
  });

const styles = StyleSheet.create({
  host: {
    width: '100%',
  },
  previewSurface: {},
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 74,
    marginRight: 16,
  },
});
