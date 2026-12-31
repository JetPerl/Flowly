import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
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
  MOTION_DURATION,
  MOTION_EASING,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { AccountResponse } from '@/types/account';
import { getOperationTitle, type HistoryItem } from '@/utils/operationHelpers';

const IOS_CONTEXT_MENU_DISMISS_MS = 220;
const OPERATION_ROW_EASING = MOTION_EASING.standard;

export const OPERATION_ROW_LAYOUT = LinearTransition.duration(
  MOTION_DURATION.standard,
).easing(OPERATION_ROW_EASING);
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
  operationsMaxCount?: OperationsMaxCount;
  isSlideActive: boolean;
  rowWidth?: number;
  enableLayoutAnimation?: boolean;
  useInlinePreview?: boolean;
  previewSurfaceColor?: string;
  deferNativeMenu?: boolean;
  renderRow?: (
    item: HistoryItem,
    options: { isPreview: boolean },
  ) => React.ReactElement;
  onPress: (item: HistoryItem) => void;
  onChangeMaxCount?: (count: OperationsMaxCount) => void;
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
    rowWidth,
    enableLayoutAnimation,
    useInlinePreview = false,
    previewSurfaceColor,
    deferNativeMenu = false,
    renderRow,
    onPress,
    onChangeMaxCount,
    onTogglePin,
    onDuplicate,
    onHide,
    onDelete,
    showDivider = false,
    dividerColor,
  }) {
    const showMaxCountPicker =
      operationsMaxCount !== undefined && onChangeMaxCount !== undefined;
    const shouldAnimateLayout = enableLayoutAnimation ?? isSlideActive;
    const colors = useThemeColors();
    const pagePalette = usePagePalette();
    const { width: windowWidth } = useWindowDimensions();
    const fallbackPreviewWidth = Math.max(
      240,
      windowWidth - SCREEN_HORIZONTAL_PADDING * 2,
    );
    const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
    const measuredHeightRef = useRef(0);
    const deferredOnceRef = useRef(deferNativeMenu);
    if (deferNativeMenu) {
      deferredOnceRef.current = true;
    }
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

    const handlePlainRowLayout = useCallback((event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight > 0) {
        measuredHeightRef.current = nextHeight;
      }
    }, []);

    const effectiveWidth = rowWidth ?? measuredWidth ?? fallbackPreviewWidth;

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
        if (!onChangeMaxCount || operationsMaxCount === undefined) return;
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
      if (!onChangeMaxCount || operationsMaxCount === undefined) return;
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
      const actions = [
        ...(showMaxCountPicker
          ? [
              {
                text: `Количество: до ${operationsMaxCount}`,
                onPress: handleAndroidOpenCountPicker,
              },
            ]
          : []),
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
          style: 'destructive' as const,
          onPress: openDeleteConfirmAlert,
        },
        { text: 'Отмена', style: 'cancel' as const },
      ];
      Alert.alert(title, undefined, actions, {
        userInterfaceStyle: colors.isDark ? 'dark' : 'light',
      });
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
      showMaxCountPicker,
      title,
    ]);

    const triggerRowContent = renderRow ? (
      renderRow(item, { isPreview: false })
    ) : (
      <OperationRow
        item={item}
        accountsById={accountsById}
        showDivider={false}
        dateDisplay="full"
        displayAttributes={displayAttributes}
      />
    );

    const iosHostStyle = deferredOnceRef.current
      ? [
          styles.host,
          { minHeight: measuredHeightRef.current > 0 ? measuredHeightRef.current : 72 },
        ]
      : styles.host;

    const triggerModifiers = useInlinePreview
      ? [
          contentShape(shapes.rectangle()),
          contentShape(
            shapes.roundedRectangle({ cornerRadius: 16 }),
            'contextMenuPreview',
          ),
          onTapGesture(handlePress),
        ]
      : [contentShape(shapes.rectangle()), onTapGesture(handlePress)];

    const innerContent = (
      <>
        {Platform.OS === 'ios' ? (
          deferNativeMenu ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handlePress}
              onLayout={handlePlainRowLayout}
              style={styles.triggerSurface}
            >
              {triggerRowContent}
            </TouchableOpacity>
          ) : (
            <Host
              matchContents={{ vertical: true }}
              colorScheme={colors.isDark ? 'dark' : 'light'}
              ignoreSafeArea="all"
              style={iosHostStyle}
            >
              <ContextMenu>
                <ContextMenu.Trigger>
                  <Group modifiers={triggerModifiers}>
                    <RNHostView matchContents={{ vertical: true }} boundedByHost>
                      <View
                        style={[
                          styles.triggerSurface,
                          { width: effectiveWidth },
                          useInlinePreview && {
                            backgroundColor:
                              previewSurfaceColor ?? pagePalette.block,
                          },
                        ]}
                      >
                        {triggerRowContent}
                      </View>
                    </RNHostView>
                  </Group>
                </ContextMenu.Trigger>
                {!useInlinePreview ? (
                  <ContextMenu.Preview>
                    <RNHostView matchContents>
                      <View
                        style={[
                          styles.previewSurface,
                          {
                            width: effectiveWidth,
                            backgroundColor: pagePalette.blockElevated,
                          },
                        ]}
                      >
                        {renderRow ? (
                          renderRow(item, { isPreview: true })
                        ) : (
                          <OperationRow
                            item={item}
                            accountsById={accountsById}
                            showDivider={false}
                            dateDisplay="full"
                            displayAttributes={displayAttributes}
                          />
                        )}
                      </View>
                    </RNHostView>
                  </ContextMenu.Preview>
                ) : null}
                <ContextMenu.Items>
                  {showMaxCountPicker ? (
                    <>
                      <Section>
                        <Menu
                          label="Количество: до"
                          systemImage="line.3.horizontal"
                        >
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
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </ContextMenu.Items>
              </ContextMenu>
            </Host>
          )
        ) : renderRow ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handlePress}
            onLongPress={handleAndroidLongPress}
          >
            {renderRow(item, { isPreview: false })}
          </TouchableOpacity>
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
      </>
    );

    const rootOnLayout =
      Platform.OS === 'ios' && rowWidth === undefined ? handleLayout : undefined;

    if (enableLayoutAnimation === false) {
      return (
        <View style={styles.root} onLayout={rootOnLayout}>
          {innerContent}
        </View>
      );
    }

    return (
      <Animated.View
        style={styles.root}
        onLayout={rootOnLayout}
        layout={shouldAnimateLayout ? OPERATION_ROW_LAYOUT : undefined}
        entering={shouldAnimateLayout ? OPERATION_ROW_ENTERING : undefined}
        exiting={shouldAnimateLayout ? OPERATION_ROW_EXITING : undefined}
      >
        {innerContent}
      </Animated.View>
    );
  });

const styles = StyleSheet.create({
  root: {
    width: '100%',
  },
  host: {
    width: '100%',
  },
  triggerSurface: {
    overflow: 'hidden',
  },
  previewSurface: {
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 74,
    marginRight: 16,
  },
});
