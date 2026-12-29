import React, { useCallback, useMemo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Sortable, {
  type SortableGridDragEndCallback,
  type SortableGridRenderItem,
} from 'react-native-sortables';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { MainScreenBlockId } from '../domain/mainScreenSettings';
import { useMainScreenSettingsStore } from '../store/mainScreenSettingsStore';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];
type FontAwesome6Name = React.ComponentProps<typeof FontAwesome6>['name'];

type BlockIconSpec =
  | { family: 'ionicons'; name: IoniconsName; size?: number }
  | { family: 'fontawesome6'; name: FontAwesome6Name; size?: number };

function renderBlockIcon(spec: BlockIconSpec, color: string) {
  if (spec.family === 'fontawesome6') {
    return (
      <FontAwesome6
        name={spec.name}
        size={spec.size ?? 19}
        color={color}
      />
    );
  }
  return <Ionicons name={spec.name} size={spec.size ?? 20} color={color} />;
}

const BLOCK_META: Record<
  MainScreenBlockId,
  { label: string; subtitle: string; icon: BlockIconSpec }
> = {
  operations: {
    label: 'Список операций',
    subtitle: 'Последние операции по счетам',
    icon: { family: 'fontawesome6', name: 'bars', size: 19 },
  },
  spendingChart: {
    label: 'График расходов',
    subtitle: 'Динамика трат за текущий месяц',
    icon: { family: 'ionicons', name: 'bar-chart', size: 20 },
  },
  accountGroups: {
    label: 'Общее состояние',
    subtitle: 'Баланс по группам счетов',
    icon: { family: 'fontawesome6', name: 'coins', size: 19 },
  },
};

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;

export interface MainScreenBlockOrderContentProps {
  isDefaultOrder?: boolean;
  onResetOrder?: () => void;
}

export function MainScreenBlockOrderContent({
  isDefaultOrder = true,
  onResetOrder,
}: MainScreenBlockOrderContentProps = {}) {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const scrollableRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const blockOrder = useMainScreenSettingsStore(s => s.settings.blockOrder);
  const visibleBlocks = useMainScreenSettingsStore(
    s => s.settings.visibleBlocks,
  );
  const setBlockOrder = useMainScreenSettingsStore(s => s.setBlockOrder);

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const blurTint = colors.isDark ? 'dark' : 'default';
  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      unifiedRevealProgress.value = interpolate(
        y,
        [UNIFIED_HEADER_START, UNIFIED_HEADER_END],
        [0, 1],
        Extrapolation.CLAMP,
      );
    },
  });

  const largeTitleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [1, 0.94],
          Extrapolation.CLAMP,
        ),
      },
      {
        translateY: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [0, -6],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const unifiedHeaderAnimatedStyle = useAnimatedStyle(() => ({
    opacity: unifiedRevealProgress.value,
    transform: [
      { translateY: interpolate(unifiedRevealProgress.value, [0, 1], [-10, 0]) },
    ],
  }));

  const progressiveBlurBands = useMemo(
    () => [
      { key: 'b1', height: Math.max(0, headerHeight - 44), intensity: 16 },
      { key: 'b2', height: Math.max(0, headerHeight - 32), intensity: 14 },
      { key: 'b3', height: Math.max(0, headerHeight - 20), intensity: 11 },
      { key: 'b4', height: Math.max(0, headerHeight - 10), intensity: 8 },
      { key: 'b5', height: Math.max(0, headerHeight - 2), intensity: 6 },
      { key: 'b6', height: headerHeight + 5, intensity: 4 },
      { key: 'b7', height: headerHeight + 11, intensity: 3 },
      { key: 'b8', height: headerHeight + 17, intensity: 2 },
      { key: 'b9', height: headerHeight + 22, intensity: 1 },
    ],
    [headerHeight],
  );

  const headerVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.88)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.48)',
            'rgba(0, 0, 0, 0.28)',
            'rgba(0, 0, 0, 0.14)',
            'rgba(0, 0, 0, 0.06)',
            'rgba(0, 0, 0, 0.02)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.88)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.48)',
            'rgba(245, 246, 250, 0.28)',
            'rgba(245, 246, 250, 0.14)',
            'rgba(245, 246, 250, 0.06)',
            'rgba(245, 246, 250, 0.02)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const androidVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.98)',
            'rgba(0, 0, 0, 0.94)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.34)',
            'rgba(0, 0, 0, 0.08)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.98)',
            'rgba(245, 246, 250, 0.94)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.34)',
            'rgba(245, 246, 250, 0.08)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const handleReorderBlocks = useCallback<
    SortableGridDragEndCallback<MainScreenBlockId>
  >(
    ({ data, fromIndex, toIndex }) => {
      if (fromIndex === toIndex || data.length === 0) return;
      setBlockOrder(data);
    },
    [setBlockOrder],
  );

  const blockKeyExtractor = useCallback(
    (item: MainScreenBlockId) => item,
    [],
  );

  const renderBlockItem = useCallback<
    SortableGridRenderItem<MainScreenBlockId>
  >(
    ({ item }) => {
      const meta = BLOCK_META[item];
      const isVisible = item === 'operations' || visibleBlocks[item];

      return (
        <View
          style={[
            styles.sortableRow,
            { backgroundColor: pagePalette.block },
          ]}
        >
          <View style={[styles.rowLeft, !isVisible && styles.dimmed]}>
            <View style={styles.rowIconSlot}>
              {renderBlockIcon(meta.icon, pagePalette.textPrimary)}
            </View>
            <View style={styles.rowTextCol}>
              <Text
                style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
              >
                {meta.label}
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  { color: pagePalette.textSecondary },
                ]}
              >
                {isVisible ? meta.subtitle : `${meta.subtitle} · Скрыт`}
              </Text>
            </View>
          </View>

          <Sortable.Handle>
            <View
              style={styles.dragHandle}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Переместить ${meta.label}`}
            >
              <Ionicons
                name="reorder-three"
                size={22}
                color={pagePalette.textSecondary}
              />
            </View>
          </Sortable.Handle>
        </View>
      );
    },
    [
      pagePalette.block,
      pagePalette.textPrimary,
      pagePalette.textSecondary,
      visibleBlocks,
    ],
  );

  return (
    <View
      style={[styles.container, { backgroundColor: pagePalette.background }]}
    >
      <Animated.ScrollView
        ref={scrollableRef}
        style={styles.flex}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
          },
        ]}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
            Порядок блоков
          </Text>
        </Animated.View>

        <View
          style={[
            styles.card,
            styles.sortableCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          <Sortable.Grid
            columns={1}
            data={blockOrder}
            keyExtractor={blockKeyExtractor}
            renderItem={renderBlockItem}
            scrollableRef={scrollableRef}
            customHandle
            sortEnabled
            itemEntering={null}
            itemExiting={null}
            dragActivationDelay={0}
            activeItemScale={1.01}
            activeItemOpacity={0.96}
            hapticsEnabled
            onDragEnd={handleReorderBlocks}
          />
        </View>
      </Animated.ScrollView>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.unifiedHeaderOverlay,
          { height: headerFeatherHeight },
          unifiedHeaderAnimatedStyle,
        ]}
      >
        {Platform.OS === 'ios' ? (
          <>
            {progressiveBlurBands.map(band => (
              <BlurView
                key={band.key}
                intensity={band.intensity}
                tint={blurTint}
                pointerEvents="none"
                style={[styles.blurFill, { height: band.height }]}
              />
            ))}
            <LinearGradient
              pointerEvents="none"
              colors={headerVeilColors}
              locations={[0, 0.34, 0.52, 0.66, 0.77, 0.86, 0.93, 1]}
              style={[styles.blurFill, { height: headerFeatherHeight }]}
            />
          </>
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={androidVeilColors}
            locations={[0, 0.45, 0.66, 0.8, 0.91, 1]}
            style={[styles.blurFill, { height: headerFeatherHeight }]}
          />
        )}

        <View
          pointerEvents="none"
          style={[
            styles.compactNavRow,
            { paddingTop: insets.top, height: headerHeight },
          ]}
        >
          <Text style={[styles.compactTitle, { color: pagePalette.textPrimary }]}>
            Порядок блоков
          </Text>
        </View>
      </Animated.View>

      {Platform.OS !== 'ios' ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.androidHeaderBar,
            { top: insets.top, height: NAV_ROW_HEIGHT },
          ]}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [
              styles.androidIconCircle,
              { backgroundColor: colors.iconSurface },
              pressed && styles.pressedFallback,
            ]}
          >
            <Ionicons
              name="arrow-back"
              size={20}
              color={pagePalette.textPrimary}
            />
          </Pressable>

          {!isDefaultOrder && onResetOrder ? (
            <Pressable
              onPress={onResetOrder}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Сбросить"
              style={({ pressed }) => [
                styles.androidIconCircle,
                { backgroundColor: colors.iconSurface },
                pressed && styles.pressedFallback,
              ]}
            >
              <Ionicons name="refresh" size={20} color={accentBlue} />
            </Pressable>
          ) : null}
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
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 16,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
    marginBottom: 4,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sortableCard: {
    paddingVertical: 8,
  },
  sortableRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  rowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  dimmed: {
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
  dragHandle: {
    width: 32,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  unifiedHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  blurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compactNavRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Platform.OS === 'ios' ? 0 : 72,
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.41,
  },
  androidHeaderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  androidIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedFallback: {
    opacity: 0.78,
  },
});

