import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import { SurfaceCard } from '../../../components/SurfaceCard';

export type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

export type AccountGroupSummaryItem = {
  key: string;
  label: string;
  hint?: string;
  total: number;
  color: string;
  icon: IoniconsName;
};

type AccountGroupsSummaryProps = {
  totalBalance: number | null;
  currency: string;
  currencySymbol: string;
  groups: AccountGroupSummaryItem[];
  formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
  style?: StyleProp<ViewStyle>;
};

export const AccountGroupsSummary: React.FC<AccountGroupsSummaryProps> = React.memo(function AccountGroupsSummaryInner({
  totalBalance,
  currency,
  currencySymbol,
  groups,
  formatCurrency,
  style,
}) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const hasValidBalance =
    typeof totalBalance === 'number' && Number.isFinite(totalBalance);
  const hasGroups = groups.length > 0;
  const dividerColor = colors.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : colors.divider;

  return (
    <SurfaceCard style={style} contentStyle={styles.cardContent}>
      <Text style={[styles.label, { color: pagePalette.textSecondary }]}>
        Общее состояние
      </Text>
      <Text
        style={[
          styles.value,
          !hasGroups && styles.valueNoGroups,
          { color: pagePalette.textPrimary },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {hasValidBalance
          ? formatCurrency(totalBalance, true, currency)
          : `— ${currencySymbol}`}
      </Text>

      {hasGroups ? (
        <View style={[styles.groups, { borderTopColor: dividerColor }]}>
          {groups.map((group) => (
            <View key={group.key} style={styles.row}>
              <View
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: colors.isDark
                      ? `${group.color}24`
                      : `${group.color}1A`,
                  },
                ]}
              >
                <Ionicons name={group.icon} size={20} color={group.color} />
              </View>

              <View style={styles.textBlock}>
                <Text
                  style={[styles.groupTitle, { color: pagePalette.textPrimary }]}
                  numberOfLines={1}
                >
                  {group.label}
                </Text>
                {group.hint ? (
                  <Text
                    style={[styles.groupHint, { color: pagePalette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {group.hint}
                  </Text>
                ) : null}
              </View>

              <Text
                style={[styles.groupValue, { color: pagePalette.textPrimary }]}
                numberOfLines={1}
              >
                {formatCurrency(group.total, true, currency)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </SurfaceCard>
  );
});

const styles = StyleSheet.create({
  cardContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.08,
    marginBottom: 4,
  },
  value: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 14,
    fontVariant: ['tabular-nums'],
  },
  valueNoGroups: {
    marginBottom: 0,
  },
  groups: {
    gap: 12,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
  groupTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  groupHint: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    marginTop: 2,
  },
  groupValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    flexShrink: 0,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});