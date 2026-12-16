import React, { memo, useCallback, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { OperationRow } from '@/components/operations';
import {
  APP_FONT_FAMILY,
  PAGE_PALETTE_DARK,
  PAGE_PALETTE_LIGHT,
} from '@/shared/theme';
import type { AccountResponse, CategoryDto } from '@/types';
import type { StatementPreviewResponse } from '@/types/statement';
import { buildHistoryItem } from '../domain/statementImportHelpers';
import type { EditableImportItem } from '../types';

export type ImportOperationRowProps = {
  item: EditableImportItem;
  isFirst: boolean;
  isLast: boolean;
  preview: StatementPreviewResponse;
  accountsById: Record<number, AccountResponse>;
  categoriesById: Record<number, CategoryDto>;
  fallbackCurrency: string;
  isDark: boolean;
  textMain: string;
  textSecondary: string;
  dividerColor: string;
  neutralPillBg: string;
  warningBg: string;
  warningText: string;
  onToggle: (index: number) => void;
  onPress: (item: EditableImportItem) => void;
};

export const ImportOperationRow = memo<ImportOperationRowProps>(
  ({
    item,
    isFirst,
    isLast,
    preview,
    accountsById,
    categoriesById,
    fallbackCurrency,
    isDark,
    textMain,
    textSecondary,
    dividerColor,
    neutralPillBg,
    warningBg,
    warningText,
    onToggle,
    onPress,
  }) => {
    const historyItem = useMemo(
      () => buildHistoryItem(item, preview, accountsById, categoriesById, fallbackCurrency),
      [item, preview, accountsById, categoriesById, fallbackCurrency],
    );

    const isUnlinkedTransfer = item.type === 'TRANSFER' && item.relatedAccountId === null;
    const needsCategory = item.selected && item.type !== 'TRANSFER' && !item.categoryId;
    const showOptionalLinkPill = item.selected && isUnlinkedTransfer && !item.categoryId;
    const hasBadges =
      item.duplicateStatus !== 'NONE' || item.isPending || needsCategory || showOptionalLinkPill;

    const handleToggle = useCallback(() => {
      onToggle(item.index);
    }, [item.index, onToggle]);

    const handlePress = useCallback(() => {
      onPress(item);
    }, [item, onPress]);

    return (
      <View
        style={[
          styles.cardRowBase,
          isDark ? styles.cardRowDark : styles.cardRowLight,
          isFirst && styles.cardRowFirst,
          isLast && styles.cardRowLast,
        ]}
      >
        <View style={!item.selected ? styles.unselectedRow : undefined}>
          <View style={styles.selectableRow}>
            <TouchableOpacity
              onPress={handleToggle}
              hitSlop={8}
              activeOpacity={0.7}
              style={styles.checkboxButton}
            >
              <View
                style={[
                  styles.checkboxBox,
                  item.selected
                    ? {
                        backgroundColor: isDark ? '#FFFFFF' : textMain,
                        borderColor: isDark ? '#FFFFFF' : textMain,
                      }
                    : isDark
                      ? styles.checkboxUncheckedDark
                      : styles.checkboxUncheckedLight,
                ]}
              >
                {item.selected ? (
                  <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
                    <Path
                      d="M2.8 7.3L5.6 10.1L11.2 4.2"
                      stroke={isDark ? '#121417' : '#FFFFFF'}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : null}
              </View>
            </TouchableOpacity>

            <View style={styles.operationRowContainer}>
              <OperationRow
                item={historyItem}
                accountsById={accountsById}
                onPress={handlePress}
                showDivider={!isLast && !hasBadges}
                dateDisplay={item.hasTime === false ? 'date' : 'full'}
              />
            </View>
          </View>

          {hasBadges ? (
            <>
              <View style={styles.inlineBadgesRow}>
                {item.duplicateStatus !== 'NONE' ? (
                  <View style={[styles.badge, { backgroundColor: warningBg }]}>
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      Возможный дубликат
                    </Text>
                  </View>
                ) : null}
                {item.isPending ? (
                  <View style={[styles.badge, { backgroundColor: warningBg }]}>
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      В обработке
                    </Text>
                  </View>
                ) : null}
                {needsCategory ? (
                  <TouchableOpacity
                    onPress={handlePress}
                    style={[styles.badge, { backgroundColor: warningBg }]}
                  >
                    <Text style={[styles.badgeText, { color: warningText }]}>
                      Выбрать категорию
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {showOptionalLinkPill ? (
                  <TouchableOpacity
                    onPress={handlePress}
                    style={[styles.badge, { backgroundColor: neutralPillBg }]}
                  >
                    <Text style={[styles.badgeText, { color: textSecondary }]}>
                      Привязать счёт
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {!isLast ? (
                <View style={[styles.badgeDivider, { backgroundColor: dividerColor }]} />
              ) : null}
            </>
          ) : null}
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  cardRowBase: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  cardRowDark: {
    backgroundColor: PAGE_PALETTE_DARK.block,
    borderColor: PAGE_PALETTE_DARK.blockBorder,
  },
  cardRowLight: {
    backgroundColor: PAGE_PALETTE_LIGHT.block,
    borderColor: PAGE_PALETTE_LIGHT.blockBorder,
  },
  cardRowFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 6,
  },
  cardRowLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    paddingBottom: 6,
    marginBottom: 14,
  },
  selectableRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  unselectedRow: {
    opacity: 0.45,
  },
  checkboxButton: {
    marginTop: 14,
    height: 44,
    paddingLeft: 16,
    paddingRight: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxUncheckedDark: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  checkboxUncheckedLight: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(15, 23, 42, 0.28)',
  },
  operationRowContainer: {
    flex: 1,
    minWidth: 0,
    marginLeft: -6,
  },
  inlineBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingLeft: 106,
    paddingRight: 16,
    paddingBottom: 10,
    marginTop: -6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '600',
  },
  badgeDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 106,
    marginRight: 16,
  },
});

