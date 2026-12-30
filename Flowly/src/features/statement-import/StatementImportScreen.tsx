import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  ModalPrimaryButton,
  StatementImportInitSkeleton,
} from '@/shared/ui';
import { ImportOperationRow } from './components/ImportOperationRow';
import { StatementPreviewHeader } from './components/StatementPreviewHeader';
import { StatementUploadStep } from './components/StatementUploadStep';
import { useStatementImport } from './hooks/useStatementImport';
import type { EditableImportItem } from './types';

const NAV_ROW_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;

export default function StatementImportScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const state = useStatementImport();

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const hasPreview = Boolean(state.preview);
  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;
  const blurTint = colors.isDark ? 'dark' : 'default';

  useEffect(() => {
    scrollY.value = 0;
    unifiedRevealProgress.value = 0;
  }, [hasPreview, scrollY, state.loadingInit, unifiedRevealProgress]);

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

  const neutralPillBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 23, 42, 0.06)';

  const largeTitleNode = useMemo(
    () => (
      <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
        <Text style={[styles.largeTitle, { color: pagePalette.textPrimary }]}>
          Импорт выписки
        </Text>
      </Animated.View>
    ),
    [largeTitleAnimatedStyle, pagePalette.textPrimary],
  );

  const keyExtractor = useCallback((item: EditableImportItem) => String(item.index), []);

  const renderOperationItem = useCallback(
    ({ item, index }: ListRenderItemInfo<EditableImportItem>) => {
      if (!state.preview) return null;
      return (
        <ImportOperationRow
          item={item}
          isFirst={index === 0}
          isLast={index === state.items.length - 1}
          preview={state.preview}
          accountsById={state.accountsById}
          categoriesById={state.categoriesById}
          fallbackCurrency={state.fallbackCurrency}
          isDark={colors.isDark}
          textMain={pagePalette.textPrimary}
          textSecondary={pagePalette.textSecondary}
          dividerColor={colors.divider}
          neutralPillBg={neutralPillBg}
          warningBg={colors.warningSoft}
          warningText={colors.warning}
          onToggle={state.toggleItemSelected}
          onPress={state.handleOperationPress}
        />
      );
    },
    [
      colors.divider,
      colors.isDark,
      colors.warning,
      colors.warningSoft,
      neutralPillBg,
      pagePalette.textPrimary,
      pagePalette.textSecondary,
      state.accountsById,
      state.categoriesById,
      state.fallbackCurrency,
      state.handleOperationPress,
      state.items.length,
      state.preview,
      state.toggleItemSelected,
    ],
  );

  const listHeader = useMemo(() => {
    if (!state.preview) return null;
    return (
      <>
        {largeTitleNode}
        <StatementPreviewHeader
          preview={state.preview}
          importedAccount={state.accountsById[state.preview.accountId]}
          totalItemsCount={state.items.length}
          selectedCount={state.selectedCount}
          onResetToUpload={state.resetToUpload}
          onSelectWithoutDuplicates={state.selectWithoutDuplicates}
          onSelectAll={state.selectAllItems}
          onClearSelection={state.clearSelection}
        />
      </>
    );
  }, [
    largeTitleNode,
    state.accountsById,
    state.clearSelection,
    state.items.length,
    state.preview,
    state.resetToUpload,
    state.selectAllItems,
    state.selectWithoutDuplicates,
    state.selectedCount,
  ]);

  const listEmpty = useMemo(
    () => (
      <View
        style={[
          styles.emptyBlockCard,
          styles.cardSpacing,
          {
            backgroundColor: pagePalette.block,
            borderColor: pagePalette.blockBorder,
          },
        ]}
      >
        <View style={styles.emptyRow}>
          <Ionicons
            name="calendar-outline"
            size={24}
            color={pagePalette.textSecondary}
          />
          <Text style={[styles.emptyTitle, { color: pagePalette.textPrimary }]}>
            Операции отсутствуют
          </Text>
        </View>
      </View>
    ),
    [
      pagePalette.block,
      pagePalette.blockBorder,
      pagePalette.textPrimary,
      pagePalette.textSecondary,
    ],
  );

  const canConfirm = !state.isConfirming && state.selectedCount > 0;
  const confirmLabel = state.isConfirming
    ? 'Импортируем...'
    : `Импортировать (${state.selectedCount})`;
  const bottomBarPaddingBottom = Math.max(insets.bottom, 16) + 8;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;
  const previewBottomClearance = 54 + bottomBarPaddingBottom + 18;

  const canParse =
    !state.isParsing && Boolean(state.selectedAccountId) && Boolean(state.selectedFile);

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      {state.loadingInit ? (
        <Animated.ScrollView
          style={styles.scroll}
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
          showsVerticalScrollIndicator={false}
        >
          {largeTitleNode}
          <StatementImportInitSkeleton />
        </Animated.ScrollView>
      ) : !state.preview ? (
        <StatementUploadStep
          selectedAccount={state.selectedAccount}
          selectedFile={state.selectedFile}
          isParsing={state.isParsing}
          canParse={canParse}
          headerHeight={headerHeight}
          listTopPadding={listTopPadding}
          bottomInset={insets.bottom}
          onScroll={scrollHandler}
          largeTitleNode={largeTitleNode}
          onOpenAccountPicker={state.openImportAccountPicker}
          onPickDocument={state.handlePickDocument}
          onParseStatement={state.handleParseStatement}
        />
      ) : (
        <Animated.FlatList
          style={styles.scroll}
          data={state.items}
          keyExtractor={keyExtractor}
          renderItem={renderOperationItem}
          ListHeaderComponent={listHeader ?? undefined}
          ListEmptyComponent={listEmpty}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: listTopPadding,
              paddingBottom: previewBottomClearance,
            },
          ]}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          scrollIndicatorInsets={{
            top: headerHeight,
            bottom: 54 + bottomBarPaddingBottom,
          }}
          indicatorStyle={colors.isDark ? 'white' : 'black'}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={30}
        />
      )}

      {!state.loadingInit && hasPreview ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.bottomBar,
            { paddingBottom: bottomBarPaddingBottom },
          ]}
        >
          <BottomFeatheredBlur
            tone="page"
            height={bottomBlurHeight}
            bottomOffset={-bottomBarPaddingBottom}
          />
          <ModalPrimaryButton
            label={confirmLabel}
            loading={state.isConfirming}
            disabled={!canConfirm}
            onPress={state.handleConfirmImport}
            accessibilityLabel={confirmLabel}
          />
        </View>
      ) : null}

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
            Импорт выписки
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
        </View>
      ) : null}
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
  cardSpacing: {
    marginBottom: 14,
  },
  emptyBlockCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
    zIndex: 15,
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
