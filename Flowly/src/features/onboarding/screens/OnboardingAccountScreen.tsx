import React, { useCallback, useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import { validateEntityName } from '@/components/crud/entityConstants';
import {
  useAccountsQuery,
  useCreateAccountMutation,
} from '@/entities/account/queries';
import { usePickerSessionStore } from '@/features/pickers';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import type { AccountType } from '@/types/account';
import { getCurrencySymbol } from '@/utils/currency';
import {
  OnboardingBottomBar,
  OnboardingFloatingTextField,
  SoftCheckmarkIcon,
  createOnboardingSkipHeaderOptions,
  useOnboardingBottomMetrics,
} from '../components/OnboardingShared';
import {
  ONBOARDING_ACCOUNT_PRESETS,
  type OnboardingAccountPreset,
} from '../domain/onboardingHelpers';
import { useOnboardingFlow } from '../OnboardingFlowContext';

const DEFAULT_PRESET = ONBOARDING_ACCOUNT_PRESETS[0];
const PRESET_DEFAULT_NAMES = new Set(
  ONBOARDING_ACCOUNT_PRESETS.map(p => p.defaultName),
);

function formatBalanceDisplay(value: number, currency: string): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const isNegative = safeVal < 0;
  const absVal = Math.abs(safeVal);
  const hasFraction = Math.round(absVal * 100) % 100 !== 0;
  const formatted = absVal.toLocaleString('ru-RU', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const symbol = getCurrencySymbol(currency);
  return `${isNegative ? '− ' : ''}${formatted} ${symbol}`;
}

function resolvePresetCircleBg(
  color: string,
  isDark: boolean,
): { circleBg: string; iconColor: string } {
  const normalized = color.trim().toUpperCase();
  if (normalized === '#22252A' && isDark) {
    return {
      circleBg: 'rgba(255, 255, 255, 0.12)',
      iconColor: '#E2E8F0',
    };
  }
  return {
    circleBg: `${normalized}${isDark ? '26' : '1C'}`,
    iconColor: normalized,
  };
}

export function OnboardingAccountScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const accountsQuery = useAccountsQuery();
  const createAccountMutation = useCreateAccountMutation();
  const registerBalancePicker = usePickerSessionStore(
    s => s.registerBalancePicker,
  );
  const {
    selectedCurrency,
    createdAccountInSession,
    setCreatedAccountInSession,
    submitting,
    setSubmitting,
  } = useOnboardingFlow();
  const { insets, bottomBarPaddingBottom, bottomBlurHeight, scrollBottomPadding } =
    useOnboardingBottomMetrics();

  const [selectedPresetId, setSelectedPresetId] = useState<
    OnboardingAccountPreset['id']
  >(DEFAULT_PRESET.id);
  const [accountName, setAccountName] = useState<string>(
    DEFAULT_PRESET.defaultName,
  );
  const [accountType, setAccountType] = useState<AccountType>(
    DEFAULT_PRESET.type,
  );
  const [accountIcon, setAccountIcon] = useState<string>(DEFAULT_PRESET.icon);
  const [accountColor, setAccountColor] = useState<string>(
    DEFAULT_PRESET.color,
  );
  const [balanceValue, setBalanceValue] = useState<number>(0);
  const [balanceEdited, setBalanceEdited] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const hasExistingAccount =
    createdAccountInSession ||
    (Array.isArray(accountsQuery.data) && accountsQuery.data.length > 0);

  const handleSkip = useCallback(() => {
    Keyboard.dismiss();
    setAccountError(null);
    router.push('/onboarding/ready');
  }, [router]);

  const handleSelectPreset = useCallback(
    (preset: OnboardingAccountPreset) => {
      setSelectedPresetId(preset.id);
      setAccountType(preset.type);
      setAccountIcon(preset.icon);
      setAccountColor(preset.color);
      setAccountName(prev => {
        const trimmed = prev.trim();
        if (!trimmed || PRESET_DEFAULT_NAMES.has(trimmed)) {
          return preset.defaultName;
        }
        return prev;
      });
      if (accountError) setAccountError(null);
    },
    [accountError],
  );

  const handleOpenBalanceInput = useCallback(() => {
    Keyboard.dismiss();
    const sessionId = registerBalancePicker(amount => {
      setBalanceValue(Math.max(0, Math.round(amount * 100) / 100));
      setBalanceEdited(true);
      if (accountError) setAccountError(null);
    });
    router.push({
      pathname: '/transactions/new/balance-input',
      params: {
        sessionId,
        initialAmount: String(balanceValue),
        currency: selectedCurrency,
        allowNegative: '0',
        title: 'Начальный баланс',
      },
    });
  }, [
    accountError,
    balanceValue,
    registerBalancePicker,
    router,
    selectedCurrency,
  ]);

  const handleContinue = useCallback(async () => {
    Keyboard.dismiss();
    if (hasExistingAccount && !balanceEdited) {
      setAccountError(null);
      router.push('/onboarding/ready');
      return;
    }

    const nameError = validateEntityName(
      accountName,
      'Название счёта',
      2,
      50,
    );
    if (nameError) {
      setAccountError(nameError);
      return;
    }

    setAccountError(null);
    setSubmitting(true);
    try {
      await createAccountMutation.mutateAsync({
        name: accountName.trim(),
        balance: balanceValue,
        currency: selectedCurrency,
        type: accountType,
        color: accountColor,
        icon: accountIcon,
      });
      setCreatedAccountInSession(true);
      setBalanceEdited(false);
      router.push('/onboarding/ready');
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : 'Не удалось создать счёт';
      setAccountError(msg);
    } finally {
      setSubmitting(false);
    }
  }, [
    accountColor,
    accountIcon,
    accountName,
    accountType,
    balanceEdited,
    balanceValue,
    createAccountMutation,
    hasExistingAccount,
    router,
    selectedCurrency,
    setCreatedAccountInSession,
    setSubmitting,
  ]);

  const headerOptions = useMemo(
    () =>
      createOnboardingSkipHeaderOptions({
        tintColor: pagePalette.textSecondary,
        disabled: submitting,
        onSkip: handleSkip,
      }),
    [handleSkip, pagePalette.textSecondary, submitting],
  );

  const inputSurfaceBg = pagePalette.isDark
    ? pagePalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = pagePalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = pagePalette.isDark ? '#1C1C1E' : '#FFFFFF';
  const underlineDefaultColor = pagePalette.isDark
    ? 'rgba(255, 255, 255, 0.42)'
    : 'rgba(15, 23, 42, 0.45)';
  const accentCheckBg = pagePalette.isDark ? '#FFFFFF' : '#111827';
  const accentCheckFg = pagePalette.isDark ? '#111827' : '#FFFFFF';

  const ctaLabel =
    hasExistingAccount && !balanceEdited
      ? 'Продолжить'
      : submitting
        ? 'Создаём...'
        : 'Создать счёт и продолжить';

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Первый счёт',
          ...headerOptions,
        }}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Platform.OS === 'ios' ? 12 : insets.top + 56 + 12,
              paddingBottom: scrollBottomPadding,
            },
          ]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          indicatorStyle={pagePalette.isDark ? 'white' : 'black'}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
            Добавьте счёт, чтобы сразу видеть баланс и вести учёт операций
          </Text>

          {hasExistingAccount ? (
            <View
              style={[
                styles.infoBanner,
                {
                  backgroundColor: pagePalette.block,
                  borderColor: pagePalette.blockBorder,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={colors.income}
              />
              <Text
                style={[
                  styles.infoBannerText,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Счёт уже добавлен. Можно продолжить или создать ещё один
              </Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <OnboardingFloatingTextField
              label="Название счёта"
              value={accountName}
              onChangeText={val => {
                setAccountName(val);
                if (accountError) setAccountError(null);
              }}
              editable={!submitting}
              maxLength={50}
              surfaceBg={inputSurfaceBg}
              textColor={pagePalette.textPrimary}
              labelColor={pagePalette.textSecondary}
              clearBtnBg={clearBtnBg}
              clearIconColor={clearIconColor}
              isDark={pagePalette.isDark}
            />
            {accountError ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {accountError}
              </Text>
            ) : null}
          </View>

          {/* Standalone balance card matching account-new */}
          <View
            style={[
              styles.balanceCard,
              {
                backgroundColor: pagePalette.block,
                borderColor: pagePalette.blockBorder,
              },
            ]}
          >
            <Pressable
              onPress={handleOpenBalanceInput}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel={`Начальный баланс: ${formatBalanceDisplay(balanceValue, selectedCurrency)}`}
              style={({ pressed }) => [
                styles.balanceRow,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.rowIconSlot}>
                <Ionicons
                  name="wallet-outline"
                  size={20}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.textCol}>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: pagePalette.textPrimary },
                  ]}
                >
                  Начальный баланс
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Стартовая сумма на счёте
                </Text>
              </View>
              <View style={styles.rowRight}>
                <View
                  style={[
                    styles.valueUnderlineWrap,
                    { borderBottomColor: underlineDefaultColor },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.65}
                    style={[
                      styles.balanceValue,
                      { color: pagePalette.textPrimary },
                    ]}
                  >
                    {formatBalanceDisplay(balanceValue, selectedCurrency)}
                  </Text>
                </View>
              </View>
            </Pressable>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: pagePalette.block,
                borderColor: pagePalette.blockBorder,
              },
            ]}
          >
            {ONBOARDING_ACCOUNT_PRESETS.map((preset, idx) => {
              const isSelected = preset.id === selectedPresetId;
              const { circleBg, iconColor } = resolvePresetCircleBg(
                preset.color,
                pagePalette.isDark,
              );
              return (
                <Pressable
                  key={preset.id}
                  onPress={() => handleSelectPreset(preset)}
                  accessibilityRole="button"
                  accessibilityLabel={preset.label}
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [
                    styles.presetRow,
                    idx < ONBOARDING_ACCOUNT_PRESETS.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.divider,
                    },
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.presetIconCircle,
                      { backgroundColor: circleBg },
                    ]}
                  >
                    <CategoryIcon
                      name={preset.icon}
                      color={iconColor}
                      backgroundColor="transparent"
                      fallbackColor="transparent"
                      size={26}
                    />
                  </View>
                  <View style={styles.textCol}>
                    <Text
                      style={[
                        styles.rowTitle,
                        { color: pagePalette.textPrimary },
                      ]}
                    >
                      {preset.label}
                    </Text>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: pagePalette.textSecondary },
                      ]}
                    >
                      {preset.description}
                    </Text>
                  </View>
                  {isSelected ? (
                    <View
                      style={[
                        styles.selectedCheck,
                        { backgroundColor: accentCheckBg },
                      ]}
                    >
                      <SoftCheckmarkIcon
                        size={14}
                        color={accentCheckFg}
                        strokeWidth={2.8}
                      />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <OnboardingBottomBar
        label={ctaLabel}
        loading={submitting}
        disabled={submitting}
        onPress={() => {
          void handleContinue();
        }}
        bottomBarPaddingBottom={bottomBarPaddingBottom}
        bottomBlurHeight={bottomBlurHeight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 14,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    paddingHorizontal: 2,
    marginBottom: 2,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoBannerText: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: -0.15,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  balanceCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 8,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 14,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 16,
  },
  rowIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  presetIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 2,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    flexShrink: 0,
  },
  valueUnderlineWrap: {
    maxWidth: 148,
    paddingBottom: 2,
    borderBottomWidth: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  balanceValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  selectedCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldGroup: {
    gap: 6,
  },
  errorText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    paddingHorizontal: 16,
  },
  rowPressed: {
    opacity: 0.78,
  },
});

export default OnboardingAccountScreen;

