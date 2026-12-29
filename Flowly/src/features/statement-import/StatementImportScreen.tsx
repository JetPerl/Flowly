import React, { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { StatementImportInitSkeleton } from '@/shared/ui';
import { ImportOperationRow } from './components/ImportOperationRow';
import { StatementPreviewHeader } from './components/StatementPreviewHeader';
import { StatementUploadStep } from './components/StatementUploadStep';
import { useStatementImport } from './hooks/useStatementImport';
import type { EditableImportItem } from './types';

export default function StatementImportScreen() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useSafeAreaInsets();
  const state = useStatementImport();

  const neutralPillBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const activePillBg = colors.isDark ? '#FFFFFF' : pagePalette.textPrimary;
  const activePillText = colors.isDark ? '#121417' : '#FFFFFF';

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
    );
  }, [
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
          <Ionicons name="calendar-outline" size={24} color={pagePalette.textSecondary} />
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

  const listFooter = useMemo(() => {
    const canConfirm = !state.isConfirming && state.selectedCount > 0;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={state.handleConfirmImport}
        disabled={!canConfirm}
        style={[
          styles.primaryButton,
          { backgroundColor: canConfirm ? activePillBg : neutralPillBg },
        ]}
      >
        {state.isConfirming ? (
          <ActivityIndicator color={pagePalette.textSecondary} />
        ) : (
          <Ionicons
            name="checkmark-done"
            size={20}
            color={canConfirm ? activePillText : pagePalette.textSecondary}
          />
        )}
        <Text
          style={[
            styles.primaryButtonText,
            { color: canConfirm ? activePillText : pagePalette.textSecondary },
          ]}
        >
          {state.isConfirming ? 'Импортируем...' : `Импортировать (${state.selectedCount})`}
        </Text>
      </TouchableOpacity>
    );
  }, [
    activePillBg,
    activePillText,
    neutralPillBg,
    pagePalette.textSecondary,
    state.handleConfirmImport,
    state.isConfirming,
    state.selectedCount,
  ]);

  if (state.loadingInit) {
    return (
      <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
        <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === 'ios' ? 24 : insets.bottom + 24 },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <StatementImportInitSkeleton />
        </ScrollView>
      </View>
    );
  }

  const canParse =
    !state.isParsing && Boolean(state.selectedAccountId) && Boolean(state.selectedFile);

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      {!state.preview ? (
        <StatementUploadStep
          selectedAccount={state.selectedAccount}
          selectedFile={state.selectedFile}
          isParsing={state.isParsing}
          canParse={canParse}
          bottomInset={insets.bottom}
          onOpenAccountPicker={state.openImportAccountPicker}
          onPickDocument={state.handlePickDocument}
          onParseStatement={state.handleParseStatement}
        />
      ) : (
        <FlatList
          style={styles.scroll}
          data={state.items}
          keyExtractor={keyExtractor}
          renderItem={renderOperationItem}
          ListHeaderComponent={listHeader ?? undefined}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === 'ios' ? 24 : insets.bottom + 24 },
          ]}
          contentInsetAdjustmentBehavior="automatic"
          indicatorStyle={colors.isDark ? 'white' : 'black'}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={30}
        />
      )}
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
    paddingTop: 12,
  },
  cardSpacing: {
    marginBottom: 14,
  },
  emptyBlockCard: {
    borderRadius: 22,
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
  primaryButton: {
    marginTop: 4,
    marginBottom: 12,
    height: 54,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
});

