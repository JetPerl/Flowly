import React, { type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Stack } from 'expo-router';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import Ionicons from '@expo/vector-icons/Ionicons';

type RawStackScreenOptions = Exclude<
  ComponentProps<typeof Stack>['screenOptions'],
  ((...args: never[]) => unknown) | undefined
>;

export type ModalHeaderScreenOptions = Partial<
  Pick<
    RawStackScreenOptions,
    'headerLeft' | 'headerRight' | 'unstable_headerLeftItems' | 'unstable_headerRightItems'
  >
>;

export interface ModalHeaderButtonsOptions {
  tintColor: string;
  onClose: () => void;
  onInfo?: () => void;
  onAdd?: () => void;
  onEdit?: () => void;
  isEditing?: boolean;
  onSave?: () => void;
  saveDisabled?: boolean;
  saveLoading?: boolean;
  saveAccentColor?: string;
  onReset?: () => void;
  resetLabel?: string;
  resetTintColor?: string;
  resetDisabled?: boolean;
  closeLabel?: string;
  infoLabel?: string;
  addLabel?: string;
  editLabel?: string;
  doneEditingLabel?: string;
  saveLabel?: string;
}

const DEFAULT_SAVE_ACCENT = '#2563EB';

export function getModalSaveAccentColor(isDark: boolean): string {
  return isDark ? '#3B82F6' : '#2563EB';
}

/**
 * Returns aligned modal header buttons:
 * - iOS: native UIBarButtonItems with SF Symbols (`xmark`, `plus`, `pencil`, `checkmark`)
 *   so icons sit centered inside iOS liquid-glass pills and twin `[+ | pencil]` groups.
 * - Android / Web: symmetric 36x36 centered Pressables with Ionicons.
 */
export function createModalHeaderButtons({
  tintColor,
  onClose,
  onInfo,
  onAdd,
  onEdit,
  isEditing = false,
  onSave,
  saveDisabled = false,
  saveLoading = false,
  saveAccentColor = DEFAULT_SAVE_ACCENT,
  onReset,
  resetLabel = 'Сбросить',
  resetTintColor,
  resetDisabled = false,
  closeLabel = 'Закрыть',
  infoLabel = 'Информация',
  addLabel = 'Добавить',
  editLabel = 'Редактировать',
  doneEditingLabel = 'Готово',
  saveLabel = 'Сохранить',
}: ModalHeaderButtonsOptions): ModalHeaderScreenOptions {
  if (Platform.OS === 'ios') {
    const hasRightActions = Boolean(onInfo || onAdd || onEdit || onSave || onReset);
    return {
      unstable_headerLeftItems: () => [
        {
          type: 'button',
          label: closeLabel,
          icon: {
            type: 'sfSymbol',
            name: 'xmark',
          },
          onPress: onClose,
        },
      ],
      ...(hasRightActions
        ? {
            unstable_headerRightItems: () => {
              if (onReset) {
                return [
                  {
                    type: 'button',
                    label: resetLabel,
                    tintColor: resetTintColor,
                    disabled: resetDisabled,
                    onPress: onReset,
                  },
                ];
              }

              if (onSave) {
                if (saveLoading) {
                  return [
                    {
                      type: 'custom',
                      element: (
                    <View
                      style={[
                        styles.saveCircle,
                        styles.saveCircleLoading,
                        { backgroundColor: saveAccentColor },
                      ]}
                    >
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        </View>
                      ),
                      hidesSharedBackground: true,
                    },
                  ];
                }
                return [
                  {
                    type: 'button',
                    label: saveLabel,
                    icon: {
                      type: 'sfSymbol',
                      name: 'checkmark',
                    },
                    variant: 'prominent',
                    tintColor: saveAccentColor,
                    disabled: saveDisabled,
                    onPress: onSave,
                  },
                ];
              }

              const items: NonNullable<
                ReturnType<
                  NonNullable<ModalHeaderScreenOptions['unstable_headerRightItems']>
                >
              > = [];

              if (onInfo) {
                items.push({
                  type: 'button',
                  label: infoLabel,
                  icon: {
                    type: 'sfSymbol',
                    name: isLiquidGlassAvailable() ? 'info' : 'info.circle',
                  },
                  onPress: onInfo,
                });
              }

              if (onAdd) {
                items.push({
                  type: 'button',
                  label: addLabel,
                  icon: {
                    type: 'sfSymbol',
                    name: 'plus',
                  },
                  onPress: onAdd,
                });
              }

              if (onEdit) {
                items.push({
                  type: 'button',
                  label: isEditing ? doneEditingLabel : editLabel,
                  icon: {
                    type: 'sfSymbol',
                    name: isEditing ? 'checkmark' : 'pencil',
                  },
                  variant: isEditing ? 'prominent' : 'plain',
                  tintColor: isEditing ? saveAccentColor : undefined,
                  onPress: onEdit,
                });
              }

              return items;
            },
          }
        : {}),
    };
  }

  const hasRightActions = Boolean(onInfo || onAdd || onEdit || onSave || onReset);

  return {
    headerLeft: () => (
      <Pressable
        onPress={onClose}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        style={styles.iconButton}
      >
        <Ionicons name="close" size={24} color={tintColor} />
      </Pressable>
    ),
    ...(hasRightActions
      ? {
          headerRight: () => {
            if (onReset) {
              return (
                <Pressable
                  onPress={onReset}
                  disabled={resetDisabled}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={resetLabel}
                  style={[
                    styles.resetButton,
                    resetDisabled && styles.saveCircleDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.resetLabel,
                      { color: resetTintColor || tintColor },
                    ]}
                  >
                    {resetLabel}
                  </Text>
                </Pressable>
              );
            }

            if (onSave) {
              return (
                <Pressable
                  onPress={onSave}
                  disabled={saveDisabled || saveLoading}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={saveLabel}
                  style={[
                    styles.saveCircle,
                    { backgroundColor: saveAccentColor },
                    (saveDisabled || saveLoading) && styles.saveCircleDisabled,
                  ]}
                >
                  {saveLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                  )}
                </Pressable>
              );
            }

            return (
              <View style={styles.rightRow}>
                {onInfo ? (
                  <Pressable
                    onPress={onInfo}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={infoLabel}
                    style={styles.iconButton}
                  >
                    <Ionicons
                      name="information-circle-outline"
                      size={24}
                      color={tintColor}
                    />
                  </Pressable>
                ) : null}
                {onAdd ? (
                  <Pressable
                    onPress={onAdd}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={addLabel}
                    style={styles.iconButton}
                  >
                    <Ionicons name="add" size={26} color={tintColor} />
                  </Pressable>
                ) : null}
                {onEdit ? (
                  <Pressable
                    onPress={onEdit}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={isEditing ? doneEditingLabel : editLabel}
                    style={[
                      styles.iconButton,
                      isEditing && [
                        styles.activeEditPill,
                        { backgroundColor: saveAccentColor },
                      ],
                    ]}
                  >
                    <Ionicons
                      name={isEditing ? 'checkmark' : 'pencil'}
                      size={20}
                      color={isEditing ? '#FFFFFF' : tintColor}
                    />
                  </Pressable>
                ) : null}
              </View>
            );
          },
        }
      : {}),
  };
}

const styles = StyleSheet.create({
  iconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  activeEditPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  saveCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCircleLoading: {
    opacity: 0.7,
  },
  saveCircleDisabled: {
    opacity: 0.5,
  },
  resetButton: {
    paddingHorizontal: 8,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
});
