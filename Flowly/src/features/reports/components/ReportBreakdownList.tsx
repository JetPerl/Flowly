import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import { SurfaceCard } from '@/components/SurfaceCard';
import { resolveTagIconGlyph } from '@/components/crud/entityConstants';
import OperationRow from '@/components/operations/OperationRow';
import {
  APP_FONT_FAMILY,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { CollapsibleSection } from '@/shared/ui';
import type { AccountResponse } from '@/types/account';
import { getCurrencySymbol } from '@/utils/currency';
import type { HistoryItem } from '@/utils/operationHelpers';
import {
  formatOperationsCountRu,
  formatReportAmount,
  groupReportOperationsByDay,
} from '../domain/reportSelectors';
import type {
  ReportBreakdownItem,
  ReportDayGroup,
  ReportGroupBy,
} from '../domain/reportTypes';

const MAX_COLLAPSED_ITEMS = 5;
const LAZY_COLLAPSE_THRESHOLD = 40;

function resolveModalEntityIconColors(
  hexColor: string | null,
  isDark: boolean,
  fallbackBg: string,
  fallbackIcon: string,
): { circleBg: string; iconColor: string } {
  const trimmed = hexColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return {
      circleBg: `${trimmed}${isDark ? '26' : '1C'}`,
      iconColor: trimmed,
    };
  }
  return { circleBg: fallbackBg, iconColor: fallbackIcon };
}

function renderItemIcon(
  item: ReportBreakdownItem,
  iconColor: string,
  size = 20,
  isAccount = false,
) {
  if (item.isTag) {
    const glyph = resolveTagIconGlyph(item.icon || 'tag');
    return <Ionicons name={glyph} size={24} color={iconColor} />;
  }
  if (item.icon === 'transfer') {
    return (
      <Ionicons name="swap-horizontal" size={size - 1} color={iconColor} />
    );
  }
  if (!item.icon && !isAccount) {
    const initial = (item.label || '?').trim().charAt(0).toUpperCase();
    return (
      <Text style={[styles.monogram, { color: iconColor }]}>{initial}</Text>
    );
  }
  return (
    <CategoryIcon
      name={isAccount ? item.icon || 'wallet' : item.icon}
      size={isAccount ? 32 : size + 8}
      color={iconColor}
      backgroundColor="transparent"
      fallbackColor="transparent"
    />
  );
}

interface ExpandToggleButtonProps {
  expanded: boolean;
  dividerColor: string;
  actionLinkColor: string;
  onPress: () => void;
}

const ExpandToggleButton: React.FC<ExpandToggleButtonProps> = React.memo(
  function ExpandToggleButtonInner({
    expanded,
    dividerColor,
    actionLinkColor,
    onPress,
  }) {
    return (
      <TouchableOpacity
        activeOpacity={0.7}
        style={[styles.viewAllButton, { borderTopColor: dividerColor }]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Свернуть список' : 'Показать еще'}
      >
        <Text style={[styles.viewAllText, { color: actionLinkColor }]}>
          {expanded ? 'Свернуть' : 'Еще'}
        </Text>
      </TouchableOpacity>
    );
  },
);

interface CollapsibleDayOperationsCardProps {
  group: ReportDayGroup;
  accountsById: Record<number, AccountResponse>;
  dividerColor: string;
  actionLinkColor: string;
  textPrimary: string;
  textSecondary: string;
  onPressOperation: (item: HistoryItem) => void;
}

const CollapsibleDayOperationsCard: React.FC<CollapsibleDayOperationsCardProps> =
  React.memo(function CollapsibleDayOperationsCardInner({
    group,
    accountsById,
    dividerColor,
    actionLinkColor,
    textPrimary,
    textSecondary,
    onPressOperation,
  }) {
    const [expanded, setExpanded] = useState(false);
    const hasMore = group.operations.length > MAX_COLLAPSED_ITEMS;
    const headOps = hasMore
      ? group.operations.slice(0, MAX_COLLAPSED_ITEMS)
      : group.operations;
    const tailOps = hasMore
      ? group.operations.slice(MAX_COLLAPSED_ITEMS)
      : [];

    const handleToggle = useCallback(() => {
      Haptics.selectionAsync().catch(() => {});
      setExpanded(prev => !prev);
    }, []);

    return (
      <View style={styles.dayGroup}>
        <View style={styles.dayHeaderRow}>
          <Text style={[styles.dayHeaderTitle, { color: textPrimary }]}>
            {group.dateLabel}
          </Text>
          <Text style={[styles.dayHeaderTotal, { color: textSecondary }]}>
            {group.totalLabel}
          </Text>
        </View>
        <SurfaceCard variant="solid" contentStyle={styles.opsCardContent}>
          {headOps.map((op, idx) => (
            <OperationRow
              key={op.id}
              item={op.historyItem}
              accountsById={accountsById}
              showDivider={idx < headOps.length - 1}
              dateDisplay="time"
              onPress={onPressOperation}
            />
          ))}
          {hasMore ? (
            <>
              <CollapsibleSection
                key={group.key}
                expanded={expanded}
                lazy={tailOps.length > LAZY_COLLAPSE_THRESHOLD}
                unmountOnCollapse={tailOps.length > LAZY_COLLAPSE_THRESHOLD}
                topDividerColor={dividerColor}
                topDividerStyle={styles.rowDivider}
              >
                {tailOps.map((op, idx) => (
                  <OperationRow
                    key={op.id}
                    item={op.historyItem}
                    accountsById={accountsById}
                    showDivider={idx < tailOps.length - 1}
                    dateDisplay="time"
                    onPress={onPressOperation}
                  />
                ))}
              </CollapsibleSection>
              <ExpandToggleButton
                expanded={expanded}
                dividerColor={dividerColor}
                actionLinkColor={actionLinkColor}
                onPress={handleToggle}
              />
            </>
          ) : null}
        </SurfaceCard>
      </View>
    );
  });

export interface ReportBreakdownListProps {
  items: readonly ReportBreakdownItem[];
  groupBy: ReportGroupBy;
  currencyCode: string;
  direction: 'expense' | 'income' | 'balance';
  coloredIcons?: boolean;
  accountsById: Record<number, AccountResponse>;
  selectedItem?: ReportBreakdownItem | null;
  onSelectItem?: (item: ReportBreakdownItem) => void;
  onClearSelection?: () => void;
  onPressOperation: (item: HistoryItem) => void;
  emptyTitle?: string;
}

export const ReportBreakdownList: React.FC<ReportBreakdownListProps> = ({
  items,
  groupBy,
  currencyCode,
  direction,
  coloredIcons = false,
  accountsById,
  selectedItem = null,
  onSelectItem,
  onClearSelection,
  onPressOperation,
  emptyTitle = 'Нет операций',
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const isDark = colors.isDark;
  const [expanded, setExpanded] = useState(false);

  const selectedItemKey = selectedItem?.key ?? null;
  useEffect(() => {
    setExpanded(false);
  }, [groupBy, direction, selectedItemKey]);

  const handleToggleExpanded = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setExpanded(prev => !prev);
  }, []);

  const monoCircleBg = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';
  const monoIconColor = isDark ? '#FFFFFF' : '#111827';
  const clearBtnBg = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';

  const handleSelectRow = useCallback(
    (item: ReportBreakdownItem) => {
      if (!onSelectItem) return;
      Haptics.selectionAsync().catch(() => {});
      onSelectItem(item);
    },
    [onSelectItem],
  );

  const handleClear = useCallback(() => {
    if (!onClearSelection) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onClearSelection();
  }, [onClearSelection]);

  if (selectedItem) {
    const dayGroups = groupReportOperationsByDay(
      selectedItem.operations,
      currencyCode,
      direction === 'balance' ? 'mixed' : direction,
    );
    const isAccountItem = groupBy === 'account';
    const isAccountOrTag =
      isAccountItem || groupBy === 'tag' || Boolean(selectedItem.isTag);
    const modalIconColors = resolveModalEntityIconColors(
      selectedItem.color,
      isDark,
      colors.iconSurface,
      colors.iconPrimary,
    );
    const hasCustomColor = coloredIcons && Boolean(selectedItem.color);
    const filterCircleBg = isAccountOrTag
      ? modalIconColors.circleBg
      : hasCustomColor
        ? selectedItem.color!
        : monoCircleBg;
    const filterIconFg = isAccountOrTag
      ? modalIconColors.iconColor
      : hasCustomColor
        ? '#FFFFFF'
        : monoIconColor;

    return (
      <View style={styles.drillWrap}>
        <SurfaceCard variant="solid" contentStyle={styles.filterCardContent}>
          {selectedItem.currencyCode ? (
            <CountryFlagIcon
              currencyCode={selectedItem.currencyCode}
              size={40}
              backgroundColor={colors.iconSurface}
              fallbackText={getCurrencySymbol(selectedItem.currencyCode)}
              fallbackTextStyle={[
                styles.monogram,
                { color: pagePalette.textPrimary },
              ]}
            />
          ) : (
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: filterCircleBg,
                },
              ]}
            >
              {renderItemIcon(selectedItem, filterIconFg, 20, isAccountItem)}
            </View>
          )}

          <View style={styles.textCol}>
            <Text
              style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
            >
              {selectedItem.label}
            </Text>
            <Text
              style={[styles.rowSubtitle, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {formatOperationsCountRu(selectedItem.count)}
            </Text>
          </View>

          <Pressable
            onPress={handleClear}
            accessibilityRole="button"
            accessibilityLabel="Очистить фильтр"
            style={({ pressed }) => [
              styles.clearBtn,
              { backgroundColor: clearBtnBg },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[styles.clearBtnText, { color: pagePalette.textPrimary }]}
            >
              Очистить
            </Text>
          </Pressable>
        </SurfaceCard>

        {dayGroups.map(group => (
          <CollapsibleDayOperationsCard
            key={group.key}
            group={group}
            accountsById={accountsById}
            dividerColor={colors.divider}
            actionLinkColor={colors.actionLink}
            textPrimary={pagePalette.textPrimary}
            textSecondary={pagePalette.textSecondary}
            onPressOperation={onPressOperation}
          />
        ))}
      </View>
    );
  }

  if (items.length === 0) {
    const emptyMutedColor = isDark
      ? 'rgba(255, 255, 255, 0.42)'
      : 'rgba(15, 23, 42, 0.42)';
    return (
      <SurfaceCard variant="solid" contentStyle={styles.emptyContent}>
        <Ionicons name="time" size={22} color={emptyMutedColor} />
        <Text style={[styles.emptyText, { color: emptyMutedColor }]}>
          {emptyTitle}
        </Text>
      </SurfaceCard>
    );
  }

  const hasMore = items.length > MAX_COLLAPSED_ITEMS;
  const headItems = hasMore ? items.slice(0, MAX_COLLAPSED_ITEMS) : items;
  const tailItems = hasMore ? items.slice(MAX_COLLAPSED_ITEMS) : [];

  if (groupBy === 'operation') {
    return (
      <SurfaceCard variant="solid" contentStyle={styles.opsCardContent}>
        {headItems.map((item, idx) => {
          const op = item.operations[0];
          if (!op) return null;
          return (
            <OperationRow
              key={op.id}
              item={op.historyItem}
              accountsById={accountsById}
              showDivider={idx < headItems.length - 1}
              dateDisplay="full"
              onPress={onPressOperation}
            />
          );
        })}
        {hasMore ? (
          <>
            <CollapsibleSection
              key="ops-tail"
              expanded={expanded}
              lazy={tailItems.length > LAZY_COLLAPSE_THRESHOLD}
              unmountOnCollapse={tailItems.length > LAZY_COLLAPSE_THRESHOLD}
              topDividerColor={colors.divider}
              topDividerStyle={styles.rowDivider}
            >
              {tailItems.map((item, idx) => {
                const op = item.operations[0];
                if (!op) return null;
                return (
                  <OperationRow
                    key={op.id}
                    item={op.historyItem}
                    accountsById={accountsById}
                    showDivider={idx < tailItems.length - 1}
                    dateDisplay="full"
                    onPress={onPressOperation}
                  />
                );
              })}
            </CollapsibleSection>
            <ExpandToggleButton
              expanded={expanded}
              dividerColor={colors.divider}
              actionLinkColor={colors.actionLink}
              onPress={handleToggleExpanded}
            />
          </>
        ) : null}
      </SurfaceCard>
    );
  }

  const renderBreakdownRow = (
    item: ReportBreakdownItem,
    showBottomBorder: boolean,
  ) => {
    const isAccountItem = groupBy === 'account';
    const isAccountOrTag =
      isAccountItem || groupBy === 'tag' || Boolean(item.isTag);
    const modalIconColors = resolveModalEntityIconColors(
      item.color,
      isDark,
      colors.iconSurface,
      colors.iconPrimary,
    );
    const hasCustomColor = coloredIcons && Boolean(item.color);
    const bgColor = isAccountOrTag
      ? modalIconColors.circleBg
      : hasCustomColor
        ? item.color!
        : monoCircleBg;
    const iconFg = isAccountOrTag
      ? modalIconColors.iconColor
      : hasCustomColor
        ? '#FFFFFF'
        : monoIconColor;
    const amountLabel = formatReportAmount(item.amount, currencyCode, {
      signed: direction === 'income',
      forceMinus: direction === 'expense',
    });
    const amountColor =
      direction === 'balance'
        ? item.amount < -0.004
          ? colors.expense
          : pagePalette.textPrimary
        : direction === 'income'
          ? colors.income
          : colors.expense;
    const subtitleText = item.subtitle || formatOperationsCountRu(item.count);

    return (
      <View key={item.key}>
        <Pressable
          onPress={() => handleSelectRow(item)}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}, ${amountLabel}`}
          style={({ pressed }) => [
            styles.breakdownRow,
            pressed && styles.rowPressed,
          ]}
        >
          {item.currencyCode ? (
            <CountryFlagIcon
              currencyCode={item.currencyCode}
              size={40}
              backgroundColor={colors.iconSurface}
              fallbackText={getCurrencySymbol(item.currencyCode)}
              fallbackTextStyle={[
                styles.monogram,
                { color: pagePalette.textPrimary },
              ]}
            />
          ) : (
            <View style={[styles.iconCircle, { backgroundColor: bgColor }]}>
              {renderItemIcon(item, iconFg, 20, isAccountItem)}
            </View>
          )}

          <View style={styles.textCol}>
            <Text
              style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            <Text
              style={[styles.rowSubtitle, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {subtitleText}
            </Text>
          </View>

          <View style={styles.rightCol}>
            <Text
              style={[
                styles.amountText,
                { color: amountColor },
              ]}
              numberOfLines={1}
            >
              {amountLabel}
            </Text>
            <Text
              style={[styles.percentText, { color: pagePalette.textSecondary }]}
            >
              {`${item.percent}%`}
            </Text>
          </View>
        </Pressable>

        {showBottomBorder ? (
          <View
            style={[styles.rowDivider, { backgroundColor: colors.divider }]}
          />
        ) : null}
      </View>
    );
  };

  return (
    <SurfaceCard variant="solid" contentStyle={styles.listCardContent}>
      {headItems.map((item, idx) =>
        renderBreakdownRow(item, idx < headItems.length - 1),
      )}
      {hasMore ? (
        <>
          <CollapsibleSection
            key={`${groupBy}-${direction}`}
            expanded={expanded}
            lazy={tailItems.length > LAZY_COLLAPSE_THRESHOLD}
            unmountOnCollapse={tailItems.length > LAZY_COLLAPSE_THRESHOLD}
            topDividerColor={colors.divider}
            topDividerStyle={styles.rowDivider}
          >
            {tailItems.map((item, idx) =>
              renderBreakdownRow(item, idx < tailItems.length - 1),
            )}
          </CollapsibleSection>
          <ExpandToggleButton
            expanded={expanded}
            dividerColor={colors.divider}
            actionLinkColor={colors.actionLink}
            onPress={handleToggleExpanded}
          />
        </>
      ) : null}
    </SurfaceCard>
  );
};

const styles = StyleSheet.create({
  listCardContent: {
    paddingVertical: 0,
  },
  opsCardContent: {
    paddingVertical: 0,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 74,
    marginRight: 16,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  monogram: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '700',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
  },
  rightCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  amountText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    fontVariant: ['tabular-nums'],
  },
  percentText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
  },
  viewAllButton: {
    marginHorizontal: 16,
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  viewAllText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.23,
  },
  drillWrap: {
    gap: 24,
  },
  filterCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  clearBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  clearBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  dayGroup: {
    gap: 8,
  },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  dayHeaderTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  dayHeaderTotal: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
    fontVariant: ['tabular-nums'],
  },
  emptyContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 25,
  },
  emptyText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.25,
    flex: 1,
  },
  rowPressed: {
    opacity: 0.72,
  },
  pressed: {
    opacity: 0.72,
  },
});
