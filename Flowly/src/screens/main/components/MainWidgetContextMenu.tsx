import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Button as SwiftUIButton,
  ContextMenu,
  Group,
  Host,
  RNHostView,
} from '@expo/ui/swift-ui';
import { contentShape, disabled, shapes } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { MOTION_DURATION, MOTION_EASING, useThemeColors } from '@/shared/theme';

const REMOVE_DELAY_MS = Platform.OS === 'ios' ? 150 : 0;
const REMOVE_DURATION_MS = MOTION_DURATION.expand;
const REMOVE_EASING = MOTION_EASING.standard;

export interface MainWidgetContextMenuProps {
  title: string;
  onRemove: () => void;
  marginBottom?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactElement;
}

export const MainWidgetContextMenu: React.FC<MainWidgetContextMenuProps> =
  React.memo(function MainWidgetContextMenu({
    title,
    onRemove,
    marginBottom = 0,
    style,
    children,
  }) {
    const colors = useThemeColors();
    const [isRemoving, setIsRemoving] = useState(false);
    const isRemovingRef = useRef(false);
    const onRemoveRef = useRef(onRemove);
    onRemoveRef.current = onRemove;

    const measuredHeight = useSharedValue(0);
    const marginBottomSV = useSharedValue(marginBottom);
    const isRemovingSV = useSharedValue(0);
    const removeProgress = useSharedValue(1);

    useEffect(() => {
      if (!isRemovingRef.current) {
        marginBottomSV.value = marginBottom;
      }
    }, [marginBottom, marginBottomSV]);

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (isRemovingRef.current) return;
        const height = event.nativeEvent.layout.height;
        if (Number.isFinite(height) && height > 0) {
          measuredHeight.value = height;
        }
      },
      [measuredHeight],
    );

    const commitRemove = useCallback(() => {
      onRemoveRef.current();
    }, []);

    const handleAnimatedRemove = useCallback(() => {
      if (isRemovingRef.current) return;
      if (measuredHeight.value <= 0) {
        commitRemove();
        return;
      }
      isRemovingRef.current = true;
      setIsRemoving(true);
      isRemovingSV.value = 1;
      removeProgress.value = withDelay(
        REMOVE_DELAY_MS,
        withTiming(
          0,
          { duration: REMOVE_DURATION_MS, easing: REMOVE_EASING },
          finished => {
            if (finished) {
              scheduleOnRN(commitRemove);
            }
          },
        ),
      );
    }, [commitRemove, isRemovingSV, measuredHeight, removeProgress]);

    const animatedContainerStyle = useAnimatedStyle(() => {
      if (isRemovingSV.value === 0) {
        return {
          marginBottom: marginBottomSV.value,
        };
      }
      const p = removeProgress.value;
      return {
        height: p * measuredHeight.value,
        marginBottom: p * marginBottomSV.value,
        opacity: interpolate(p, [0, 0.35, 1], [0, 0, 1], Extrapolation.CLAMP),
        transform: [
          {
            scale: interpolate(p, [0, 1], [0.94, 1], Extrapolation.CLAMP),
          },
        ],
      };
    });

    const handleAndroidLongPress = useCallback(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
        () => {},
      );
      Alert.alert(
        title,
        'Добавление новых виджетов пока недоступно',
        [
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: handleAnimatedRemove,
          },
          { text: 'Отмена', style: 'cancel' },
        ],
        { userInterfaceStyle: colors.isDark ? 'dark' : 'light' },
      );
    }, [colors.isDark, handleAnimatedRemove, title]);

    return (
      <Animated.View
        onLayout={handleLayout}
        pointerEvents={isRemoving ? 'none' : 'auto'}
        style={[
          style,
          isRemoving && styles.clipping,
          animatedContainerStyle,
        ]}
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
                    contentShape(
                      shapes.roundedRectangle({ cornerRadius: 24 }),
                      'contextMenuPreview',
                    ),
                  ]}
                >
                  <RNHostView matchContents={{ vertical: true }} boundedByHost>
                    {children}
                  </RNHostView>
                </Group>
              </ContextMenu.Trigger>
              <ContextMenu.Items>
                <SwiftUIButton
                  label="Добавить новый виджет"
                  systemImage="plus.square.on.square"
                  modifiers={[disabled(true)]}
                  onPress={() => {}}
                />
                <SwiftUIButton
                  label="Удалить"
                  systemImage="trash"
                  role="destructive"
                  onPress={handleAnimatedRemove}
                />
              </ContextMenu.Items>
            </ContextMenu>
          </Host>
        ) : (
          <Pressable
            delayLongPress={350}
            onLongPress={handleAndroidLongPress}
          >
            {children}
          </Pressable>
        )}
      </Animated.View>
    );
  });

const styles = StyleSheet.create({
  host: {
    width: '100%',
  },
  clipping: {
    overflow: 'hidden',
  },
});
