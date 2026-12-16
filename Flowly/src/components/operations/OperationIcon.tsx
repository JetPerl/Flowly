import React from 'react';
import { StyleSheet, View } from 'react-native';
import CategoryIcon from '../CategoryIcon';
import TransferIcon from './TransferIcon';
import type { HistoryItem } from '../../utils/operationHelpers';
import { useThemeColors } from '../../theme/useThemeColors';

type Props = {
  item: HistoryItem;
  accountsById?: Record<number, any>;
  size?: number;
  transferSize?: number;
  ringColor?: string;
};

function getTintedCircleBg(
  hexColor: string | null,
  isDark: boolean,
  fallbackBg: string,
): string {
  if (hexColor && /^#[0-9a-fA-F]{6}$/.test(hexColor)) {
    return `${hexColor}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

export const OperationIcon: React.FC<Props> = ({
  item,
  accountsById = {},
  size = 44,
  transferSize = 24,
  ringColor,
}) => {
  const colors = useThemeColors();
  const isTransfer = item.type === 'transfer' || item.transferId;

  if (isTransfer) {
    const fromIcon =
      (item.accountId ? accountsById[item.accountId]?.icon : null) ||
      item.transferFromAccountIcon ||
      'wallet';
    const toIcon =
      item.transferToAccountIcon ||
      (item.relatedAccountId ? accountsById[item.relatedAccountId]?.icon : null) ||
      'wallet';
    const fromColor =
      item.transferFromAccountColor ||
      (item.accountId ? accountsById[item.accountId]?.color : null) ||
      item.accountColor ||
      '#F8D7B5';
    const toColor =
      item.transferToAccountColor ||
      (item.relatedAccountId ? accountsById[item.relatedAccountId]?.color : null) ||
      '#F3B0B5';

    return (
      <TransferIcon
        fromIcon={fromIcon}
        toIcon={toIcon}
        fromColor={fromColor}
        toColor={toColor}
        ringColor={ringColor}
        size={size}
        transferSize={transferSize}
      />
    );
  }

  const realCategoryColor =
    typeof item.categoryColor === 'string' && item.categoryColor.trim().length > 0
      ? item.categoryColor.trim()
      : null;
  const iconColor = realCategoryColor || colors.iconPrimary;
  const circleBg = getTintedCircleBg(
    realCategoryColor,
    colors.isDark,
    colors.iconSurface,
  );

  return (
    <View
      style={[
        styles.iconWrapper,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: circleBg,
        },
      ]}
    >
      <CategoryIcon
        name={item.categoryIcon || 'wallet'}
        color={iconColor}
        backgroundColor="transparent"
        fallbackColor="transparent"
        size={size - 10}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default OperationIcon;