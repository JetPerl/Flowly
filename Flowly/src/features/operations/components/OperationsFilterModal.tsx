import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { formatAccountBalance } from '@/features/transactions/domain/transactionFormHelpers';
import {
  APP_FONT_FAMILY,
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import type { AccountResponse } from '@/types/account';

export const FILTER_MODAL_BG_DARK = MODAL_PALETTE_DARK.background;
export const FILTER_BLOCK_BG_DARK = MODAL_PALETTE_DARK.block;
export const FILTER_MODAL_BG_LIGHT = MODAL_PALETTE_LIGHT.background;
export const FILTER_BLOCK_BG_LIGHT = MODAL_PALETTE_LIGHT.block;

const SF_PRO_FONT = APP_FONT_FAMILY;

function getAccountCircleBg(
  accountColor: string | null | undefined,
  isDark: boolean,
  fallbackBg: string,
): string {
  const trimmed = accountColor?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `${trimmed}${isDark ? '26' : '1C'}`;
  }
  return fallbackBg;
}

export interface OperationsFilterContentProps {
  accounts: AccountResponse[];
  draftIds: Set<number>;
  onToggleAccount: (id: number) => void;
  onApply: () => void;
  useAutomaticContentInset?: boolean;
}

export function OperationsFilterContent({
  accounts,
  draftIds,
  onToggleAccount,
  onApply,
  useAutomaticContentInset = false,
}: OperationsFilterContentProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();

  const liquidGlassEnabled = useMemo(() => {
    if (Platform.OS !== 'ios') return false;
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  }, []);

  const modalBg = modalPalette.background;
  const blockBg = modalPalette.block;
  const secondaryTextColor = modalPalette.textSecondary;
  const applyBg = colors.isDark ? '#FFFFFF' : '#181B20';
  const applyTextColor = colors.isDark ? '#121417' : '#FFFFFF';
  const checkboxCheckedBg = colors.isDark ? '#FFFFFF' : colors.textMain;
  const checkboxCheckedStyle = useMemo(
    () => ({
      backgroundColor: checkboxCheckedBg,
      borderColor: checkboxCheckedBg,
    }),
    [checkboxCheckedBg],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <ScrollView
        style={styles.flex}
        contentInsetAdjustmentBehavior={
          useAutomaticContentInset ? 'automatic' : 'never'
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 112 + Math.max(insets.bottom, 16) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.sectionTitle, { color: colors.textMain }]}>
          Личные
        </Text>

        <View
          style={[
            styles.card,
            {
              backgroundColor: blockBg,
              borderColor: colors.cardBorder,
            },
          ]}
        >
          <Text style={[styles.cardHeader, { color: secondaryTextColor }]}>
            Счета
          </Text>

          {accounts.map(acc => {
            const checked = draftIds.has(acc.id);
            const balanceText = formatAccountBalance(acc.balance, acc.currency);
            const iconCircleBg = getAccountCircleBg(
              acc.color,
              colors.isDark,
              colors.iconSurface,
            );
            return (
              <TouchableOpacity
                key={acc.id}
                style={styles.accountRow}
                activeOpacity={0.7}
                onPress={() => onToggleAccount(acc.id)}
              >
                {/* Exact checkbox geometry & check glyph from Statement Import (ImportOperationRow) */}
                <View
                  style={[
                    styles.checkboxBox,
                    checked
                      ? checkboxCheckedStyle
                      : colors.isDark
                        ? styles.checkboxUncheckedDark
                        : styles.checkboxUncheckedLight,
                  ]}
                >
                  {checked ? (
                    <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
                      <Path
                        d="M2.8 7.3L5.6 10.1L11.2 4.2"
                        stroke={colors.isDark ? '#121417' : '#FFFFFF'}
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  ) : null}
                </View>

                <View style={styles.accountIdentity}>
                  <View
                    style={[
                      styles.accountIconCircle,
                      { backgroundColor: iconCircleBg },
                    ]}
                  >
                    <CategoryIcon
                      name={acc.icon || 'wallet'}
                      color={acc.color || colors.iconPrimary}
                      backgroundColor="transparent"
                      size={30}
                    />
                  </View>

                  <Text
                    style={[styles.accountName, { color: colors.textMain }]}
                    numberOfLines={1}
                  >
                    {acc.name || 'Счёт'}
                  </Text>
                </View>

                <Text
                  style={[styles.accountBalance, { color: colors.textMain }]}
                  numberOfLines={1}
                >
                  {balanceText}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <View
        pointerEvents="box-none"
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom + 14, 28) },
        ]}
      >
        <Pressable
          onPress={onApply}
          accessibilityRole="button"
          accessibilityLabel="Применить фильтры"
          style={({ pressed }) => [
            styles.applyOuter,
            !liquidGlassEnabled && pressed && styles.pressedFallback,
          ]}
        >
          <GlassView
            key={colors.isDark ? 'apply-glass-dark' : 'apply-glass-light'}
            glassEffectStyle="regular"
            tintColor={applyBg}
            colorScheme={colors.isDark ? 'dark' : 'light'}
            isInteractive
            style={[styles.applyButton, { backgroundColor: applyBg }]}
          >
            <Text style={[styles.applyText, { color: applyTextColor }]}>
              Применить
            </Text>
          </GlassView>
        </Pressable>
      </View>
    </View>
  );
}

export interface OperationsFilterModalProps {
  visible: boolean;
  accounts: AccountResponse[];
  selectedAccountIds: number[] | null;
  onApply: (nextAccountIds: number[] | null) => void;
  onClose: () => void;
}

export function OperationsFilterModal({
  visible,
  accounts,
  selectedAccountIds,
  onApply,
  onClose,
}: OperationsFilterModalProps) {
  const colors = useThemeColors();

  const allAccountIds = useMemo(
    () => accounts.map(acc => acc.id),
    [accounts],
  );

  const [draftIds, setDraftIds] = useState<Set<number>>(() => new Set(allAccountIds));

  useEffect(() => {
    if (!visible) return;
    if (selectedAccountIds === null) {
      setDraftIds(new Set(allAccountIds));
    } else {
      setDraftIds(new Set(selectedAccountIds));
    }
  }, [allAccountIds, selectedAccountIds, visible]);

  const toggleAccount = (id: number) => {
    setDraftIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const areAllSelected =
    allAccountIds.length > 0 && draftIds.size >= allAccountIds.length;

  const handleToggleAllOrReset = () => {
    if (areAllSelected) {
      setDraftIds(
        allAccountIds.length > 0 ? new Set([allAccountIds[0]]) : new Set(),
      );
    } else {
      setDraftIds(new Set(allAccountIds));
    }
  };

  const handleApply = () => {
    if (draftIds.size === 0 || draftIds.size >= allAccountIds.length) {
      onApply(null);
    } else {
      onApply(Array.from(draftIds));
    }
    onClose();
  };

  const modalBg = colors.isDark ? FILTER_MODAL_BG_DARK : FILTER_MODAL_BG_LIGHT;
  const blockBg = colors.isDark ? FILTER_BLOCK_BG_DARK : FILTER_BLOCK_BG_LIGHT;
  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { backgroundColor: modalBg }]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Закрыть фильтры"
            style={[
              styles.closeCircle,
              {
                backgroundColor: blockBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Ionicons name="close" size={20} color={colors.textMain} />
          </TouchableOpacity>

          <Text style={[styles.headerTitle, { color: colors.textMain }]}>
            Фильтры
          </Text>

          <TouchableOpacity
            onPress={handleToggleAllOrReset}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={areAllSelected ? 'Сбросить фильтры' : 'Выбрать все счета'}
            style={[
              styles.resetPill,
              {
                backgroundColor: blockBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Text style={[styles.resetText, { color: accentBlue }]}>
              {areAllSelected ? 'Сбросить' : 'Выбрать все'}
            </Text>
          </TouchableOpacity>
        </View>

        <OperationsFilterContent
          accounts={accounts}
          draftIds={draftIds}
          onToggleAccount={toggleAccount}
          onApply={handleApply}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  closeCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.43,
  },
  resetPill: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    fontFamily: SF_PRO_FONT,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.23,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  sectionTitle: {
    fontFamily: SF_PRO_FONT,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
    marginBottom: 12,
    marginLeft: 2,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  cardHeader: {
    ...MODAL_TYPOGRAPHY.secondary,
    fontFamily: SF_PRO_FONT,
    letterSpacing: -0.15,
    marginBottom: 8,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 12,
  },
  accountIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  accountIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  // Exact checkbox geometry from ImportOperationRow.tsx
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
  accountName: {
    flex: 1,
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    letterSpacing: -0.31,
    minWidth: 0,
  },
  accountBalance: {
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.31,
    flexShrink: 0,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  applyOuter: {
    borderRadius: 27,
  },
  applyButton: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontFamily: SF_PRO_FONT,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  pressedFallback: {
    opacity: 0.78,
  },
});
