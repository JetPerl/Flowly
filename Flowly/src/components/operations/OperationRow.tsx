import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { resolveTagIconGlyph } from '@/components/crud/entityConstants';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import {
  DEFAULT_OPERATION_ROW_ATTRIBUTES,
  type OperationRowAttributes,
} from '@/features/dashboard/domain/mainScreenSettings';
import OperationIcon from './OperationIcon';
import {
  getOperationSubtitle,
  getOperationTitle,
  type HistoryItem,
} from '../../utils/operationHelpers';

type DateDisplayMode = 'full' | 'date' | 'time' | 'raw';

type Props = {
  item: HistoryItem;
  onPress?: (item: HistoryItem) => void;
  onLongPress?: (item: HistoryItem) => void;
  accountsById?: Record<number, any>;
  showDivider?: boolean;
  dateDisplay?: DateDisplayMode;
  alignItems?: 'flex-start' | 'center';
  displayAttributes?: Partial<OperationRowAttributes>;
};

const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const parseItemDate = (item: HistoryItem): Date | null => {
  if (typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)) {
    const d = new Date(item.timestamp);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (item.dateTime) {
    const d = new Date(item.dateTime);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
};

const formatOperationMetaDate = (
  item: HistoryItem,
  mode: DateDisplayMode,
): string => {
  if (mode === 'raw') return item.dateTime || '';

  const date = parseItemDate(item);
  if (!date) return item.dateTime || '';

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (mode === 'time') {
    return `${hours}:${minutes}`;
  }

  const weekday = WEEKDAYS_SHORT[date.getDay()];
  const day = date.getDate();
  const month = MONTHS_GENITIVE[date.getMonth()];
  const year = date.getFullYear();

  if (mode === 'date') {
    return `${weekday}, ${day} ${month} ${year} г.`;
  }

  return `${weekday}, ${day} ${month} ${year} г., ${hours}:${minutes}`;
};

export const OperationRow: React.FC<Props> = ({
  item,
  onPress,
  onLongPress,
  accountsById = {},
  showDivider = false,
  dateDisplay = 'full',
  alignItems = 'flex-start',
  displayAttributes,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const attrs: OperationRowAttributes = displayAttributes
    ? { ...DEFAULT_OPERATION_ROW_ATTRIBUTES, ...displayAttributes }
    : DEFAULT_OPERATION_ROW_ATTRIBUTES;
  const isTransfer = item.type === 'transfer' || Boolean(item.transferId);
  const transferFromLabel = item.transferFromLabel || item.amountLabel;
  const transferToLabel = item.transferToLabel || '';

  const effectiveDateLabel = (() => {
    if (!displayAttributes) {
      return formatOperationMetaDate(item, dateDisplay);
    }
    if (attrs.showDate && attrs.showTime) {
      return formatOperationMetaDate(item, 'full');
    }
    if (attrs.showDate) {
      return formatOperationMetaDate(item, 'date');
    }
    if (attrs.showTime) {
      return formatOperationMetaDate(item, 'time');
    }
    return '';
  })();

  const subtitle = (() => {
    if (!displayAttributes) {
      return getOperationSubtitle(item);
    }
    if (isTransfer) {
      const parts: string[] = [];
      if (attrs.showRecipient || attrs.showAccount) {
        const direction = getOperationSubtitle(item);
        if (direction) parts.push(direction);
      }
      if (attrs.showNote && item.note?.trim()) {
        parts.push(item.note.trim());
      }
      return parts.join(' – ');
    }
    const recipientPart = attrs.showRecipient
      ? (item.recipient || item.merchant || '').trim()
      : '';
    const notePart = attrs.showNote ? (item.note || '').trim() : '';
    const recipientNotePart = notePart
      ? recipientPart
        ? `${recipientPart} – ${notePart}`
        : notePart
      : recipientPart;
    const accountPart = attrs.showAccount ? (item.account || '').trim() : '';
    if (accountPart && recipientNotePart) {
      return `${accountPart} · ${recipientNotePart}`;
    }
    return accountPart || recipientNotePart;
  })();

  const hasFlags = attrs.showBadges && Boolean(item.photoUrl || item.isPinned);
  const showMetaRow = Boolean(effectiveDateLabel) || Boolean(isTransfer && transferToLabel);
  const placeText = attrs.showPlace ? (item.place || '').trim() : '';
  const allTags =
    attrs.showTags && Array.isArray(item.tags) ? item.tags : [];
  const visibleTags = allTags.slice(0, 3);
  const hiddenTagCount = allTags.length - visibleTags.length;

  const rowContent = (
    <>
      <View style={styles.iconWrapper}>
        <OperationIcon item={item} accountsById={accountsById} />
      </View>

      <View style={styles.historyContent}>
        <View style={styles.historyTitleRow}>
          <View style={styles.historyTitleLeft}>
            <Text
              style={[styles.historyTitle, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
            >
              {getOperationTitle(item)}
            </Text>
            {hasFlags ? (
              <View style={styles.historyFlags}>
                {item.photoUrl ? (
                  <Ionicons
                    name="camera"
                    size={14}
                    color={pagePalette.textSecondary}
                  />
                ) : null}
                {item.isPinned ? (
                  <MaterialCommunityIcons
                    name="pin"
                    size={14}
                    color={pagePalette.textSecondary}
                  />
                ) : null}
              </View>
            ) : null}
          </View>

          <Text
            style={[
              styles.historyTitleAmount,
              {
                color:
                  item.type === 'income' ? colors.income : colors.expense,
              },
            ]}
            numberOfLines={1}
          >
            {isTransfer ? transferFromLabel : item.amountLabel}
          </Text>
        </View>

        {showMetaRow ? (
          <View style={styles.historyMetaRow}>
            <Text
              style={[styles.historyMeta, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {effectiveDateLabel}
            </Text>
            {isTransfer && transferToLabel ? (
              <Text
                style={[styles.historyMetaAmount, { color: colors.income }]}
                numberOfLines={1}
              >
                {transferToLabel}
              </Text>
            ) : null}
          </View>
        ) : null}

        {subtitle ? (
          <Text
            style={[styles.historySubtitle, { color: pagePalette.textSecondary }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}

        {placeText ? (
          <View style={styles.placeRow}>
            <Ionicons
              name="location-outline"
              size={12}
              color={pagePalette.textSecondary}
            />
            <Text
              style={[styles.placeText, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {placeText}
            </Text>
          </View>
        ) : null}

        {visibleTags.length > 0 ? (
          <View style={styles.tagsRow}>
            {visibleTags.map((tag, index) => {
              const hasComma =
                index < visibleTags.length - 1 || hiddenTagCount > 0;
              return (
                <View key={String(tag.id)} style={styles.tagItem}>
                  <Ionicons
                    name={resolveTagIconGlyph(tag.icon)}
                    size={15}
                    color={tag.color || colors.iconPrimary}
                  />
                  <Text
                    style={[
                      styles.tagItemText,
                      { color: pagePalette.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {hasComma ? `${tag.name},` : tag.name}
                  </Text>
                </View>
              );
            })}
            {hiddenTagCount > 0 ? (
              <Text
                style={[
                  styles.tagItemText,
                  { color: pagePalette.textSecondary },
                ]}
              >
                +{hiddenTagCount}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </>
  );

  const isInteractive = Boolean(onPress || onLongPress);

  return (
    <View>
      {isInteractive ? (
        <TouchableOpacity
          style={[styles.historyRow, { alignItems }]}
          activeOpacity={0.7}
          delayLongPress={350}
          onPress={onPress ? () => onPress(item) : undefined}
          onLongPress={onLongPress ? () => onLongPress(item) : undefined}
        >
          {rowContent}
        </TouchableOpacity>
      ) : (
        <View style={[styles.historyRow, { alignItems }]}>{rowContent}</View>
      )}

      {showDivider ? (
        <View
          style={[
            styles.historyItemDivider,
            { backgroundColor: colors.divider },
          ]}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  iconWrapper: {
    marginTop: 0,
  },
  historyContent: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
  },
  historyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minWidth: 0,
  },
  historyTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  historyTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
    flexShrink: 1,
    minWidth: 0,
  },
  historyFlags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 6,
    flexShrink: 0,
  },
  historyTitleAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    flexShrink: 0,
    maxWidth: '45%',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  historyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minWidth: 0,
  },
  historyMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    flex: 1,
    minWidth: 0,
    fontVariant: ['tabular-nums'],
  },
  historyMetaAmount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: -1,
    flexShrink: 0,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  historySubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    maxWidth: '70%',
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  placeText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.05,
    flex: 1,
    minWidth: 0,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
    marginTop: 3,
  },
  tagItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  tagItemText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  historyItemDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 74,
    marginRight: 16,
  },
});

export default OperationRow;