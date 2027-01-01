import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import {
  Host,
  HStack,
  Image as SwiftUIImage,
  Menu,
  Picker,
  Text as SwiftUIText,
  Toggle,
} from '@expo/ui/swift-ui';
import {
  font,
  foregroundStyle,
  frame,
  labelsHidden,
  pickerStyle,
  tag,
} from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'sf-symbols-typescript';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import type { AccountResponse, AccountType } from '@/types/account';
import type { ReportChartKind } from '../domain/reportTypes';

const ACCOUNT_ICON_TO_SF_SYMBOL: Readonly<Record<string, SFSymbol>> = {
  card: 'creditcard',
  'credit-card': 'creditcard',
  wallet: 'wallet.pass',
  target: 'target',
  bullseye: 'target',
  crypto: 'bitcoinsign.circle',
  salary: 'banknote',
  'rental-income': 'banknote',
  sale: 'banknote',
  cash: 'banknote',
  'percent-discounts': 'percent',
  state: 'building.columns',
  bank: 'building.columns',
  return: 'arrow.uturn.left.circle',
  'trend-up': 'chart.line.uptrend.xyaxis',
  'trend-down': 'chart.line.downtrend.xyaxis',
  crown: 'crown',
  'scan-code': 'qrcode',
  'home-1': 'house',
  home: 'house',
  car: 'car',
  trips: 'airplane',
  present: 'gift',
  'alt-gift': 'gift',
  shop: 'bag',
  'shopping-bag': 'bag',
  health: 'heart',
  sport: 'figure.run',
  books: 'book',
  electronics: 'laptopcomputer',
  computer: 'laptopcomputer',
  technique: 'laptopcomputer',
  hotel: 'bed.double',
  trophy: 'trophy',
  'air-balloon': 'balloon',
  food: 'cart',
  'eating-out': 'fork.knife',
  transport: 'bus',
  entertainment: 'sparkles',
  'clothes-shoes': 'tshirt',
  pets: 'pawprint',
  'beauty-care': 'sparkle',
  'communication-services': 'antenna.radiowaves.left.and.right',
  'other-1': 'ellipsis.circle',
  'other-2': 'ellipsis.circle',
};

const ACCOUNT_TYPE_TO_SF_SYMBOL: Readonly<Record<AccountType, SFSymbol>> = {
  CARD: 'creditcard',
  REGULAR: 'wallet.pass',
  CASH: 'banknote',
  SAVINGS: 'building.columns',
  CRYPTO: 'bitcoinsign.circle',
  INVESTMENT: 'chart.line.uptrend.xyaxis',
};

export function resolveAccountSfSymbol(
  icon?: string | null,
  accountType?: AccountType | null,
): SFSymbol {
  const normalized = typeof icon === 'string' ? icon.trim().toLowerCase() : '';
  if (normalized && ACCOUNT_ICON_TO_SF_SYMBOL[normalized]) {
    return ACCOUNT_ICON_TO_SF_SYMBOL[normalized];
  }
  if (accountType && ACCOUNT_TYPE_TO_SF_SYMBOL[accountType]) {
    return ACCOUNT_TYPE_TO_SF_SYMBOL[accountType];
  }
  return 'wallet.pass';
}

export function useLiquidGlassEnabled(): boolean {
  return useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);
}

const CHART_MODE_ITEMS: readonly {
  kind: ReportChartKind;
  sfSymbol: 'waveform.path.ecg' | 'chart.bar.fill' | 'circle.dashed';
  ionicon: 'pulse-outline' | 'stats-chart' | 'pie-chart-outline';
  label: string;
}[] = [
  {
    kind: 'line',
    sfSymbol: 'waveform.path.ecg',
    ionicon: 'pulse-outline',
    label: 'Линейный график',
  },
  {
    kind: 'bar',
    sfSymbol: 'chart.bar.fill',
    ionicon: 'stats-chart',
    label: 'Столбчатый график',
  },
  {
    kind: 'donut',
    sfSymbol: 'circle.dashed',
    ionicon: 'pie-chart-outline',
    label: 'Кольцевая диаграмма',
  },
];

const ITEM_WIDTH = 40;
const ITEM_HEIGHT = 36;
const ITEM_GAP = 2;
const CONTAINER_PADDING = 4;
const SWITCHER_WIDTH = CONTAINER_PADDING * 2 + ITEM_WIDTH * 3 + ITEM_GAP * 2;
const SWITCHER_HEIGHT = CONTAINER_PADDING * 2 + ITEM_HEIGHT;
const THUMB_X_SPRING = { damping: 20, stiffness: 280, mass: 0.72 };
const THUMB_PULSE_DOWN_SPRING = { damping: 16, stiffness: 220, mass: 0.7 };

export interface ReportChartModeSwitcherProps {
  value: ReportChartKind;
  onChange: (kind: ReportChartKind) => void;
}

export const ReportChartModeSwitcher: React.FC<ReportChartModeSwitcherProps> = ({
  value,
  onChange,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const isDark = colors.isDark;

  const activeIndex = Math.max(
    0,
    CHART_MODE_ITEMS.findIndex(item => item.kind === value),
  );
  const targetX = activeIndex * (ITEM_WIDTH + ITEM_GAP);

  const thumbX = useSharedValue(targetX);
  const travelPulse = useSharedValue(0);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      thumbX.value = targetX;
      return;
    }
    thumbX.value = withSpring(targetX, THUMB_X_SPRING);
    travelPulse.value = withSequence(
      withTiming(1, { duration: 95, easing: Easing.out(Easing.cubic) }),
      withSpring(0, THUMB_PULSE_DOWN_SPRING),
    );
  }, [targetX, thumbX, travelPulse]);

  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: thumbX.value },
      { scaleX: 1 + travelPulse.value * 0.06 },
      { scaleY: 1 + travelPulse.value * 0.08 },
    ],
  }));

  const thumbBg = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(15, 23, 42, 0.09)';
  const thumbBorder = isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(255, 255, 255, 0.75)';
  const fallbackBg = isDark
    ? 'rgba(255, 255, 255, 0.10)'
    : 'rgba(255, 255, 255, 0.78)';
  const fallbackBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';

  const handleSelect = useCallback(
    (kind: ReportChartKind) => {
      if (kind === value) return;
      Haptics.selectionAsync().catch(() => {});
      onChange(kind);
    },
    [onChange, value],
  );

  if (Platform.OS === 'ios') {
    return (
      <Host
        colorScheme={isDark ? 'dark' : 'light'}
        ignoreSafeArea="all"
        style={styles.iosSegmentedHost}
      >
        <Picker
          label="Тип графика"
          selection={value}
          onSelectionChange={next => {
            if (next === 'line' || next === 'bar' || next === 'donut') {
              handleSelect(next);
            }
          }}
          modifiers={[
            pickerStyle('segmented'),
            labelsHidden(),
            frame({ width: 136, height: 36 }),
          ]}
        >
          {CHART_MODE_ITEMS.map(item => (
            <SwiftUIImage
              key={item.kind}
              systemName={item.sfSymbol}
              modifiers={[tag(item.kind)]}
            />
          ))}
        </Picker>
      </Host>
    );
  }

  return (
    <View
      style={[
        styles.switcherFallback,
        { backgroundColor: fallbackBg, borderColor: fallbackBorder },
      ]}
    >
      <View style={styles.switcherRow}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.switcherThumb,
            { backgroundColor: thumbBg, borderColor: thumbBorder },
            thumbAnimatedStyle,
          ]}
        />
        {CHART_MODE_ITEMS.map(item => {
          const isActive = item.kind === value;
          const iconColor = isActive
            ? pagePalette.textPrimary
            : isDark
              ? 'rgba(255, 255, 255, 0.72)'
              : 'rgba(15, 23, 42, 0.56)';
          return (
            <Pressable
              key={item.kind}
              onPress={() => handleSelect(item.kind)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isActive }}
              style={styles.switcherItem}
            >
              <Ionicons name={item.ionicon} size={18} color={iconColor} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export interface ReportAccountSelectorProps {
  prefix?: string;
  accounts: readonly AccountResponse[];
  selectedAccountId: number | null;
  onSelect: (accountId: number | null) => void;
  variant?: 'inline' | 'chip';
}

export const ReportAccountSelector: React.FC<ReportAccountSelectorProps> = ({
  prefix,
  accounts,
  selectedAccountId,
  onSelect,
  variant = 'inline',
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const isDark = colors.isDark;

  const selectedLabel = useMemo(() => {
    if (selectedAccountId === null) return 'Все счета';
    return accounts.find(a => a.id === selectedAccountId)?.name || 'Все счета';
  }, [accounts, selectedAccountId]);

  const handleSelect = useCallback(
    (id: number | null) => {
      Haptics.selectionAsync().catch(() => {});
      onSelect(id);
    },
    [onSelect],
  );

  const handleAndroidPress = useCallback(() => {
    Alert.alert(
      'Выберите счёт',
      undefined,
      [
        {
          text: selectedAccountId === null ? '✓ Все счета' : 'Все счета',
          onPress: () => handleSelect(null),
        },
        ...accounts.map(acc => ({
          text: selectedAccountId === acc.id ? `✓ ${acc.name}` : acc.name,
          onPress: () => handleSelect(acc.id),
        })),
        { text: 'Отмена', style: 'cancel' as const },
      ],
      { userInterfaceStyle: isDark ? 'dark' : 'light' },
    );
  }, [accounts, handleSelect, isDark, selectedAccountId]);

  const chipBg = isDark
    ? 'rgba(255, 255, 255, 0.10)'
    : 'rgba(15, 23, 42, 0.06)';
  const labelColor =
    variant === 'chip' ? pagePalette.textPrimary : pagePalette.textSecondary;

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.selectorRow}>
        {prefix ? (
          <Text
            style={[styles.inlinePrefix, { color: pagePalette.textPrimary }]}
            numberOfLines={1}
          >
            {`${prefix} ·`}
          </Text>
        ) : null}
        <Host
          matchContents
          colorScheme={isDark ? 'dark' : 'light'}
          ignoreSafeArea="all"
        >
          <Menu
            label={
              <HStack spacing={4} alignment="center">
                <SwiftUIText
                  modifiers={[
                    font({
                      size: variant === 'chip' ? 14 : 15,
                      weight: variant === 'chip' ? 'semibold' : 'medium',
                    }),
                    foregroundStyle(labelColor),
                  ]}
                >
                  {selectedLabel}
                </SwiftUIText>
                <SwiftUIImage
                  systemName="chevron.down"
                  size={10}
                  color={labelColor}
                />
              </HStack>
            }
          >
            <Toggle
              label="Все счета"
              systemImage="rectangle.stack"
              isOn={selectedAccountId === null}
              onIsOnChange={() => handleSelect(null)}
            />
            {accounts.map(acc => (
              <Toggle
                key={acc.id}
                label={acc.name || 'Счёт'}
                systemImage={resolveAccountSfSymbol(acc.icon, acc.type)}
                isOn={selectedAccountId === acc.id}
                onIsOnChange={() => handleSelect(acc.id)}
              />
            ))}
          </Menu>
        </Host>
      </View>
    );
  }

  return (
    <View style={styles.selectorRow}>
      {prefix ? (
        <Text
          style={[styles.inlinePrefix, { color: pagePalette.textPrimary }]}
          numberOfLines={1}
        >
          {`${prefix} ·`}
        </Text>
      ) : null}
      <Pressable
        onPress={handleAndroidPress}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Счёт: ${selectedLabel}`}
        style={({ pressed }) => [
          variant === 'chip'
            ? [styles.accountChip, { backgroundColor: chipBg }]
            : styles.accountInline,
          pressed && styles.pressed,
        ]}
      >
        <Text
          style={[
            variant === 'chip' ? styles.chipText : styles.inlineText,
            { color: labelColor },
          ]}
          numberOfLines={1}
        >
          {selectedLabel}
        </Text>
        <Ionicons name="chevron-down" size={14} color={labelColor} />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  iosSegmentedHost: {
    width: 136,
    height: 36,
  },
  switcherFallback: {
    width: SWITCHER_WIDTH,
    height: SWITCHER_HEIGHT,
    borderRadius: SWITCHER_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  switcherRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: CONTAINER_PADDING,
    gap: ITEM_GAP,
    position: 'relative',
  },
  switcherThumb: {
    position: 'absolute',
    top: CONTAINER_PADDING,
    left: CONTAINER_PADDING,
    width: ITEM_WIDTH,
    height: ITEM_HEIGHT,
    borderRadius: ITEM_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 0,
  },
  switcherItem: {
    width: ITEM_WIDTH,
    height: ITEM_HEIGHT,
    borderRadius: ITEM_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  selectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  accountInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    maxWidth: 180,
  },
  inlinePrefix: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  inlineText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  chipText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.72,
  },
});

