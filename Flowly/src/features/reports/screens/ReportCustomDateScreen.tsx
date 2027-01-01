import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SurfaceCard } from '@/components/SurfaceCard';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  AnimatedChevron,
  BottomFeatheredBlur,
  CollapsibleSection,
  ModalPrimaryButton,
} from '@/shared/ui';
import { formatShortDateRu } from '../domain/reportSelectors';
import { useReportData } from '../hooks/useReportData';
import { useReportFilterStore } from '../store/reportFilterStore';

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;

function toStartOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function toEndOfDayMs(date: Date): number {
  const next = new Date(date);
  next.setHours(23, 59, 59, 999);
  return next.getTime();
}

export function ReportCustomDateScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isDark = colors.isDark;

  const { periodRange } = useReportData();
  const setCustomRange = useReportFilterStore(s => s.setCustomRange);

  useFocusEffect(
    useCallback(() => {
      useTabBarVisibilityStore.getState().setHidden(true);
      return () => {
        useTabBarVisibilityStore.getState().setHidden(false);
      };
    }, []),
  );

  const today = useMemo(() => {
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    return now;
  }, []);

  const [initialStartMs] = useState<number>(() =>
    toStartOfDay(new Date(periodRange.startMs)).getTime(),
  );
  const [initialEndMs] = useState<number>(() =>
    toStartOfDay(new Date(periodRange.endMs)).getTime(),
  );
  const [startDate, setStartDate] = useState<Date>(
    () => new Date(initialStartMs),
  );
  const [endDate, setEndDate] = useState<Date>(() => new Date(initialEndMs));
  const [expandedField, setExpandedField] = useState<'start' | 'end' | null>(
    () => (Platform.OS === 'ios' ? 'start' : null),
  );

  const hasChanges =
    toStartOfDay(startDate).getTime() !== initialStartMs ||
    toStartOfDay(endDate).getTime() !== initialEndMs;

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const bottomPadding = Math.max(insets.bottom + 14, 28);
  const footerHeight = 6 + 54 + bottomPadding;
  const bottomBlurHeight = 38 + 6 + 54 + bottomPadding;

  const inlinePickerWidth = Math.max(
    300,
    windowWidth - SCREEN_HORIZONTAL_PADDING * 2 - 16,
  );
  const inlinePickerMinHeight = Math.max(
    336,
    Math.round(inlinePickerWidth * 0.94),
  );
  const accentBlue = isDark ? '#60A5FA' : '#2563EB';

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
      isDark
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
    [isDark],
  );

  const androidVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      isDark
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
    [isDark],
  );

  const headerOptions = useMemo(
    () => ({
      title: '',
      headerShown: Platform.OS === 'ios',
      headerTransparent: true,
      headerShadowVisible: false,
      headerStyle: { backgroundColor: 'transparent' },
      headerTintColor: pagePalette.textPrimary,
      headerTitle: '',
      headerBackButtonDisplayMode: 'minimal' as const,
      headerUserInterfaceStyle: (isDark ? 'dark' : 'light') as 'dark' | 'light',
      contentStyle: { backgroundColor: pagePalette.background },
    }),
    [isDark, pagePalette.background, pagePalette.textPrimary],
  );

  const handleToggleField = useCallback((field: 'start' | 'end') => {
    Haptics.selectionAsync().catch(() => {});
    setExpandedField(prev => (prev === field ? null : field));
  }, []);

  const handleStartChange = useCallback(
    (event: DateTimePickerEvent, selected?: Date) => {
      if (Platform.OS !== 'ios') {
        setExpandedField(null);
      }
      if (event.type === 'dismissed' || !selected) return;
      const nextStart = toStartOfDay(selected);
      setStartDate(nextStart);
      if (nextStart.getTime() > endDate.getTime()) {
        setEndDate(nextStart);
      }
    },
    [endDate],
  );

  const handleEndChange = useCallback(
    (event: DateTimePickerEvent, selected?: Date) => {
      if (Platform.OS !== 'ios') {
        setExpandedField(null);
      }
      if (event.type === 'dismissed' || !selected) return;
      const nextEnd = toStartOfDay(selected);
      setEndDate(nextEnd);
      if (nextEnd.getTime() < startDate.getTime()) {
        setStartDate(nextEnd);
      }
    },
    [startDate],
  );

  const handleApply = useCallback(() => {
    const startMs = toStartOfDay(startDate).getTime();
    const endMs = toEndOfDayMs(endDate);
    setCustomRange({ startMs, endMs });
    Haptics.selectionAsync().catch(() => {});
    router.back();
  }, [endDate, router, setCustomRange, startDate]);

  const inlinePickerStyle = useMemo(
    () => ({
      width: inlinePickerWidth,
      minWidth: inlinePickerWidth,
      minHeight: inlinePickerMinHeight,
      alignSelf: 'center' as const,
    }),
    [inlinePickerMinHeight, inlinePickerWidth],
  );

  const renderCalendarCard = (
    value: Date,
    onChange: (event: DateTimePickerEvent, date?: Date) => void,
  ) => (
    <View style={styles.calendarSpacer}>
      <SurfaceCard
        variant="solid"
        contentStyle={styles.calendarCardContent}
      >
        <DateTimePicker
          value={value}
          mode="date"
          display="inline"
          themeVariant={isDark ? 'dark' : 'light'}
          locale="ru-RU"
          maximumDate={today}
          accentColor={accentBlue}
          onChange={onChange}
          style={inlinePickerStyle}
        />
      </SurfaceCard>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen options={headerOptions} />

      <Animated.ScrollView
        style={styles.scroll}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        scrollIndicatorInsets={{ top: headerHeight, bottom: footerHeight }}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        indicatorStyle={isDark ? 'white' : 'black'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: footerHeight + 24,
          },
        ]}
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
            Настраиваемый период
          </Text>
        </Animated.View>

        <View style={styles.cardsStack}>
          {/* Start date accordion card */}
          <View>
            <SurfaceCard variant="solid" contentStyle={styles.dateCardContent}>
              <Pressable
                onPress={() => handleToggleField('start')}
                accessibilityRole="button"
                accessibilityLabel={`Дата начала: ${formatShortDateRu(startDate.getTime())}`}
                accessibilityState={{ expanded: expandedField === 'start' }}
                style={({ pressed }) => [
                  styles.dateRow,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.dateTextCol}>
                  <Text
                    style={[
                      styles.dateLabel,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    Дата начала
                  </Text>
                  <Text
                    style={[
                      styles.dateValue,
                      { color: pagePalette.textPrimary },
                    ]}
                  >
                    {formatShortDateRu(startDate.getTime())}
                  </Text>
                </View>
                <AnimatedChevron
                  expanded={expandedField === 'start'}
                  size={18}
                  color={pagePalette.textSecondary}
                />
              </Pressable>
            </SurfaceCard>

            {Platform.OS === 'ios' ? (
              <CollapsibleSection
                expanded={expandedField === 'start'}
                lazy
                unmountOnCollapse
              >
                {renderCalendarCard(startDate, handleStartChange)}
              </CollapsibleSection>
            ) : null}
          </View>

          {/* End date accordion card */}
          <View>
            <SurfaceCard variant="solid" contentStyle={styles.dateCardContent}>
              <Pressable
                onPress={() => handleToggleField('end')}
                accessibilityRole="button"
                accessibilityLabel={`Действует до: ${formatShortDateRu(endDate.getTime())}`}
                accessibilityState={{ expanded: expandedField === 'end' }}
                style={({ pressed }) => [
                  styles.dateRow,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.dateTextCol}>
                  <Text
                    style={[
                      styles.dateLabel,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    Действует до
                  </Text>
                  <Text
                    style={[
                      styles.dateValue,
                      { color: pagePalette.textPrimary },
                    ]}
                  >
                    {formatShortDateRu(endDate.getTime())}
                  </Text>
                </View>
                <AnimatedChevron
                  expanded={expandedField === 'end'}
                  size={18}
                  color={pagePalette.textSecondary}
                />
              </Pressable>
            </SurfaceCard>

            {Platform.OS === 'ios' ? (
              <CollapsibleSection
                expanded={expandedField === 'end'}
                lazy
                unmountOnCollapse
              >
                {renderCalendarCard(endDate, handleEndChange)}
              </CollapsibleSection>
            ) : null}
          </View>
        </View>
      </Animated.ScrollView>

      {Platform.OS !== 'ios' && expandedField !== null ? (
        <DateTimePicker
          value={expandedField === 'start' ? startDate : endDate}
          mode="date"
          display="default"
          maximumDate={today}
          onChange={
            expandedField === 'start' ? handleStartChange : handleEndChange
          }
        />
      ) : null}

      {/* Unified frosted header backdrop + compact title */}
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
                tint={
                  isDark
                    ? 'systemChromeMaterialDark'
                    : 'systemChromeMaterialLight'
                }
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
          <Text
            style={[styles.compactTitle, { color: pagePalette.textPrimary }]}
            numberOfLines={1}
          >
            Настраиваемый период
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
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [
              styles.androidBackBtn,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="arrow-back"
              size={24}
              color={pagePalette.textPrimary}
            />
          </Pressable>
        </View>
      ) : null}

      {/* Pinned bottom CTA */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomDock, { paddingBottom: bottomPadding }]}
      >
        <BottomFeatheredBlur
          height={bottomBlurHeight}
          bottomOffset={-bottomPadding}
          tone="page"
        />
        <View style={styles.bottomBtnWrap}>
          <ModalPrimaryButton
            label="Задать период"
            disabled={!hasChanges}
            onPress={handleApply}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
    marginBottom: 16,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  cardsStack: {
    gap: 14,
  },
  calendarSpacer: {
    marginTop: 14,
  },
  dateCardContent: {
    overflow: 'hidden',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  dateTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dateLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
  },
  dateValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
    fontVariant: ['tabular-nums'],
  },
  calendarCardContent: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'center',
    overflow: 'hidden',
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
    paddingHorizontal: 64,
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  androidHeaderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  androidBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 6,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    zIndex: 15,
  },
  bottomBtnWrap: {
    width: '100%',
  },
  pressed: {
    opacity: 0.72,
  },
});

export default ReportCustomDateScreen;

