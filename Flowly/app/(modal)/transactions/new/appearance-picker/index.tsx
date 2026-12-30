import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  DEFAULT_CATEGORY_COLOR,
  ENTITY_COLORS,
  getIconPackSections,
  resolveTagIconGlyph,
  type AppearanceEntity,
  type IconPackDefinition,
} from '@/components/crud/entityConstants';
import { usePickerSessionStore } from '@/features/pickers';
import {
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import { createModalHeaderButtons, getModalSaveAccentColor } from '@/shared/ui';

type PickerMode = 'icon' | 'color' | 'both';

const APPEARANCE_SEGMENT_LABELS = ['Иконка', 'Цвет'];

const NativeSegmentedControl = SegmentedControl as React.ComponentType<{
  values: string[];
  selectedIndex: number;
  appearance: 'dark' | 'light';
  onChange: (event: { nativeEvent: { selectedSegmentIndex: number } }) => void;
  style?: object;
}>;

const PREVIEW_ICONS_COUNT = 10;
const GARLAND_TICK_MS = 80;
const GARLAND_STEP_PER_TICK = 0.045;
const GARLAND_ICON_PHASE_GAP = 0.32;

const GARLAND_SPECTRUM: ReadonlyArray<[number, number, number]> = [
  [245, 202, 56],  // golden yellow
  [245, 150, 28],  // warm orange
  [235, 85, 40],   // coral red
  [236, 98, 143],  // rose pink
  [154, 93, 240],  // violet
  [56, 72, 229],   // indigo
  [19, 146, 223],  // azure blue
  [26, 183, 141],  // emerald
  [46, 159, 78],   // fresh green
  [154, 214, 52],  // lime
];

function sampleGarlandColor(position: number): string {
  const len = GARLAND_SPECTRUM.length;
  const wrapped = ((position % len) + len) % len;
  const i0 = Math.floor(wrapped);
  const i1 = (i0 + 1) % len;
  const t = wrapped - i0;
  const c0 = GARLAND_SPECTRUM[i0];
  const c1 = GARLAND_SPECTRUM[i1];
  const r = Math.round(c0[0] + (c1[0] - c0[0]) * t);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * t);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

export default function AppearancePickerModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const mode: PickerMode =
    params.mode === 'icon' || params.mode === 'color' || params.mode === 'both'
      ? params.mode
      : 'both';
  const entity: AppearanceEntity =
    params.entity === 'account' || params.entity === 'category' || params.entity === 'tag'
      ? params.entity
      : 'category';
  const initialIcon =
    typeof params.selectedIcon === 'string' && params.selectedIcon.trim()
      ? params.selectedIcon.trim()
      : entity === 'account'
        ? 'wallet'
        : entity === 'tag'
          ? 'tag'
          : 'other-1';
  const supportsDefaultColor = entity === 'category' || entity === 'tag';
  const rawSelectedColor =
    typeof params.selectedColor === 'string'
      ? params.selectedColor.trim()
      : '';
  const initialColor = rawSelectedColor
    ? rawSelectedColor
    : supportsDefaultColor
      ? DEFAULT_CATEGORY_COLOR
      : ENTITY_COLORS[0];

  const resolveAppearancePicker = usePickerSessionStore(s => s.resolveAppearancePicker);
  const cancelAppearancePicker = usePickerSessionStore(s => s.cancelAppearancePicker);

  const [activeTab, setActiveTab] = useState<'icon' | 'color'>(
    mode === 'color' ? 'color' : 'icon',
  );
  const selectedIcon = initialIcon;
  const [selectedColor, setSelectedColor] = useState<string>(initialColor);
  const [garlandPhase, setGarlandPhase] = useState(0);

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelAppearancePicker(sessionId);
    };
  }, [cancelAppearancePicker, sessionId]);

  // Smooth left-to-right color garland wave across icon pack previews while focused
  useFocusEffect(
    useCallback(() => {
      if (activeTab !== 'icon') return undefined;
      const timer = setInterval(() => {
        setGarlandPhase(prev => (prev + GARLAND_STEP_PER_TICK) % GARLAND_SPECTRUM.length);
      }, GARLAND_TICK_MS);
      return () => clearInterval(timer);
    }, [activeTab]),
  );

  const handleConfirmBoth = useCallback(() => {
    if (sessionId) {
      resolveAppearancePicker(sessionId, {
        icon: selectedIcon,
        color: selectedColor,
      });
    }
    router.back();
  }, [resolveAppearancePicker, router, selectedColor, selectedIcon, sessionId]);

  const handlePickColor = useCallback(
    (hex: string) => {
      setSelectedColor(hex);
      if (mode === 'color') {
        if (sessionId) {
          resolveAppearancePicker(sessionId, { color: hex });
        }
        router.back();
      }
    },
    [mode, resolveAppearancePicker, router, sessionId],
  );

  const handleOpenPack = useCallback(
    (pack: IconPackDefinition) => {
      router.push({
        pathname: '/transactions/new/appearance-picker/pack',
        params: {
          sessionId: sessionId ?? '',
          entity,
          packId: pack.id,
          packTitle: pack.title,
          selectedIcon,
          selectedColor,
          mode,
        },
      });
    },
    [entity, mode, router, selectedColor, selectedIcon, sessionId],
  );

  const sections = useMemo(() => getIconPackSections(entity), [entity]);

  const title =
    activeTab === 'color'
      ? 'Цвет'
      : mode === 'icon'
        ? 'Наборы иконок'
        : 'Оформление';

  const normalizedSelectedColor = selectedColor.trim().toUpperCase();

  const saveAccentColor = getModalSaveAccentColor(colors.isDark);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        ...(mode === 'both'
          ? {
              onSave: handleConfirmBoth,
              saveAccentColor,
            }
          : {}),
      }),
    [colors.textMain, handleConfirmBoth, mode, router, saveAccentColor],
  );

  const modalBg = modalPalette.background;

  let globalPackIdx = 0;

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title,
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          contentStyle: { backgroundColor: modalBg },
          ...headerButtons,
        }}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        {mode === 'both' ? (
          <View style={styles.segmentWrap}>
            <NativeSegmentedControl
              values={APPEARANCE_SEGMENT_LABELS}
              selectedIndex={activeTab === 'color' ? 1 : 0}
              appearance={colors.isDark ? 'dark' : 'light'}
              onChange={event =>
                setActiveTab(
                  event.nativeEvent.selectedSegmentIndex === 1 ? 'color' : 'icon',
                )
              }
              style={styles.segmentedControl}
            />
          </View>
        ) : null}

        {activeTab === 'color' ? (
          <View style={styles.colorGrid}>
            {supportsDefaultColor ? (
              <TouchableOpacity
                key="default-category-color"
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Стандартный цвет"
                accessibilityState={{
                  selected: normalizedSelectedColor === DEFAULT_CATEGORY_COLOR,
                }}
                onPress={() => handlePickColor(DEFAULT_CATEGORY_COLOR)}
                style={styles.colorSlot}
              >
                <View
                  style={[
                    styles.colorHalo,
                    normalizedSelectedColor === DEFAULT_CATEGORY_COLOR &&
                      styles.colorHaloSelected,
                    normalizedSelectedColor === DEFAULT_CATEGORY_COLOR && {
                      borderColor: modalPalette.isDark
                        ? 'rgba(255, 255, 255, 0.35)'
                        : 'rgba(15, 23, 42, 0.22)',
                      backgroundColor: modalBg,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.colorDot,
                      styles.defaultColorDot,
                      {
                        borderColor: modalPalette.isDark
                          ? 'rgba(255, 255, 255, 0.28)'
                          : 'rgba(15, 23, 42, 0.18)',
                      },
                    ]}
                  >
                    <View style={styles.defaultColorSplitWrap}>
                      <View
                        style={[styles.defaultColorHalf, styles.defaultColorLight]}
                      />
                      <View
                        style={[styles.defaultColorHalf, styles.defaultColorDark]}
                      />
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            ) : null}
            {ENTITY_COLORS.map(hex => {
              const isSelected = hex.toUpperCase() === normalizedSelectedColor;
              return (
                <TouchableOpacity
                  key={hex}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Цвет ${hex}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => handlePickColor(hex)}
                  style={styles.colorSlot}
                >
                  <View
                    style={[
                      styles.colorHalo,
                      isSelected && styles.colorHaloSelected,
                      isSelected && {
                        borderColor: `${hex}55`,
                        backgroundColor: modalBg,
                      },
                    ]}
                  >
                    <View style={[styles.colorDot, { backgroundColor: hex }]} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          sections.map(section => (
            <View key={section.id} style={styles.sectionBlock}>
              <Text style={[styles.sectionTitle, { color: modalPalette.textSecondary }]}>
                {section.title}
              </Text>
              <View
                style={[
                  styles.sectionCard,
                  {
                    backgroundColor: modalPalette.block,
                    borderColor: modalPalette.blockBorder,
                  },
                ]}
              >
                {section.packs.map((pack, packIndex) => {
                  const isLast = packIndex === section.packs.length - 1;
                  const previewIcons = pack.icons.slice(0, PREVIEW_ICONS_COUNT);
                  const packPhaseOffset = globalPackIdx * 1.65;
                  globalPackIdx += 1;
                  return (
                    <TouchableOpacity
                      key={pack.id}
                      activeOpacity={0.72}
                      onPress={() => handleOpenPack(pack)}
                      style={[
                        styles.packRow,
                        !isLast && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      <View style={styles.packHeader}>
                        <Text style={[styles.packTitle, { color: colors.textMain }]}>
                          {pack.title}
                        </Text>
                        <Text
                          style={[styles.packCount, { color: colors.textSecondary }]}
                        >
                          {' · '}
                          {pack.icons.length} шт.
                        </Text>
                      </View>
                      <View style={styles.previewRow}>
                        {previewIcons.map((iconName, idx) => {
                          const tint = sampleGarlandColor(
                            garlandPhase + packPhaseOffset - idx * GARLAND_ICON_PHASE_GAP,
                          );
                          return (
                            <View key={`${pack.id}-${iconName}`} style={styles.previewCell}>
                              {entity === 'tag' ? (
                                <Ionicons
                                  name={resolveTagIconGlyph(iconName)}
                                  size={25}
                                  color={tint}
                                />
                              ) : (
                                <CategoryIcon
                                  name={iconName}
                                  color={tint}
                                  backgroundColor="transparent"
                                  size={34}
                                />
                              )}
                            </View>
                          );
                        })}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 12,
    paddingBottom: 36,
  },
  segmentWrap: {
    marginBottom: 16,
  },
  segmentedControl: {
    width: '100%',
    height: 36,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 8,
  },
  colorSlot: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  colorHalo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorHaloSelected: {
    borderWidth: 5,
  },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  defaultColorDot: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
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
  sectionBlock: {
    marginBottom: 22,
  },
  sectionTitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginHorizontal: 14,
    marginBottom: 8,
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  packRow: {
    paddingHorizontal: 14,
    paddingVertical: 15,
  },
  packHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  packTitle: {
    ...MODAL_TYPOGRAPHY.secondary,
  },
  packCount: {
    ...MODAL_TYPOGRAPHY.secondary,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewCell: {
    width: 31,
    height: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
