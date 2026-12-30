import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import type { AccountResponse } from '@/types';
import type { StatementPreviewResponse } from '@/types/statement';
import {
  formatMoney,
  formatPeriodRange,
  getAccountIconCircleBg,
  sanitizeUserWarnings,
} from '../domain/statementImportHelpers';

export interface StatementPreviewHeaderProps {
  preview: StatementPreviewResponse;
  importedAccount?: AccountResponse;
  totalItemsCount: number;
  selectedCount: number;
  onResetToUpload: () => void;
  onSelectWithoutDuplicates: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
}

export function StatementPreviewHeader({
  preview,
  importedAccount,
  totalItemsCount,
  selectedCount,
  onResetToUpload,
  onSelectWithoutDuplicates,
  onSelectAll,
  onClearSelection,
}: StatementPreviewHeaderProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const primaryColor = colors.primary;
  const warningBg = colors.warningSoft;
  const warningText = colors.warning;
  const successBg = colors.successSoft;
  const neutralPillBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const activePillBg = colors.isDark ? '#FFFFFF' : pagePalette.textPrimary;
  const activePillText = colors.isDark ? '#121417' : '#FFFFFF';
  const blockThemeStyle = {
    backgroundColor: pagePalette.block,
    borderColor: pagePalette.blockBorder,
  };

  const periodLabel = formatPeriodRange(preview.periodFrom, preview.periodTo);
  const isBalanceOk = Boolean(preview.summary?.isBalanceVerified);
  const hasDiscrepancy =
    preview.summary?.discrepancy !== null && preview.summary?.discrepancy !== undefined;
  const hasBalanceCheck = isBalanceOk || hasDiscrepancy;
  const hasOpeningOrClosing =
    (preview.summary?.openingBalance !== null && preview.summary?.openingBalance !== undefined) ||
    (preview.summary?.closingBalance !== null && preview.summary?.closingBalance !== undefined);
  const allSelected = totalItemsCount > 0 && selectedCount === totalItemsCount;
  const noneSelected = selectedCount === 0;
  const safeNotices = sanitizeUserWarnings(preview.warnings);
  const hasAttentionNotice = safeNotices.some(
    w =>
      w.toLowerCase().includes('валюта выписки') || w.toLowerCase().includes('нескольким счетам'),
  );

  return (
    <>
      <View style={[styles.blockCard, styles.bentoBlockSpacing, styles.sourceCardContent, blockThemeStyle]}>
        <View style={styles.sourceTopRow}>
          <View
            style={[
              styles.accountIconCircle,
              {
                backgroundColor: getAccountIconCircleBg(
                  importedAccount?.color,
                  colors.isDark,
                  colors.iconSurface,
                ),
              },
            ]}
          >
            <CategoryIcon
              name={importedAccount?.icon || 'wallet'}
              color={importedAccount?.color || colors.iconPrimary}
              backgroundColor="transparent"
              size={32}
            />
          </View>
          <View style={styles.sourceTextWrap}>
            <Text style={[styles.sourceBankTitle, { color: pagePalette.textPrimary }]} numberOfLines={1}>
              {preview.bankName || 'Банковская выписка'}
            </Text>
            <Text
              style={[styles.sourceMetaText, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {preview.accountName} ({preview.accountCurrency})
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onResetToUpload}
            hitSlop={6}
            style={[styles.replaceFilePill, { backgroundColor: neutralPillBg }]}
          >
            <Ionicons name="swap-horizontal" size={14} color={pagePalette.textPrimary} />
            <Text style={[styles.replaceFilePillText, { color: pagePalette.textPrimary }]}>Файл</Text>
          </TouchableOpacity>
        </View>

        {periodLabel || hasBalanceCheck ? (
          <View style={styles.sourceFooterRow}>
            {periodLabel ? (
              <View style={[styles.metaChip, { backgroundColor: neutralPillBg }]}>
                <Ionicons name="calendar-outline" size={13} color={pagePalette.textSecondary} />
                <Text
                  style={[styles.metaChipText, { color: pagePalette.textSecondary }]}
                  numberOfLines={1}
                >
                  {periodLabel}
                </Text>
              </View>
            ) : null}

            {hasBalanceCheck ? (
              <View
                style={[
                  styles.metaChip,
                  { backgroundColor: isBalanceOk ? successBg : warningBg },
                ]}
              >
                <Ionicons
                  name={isBalanceOk ? 'checkmark-circle' : 'warning'}
                  size={14}
                  color={isBalanceOk ? primaryColor : warningText}
                />
                <Text
                  style={[
                    styles.metaChipText,
                    { color: isBalanceOk ? primaryColor : warningText },
                  ]}
                  numberOfLines={1}
                >
                  {isBalanceOk
                    ? 'Баланс сошёлся'
                    : `Расхождение ${formatMoney(preview.summary?.discrepancy, preview.statementCurrency)}`}
                </Text>
              </View>
            ) : (
              <View style={[styles.metaChip, { backgroundColor: neutralPillBg }]}>
                <Ionicons
                  name="information-circle-outline"
                  size={14}
                  color={pagePalette.textSecondary}
                />
                <Text
                  style={[styles.metaChipText, { color: pagePalette.textSecondary }]}
                  numberOfLines={1}
                >
                  Остаток не указан
                </Text>
              </View>
            )}
          </View>
        ) : null}

        {hasOpeningOrClosing ? (
          <View style={styles.sourceFooterRow}>
            <Text
              style={[styles.metaChipText, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {`Остаток: ${
                preview.summary?.openingBalance !== null &&
                preview.summary?.openingBalance !== undefined
                  ? formatMoney(preview.summary.openingBalance, preview.statementCurrency)
                  : '—'
              } → ${
                preview.summary?.closingBalance !== null &&
                preview.summary?.closingBalance !== undefined
                  ? formatMoney(preview.summary.closingBalance, preview.statementCurrency)
                  : '—'
              }`}
            </Text>
          </View>
        ) : null}
      </View>

      {preview.summary ? (
        <View style={[styles.bentoRow, styles.bentoBlockSpacing]}>
          <View style={[styles.blockCard, styles.bentoHalfCard, styles.flowCardContent, blockThemeStyle]}>
            <View style={styles.flowHeaderRow}>
              <View style={[styles.flowIconBadge, { backgroundColor: successBg }]}>
                <Ionicons name="arrow-down" size={13} color={primaryColor} />
              </View>
              <Text style={[styles.flowLabel, { color: pagePalette.textSecondary }]} numberOfLines={1}>
                Поступления
              </Text>
            </View>
            <Text
              style={[styles.flowAmount, { color: primaryColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              +{formatMoney(preview.summary.totalIncome, preview.statementCurrency)}
            </Text>
          </View>

          <View style={[styles.blockCard, styles.bentoHalfCard, styles.flowCardContent, blockThemeStyle]}>
            <View style={styles.flowHeaderRow}>
              <View style={[styles.flowIconBadge, { backgroundColor: neutralPillBg }]}>
                <Ionicons name="arrow-up" size={13} color={pagePalette.textPrimary} />
              </View>
              <Text style={[styles.flowLabel, { color: pagePalette.textSecondary }]} numberOfLines={1}>
                Списания
              </Text>
            </View>
            <Text
              style={[styles.flowAmount, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              −{formatMoney(preview.summary.totalExpense, preview.statementCurrency)}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={[styles.blockCard, styles.bentoBlockSpacing, styles.metricsStripContent, blockThemeStyle]}>
        <View style={styles.metricCell}>
          <Text style={[styles.metricValue, { color: pagePalette.textPrimary }]}>
            {preview.totalOperations}
          </Text>
          <Text style={[styles.metricLabel, { color: pagePalette.textSecondary }]}>Операций</Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

        <View style={styles.metricCell}>
          <Text style={[styles.metricValue, { color: pagePalette.textPrimary }]}>
            {preview.transferCount}
          </Text>
          <Text style={[styles.metricLabel, { color: pagePalette.textSecondary }]}>Переводов</Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

        <View style={styles.metricCell}>
          <Text
            style={[
              styles.metricValue,
              { color: preview.duplicateCount > 0 ? warningText : pagePalette.textPrimary },
            ]}
          >
            {preview.duplicateCount}
          </Text>
          <Text style={[styles.metricLabel, { color: pagePalette.textSecondary }]}>Дубликатов</Text>
        </View>
      </View>

      {safeNotices.length > 0 ? (
        <View
          style={[
            styles.warningsCard,
            { backgroundColor: hasAttentionNotice ? warningBg : neutralPillBg },
          ]}
        >
          <Ionicons
            name={hasAttentionNotice ? 'alert-circle-outline' : 'information-circle-outline'}
            size={18}
            color={hasAttentionNotice ? warningText : pagePalette.textSecondary}
            style={styles.warningIcon}
          />
          <View style={styles.warningsList}>
            {safeNotices.map((w, idx) => (
              <Text
                key={idx}
                style={[
                  styles.warningLine,
                  { color: hasAttentionNotice ? warningText : pagePalette.textSecondary },
                ]}
              >
                {w}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.selectionToolbar}>
        <Text style={[styles.selectionCounter, { color: pagePalette.textSecondary }]}>
          Выбрано {selectedCount} из {totalItemsCount}
        </Text>
        <View style={styles.selectionActions}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onSelectWithoutDuplicates}
            style={[styles.filterPill, { backgroundColor: neutralPillBg }]}
          >
            <Text style={[styles.filterPillText, { color: pagePalette.textPrimary }]}>Новые</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onSelectAll}
            style={[
              styles.filterPill,
              { backgroundColor: allSelected ? activePillBg : neutralPillBg },
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: allSelected ? activePillText : pagePalette.textPrimary },
              ]}
            >
              Все
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onClearSelection}
            style={[
              styles.filterPill,
              { backgroundColor: noneSelected ? activePillBg : neutralPillBg },
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: noneSelected ? activePillText : pagePalette.textSecondary },
              ]}
            >
              Снять
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  blockCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  bentoBlockSpacing: {
    marginBottom: 10,
  },
  sourceCardContent: {
    padding: 14,
  },
  sourceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  accountIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sourceTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  sourceBankTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  sourceMetaText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    marginTop: 2,
  },
  replaceFilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  replaceFilePillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
  },
  sourceFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  metaChipText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoHalfCard: {
    flex: 1,
  },
  flowCardContent: {
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  flowHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 8,
  },
  flowIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  flowAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  metricsStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    marginTop: 2,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  warningsCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  warningIcon: {
    marginTop: 1,
  },
  warningsList: {
    flex: 1,
    gap: 4,
  },
  warningLine: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
  },
  selectionToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  selectionCounter: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '600',
  },
  selectionActions: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  filterPillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
  },
});

