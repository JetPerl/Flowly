import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useNavigation, useRouter } from 'expo-router';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import { BASE_CURRENCIES, type CurrencyItem } from '@/CurrencyListScreen';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { useCurrenciesQuery } from '@/entities/currency/queries';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { SearchEmptyStateCard } from '@/shared/ui';
import {
  OnboardingBottomBar,
  SoftCheckmarkIcon,
  useOnboardingBottomMetrics,
} from '../components/OnboardingShared';
import { partitionOnboardingCurrencies } from '../domain/onboardingHelpers';
import { useOnboardingFlow } from '../OnboardingFlowContext';

export function OnboardingCurrencyScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { setMainCurrency } = useMainCurrency();
  const currenciesQuery = useCurrenciesQuery();
  const { selectedCurrency, setSelectedCurrency, submitting } =
    useOnboardingFlow();
  const { insets, bottomBarPaddingBottom, bottomBlurHeight, scrollBottomPadding } =
    useOnboardingBottomMetrics();
  const [query, setQuery] = useState('');

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: 'Поиск',
        ...(Platform.OS === 'ios'
          ? {
              placement: 'stacked' as const,
              hideWhenScrolling: false,
              tintColor: pagePalette.textPrimary,
            }
          : {}),
        textColor: pagePalette.textPrimary,
        headerIconColor: pagePalette.textSecondary,
        hintTextColor: pagePalette.textSecondary,
        onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
          setQuery((nativeEvent.text ?? '').toString()),
        onCancelButtonPress: () => setQuery(''),
        onClose: () => setQuery(''),
      },
    });
  }, [navigation, pagePalette.textPrimary, pagePalette.textSecondary]);

  const allCurrencies = useMemo<CurrencyItem[]>(() => {
    const byCode = new Map<string, CurrencyItem>();
    for (const item of BASE_CURRENCIES) {
      byCode.set(item.code.toUpperCase(), item);
    }
    const remote = Array.isArray(currenciesQuery.data)
      ? currenciesQuery.data
      : [];
    for (const item of remote) {
      const code = item.code?.trim().toUpperCase();
      if (!code) continue;
      const existing = byCode.get(code);
      byCode.set(code, {
        code,
        name: item.name || existing?.name || code,
        symbol: item.symbol || existing?.symbol || code,
        countryCode: item.countryCode ?? existing?.countryCode ?? null,
      });
    }
    return Array.from(byCode.values());
  }, [currenciesQuery.data]);

  const { popular: popularCurrencies, others: otherCurrencies } = useMemo(
    () => partitionOnboardingCurrencies(allCurrencies),
    [allCurrencies],
  );

  const filteredCurrencies = useMemo<CurrencyItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCurrencies;
    return allCurrencies.filter(
      item =>
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.symbol.toLowerCase().includes(q),
    );
  }, [allCurrencies, query]);

  const handleContinue = useCallback(() => {
    Keyboard.dismiss();
    setMainCurrency(selectedCurrency);
    router.push('/onboarding/account');
  }, [router, selectedCurrency, setMainCurrency]);

  const accentCheckBg = pagePalette.isDark ? '#FFFFFF' : '#111827';
  const accentCheckFg = pagePalette.isDark ? '#111827' : '#FFFFFF';
  const isSearching = query.trim().length > 0;

  const renderCurrencyRow = (item: CurrencyItem, isLast: boolean) => {
    const isSelected = item.code.toUpperCase() === selectedCurrency;
    return (
      <Pressable
        key={item.code}
        onPress={() => setSelectedCurrency(item.code.toUpperCase())}
        accessibilityRole="button"
        accessibilityLabel={`${item.code}, ${item.name}`}
        accessibilityState={{ selected: isSelected }}
        style={({ pressed }) => [
          styles.currencyRow,
          !isLast && {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.divider,
          },
          pressed && styles.rowPressed,
        ]}
      >
        <CountryFlagIcon
          currencyCode={item.code}
          countryCode={item.countryCode}
          size={36}
          backgroundColor={colors.iconSurface}
          fallbackText={item.symbol}
          fallbackTextStyle={[
            styles.currencyFallbackSymbol,
            { color: pagePalette.textPrimary },
          ]}
        />
        <View style={styles.currencyTextCol}>
          <Text
            style={[styles.rowTitle, { color: pagePalette.textPrimary }]}
            numberOfLines={1}
          >
            {item.code}
          </Text>
          <Text
            style={[styles.rowSubtitle, { color: pagePalette.textSecondary }]}
            numberOfLines={1}
          >
            {item.name}
          </Text>
        </View>
        {isSelected ? (
          <View
            style={[styles.selectedCheck, { backgroundColor: accentCheckBg }]}
          >
            <SoftCheckmarkIcon size={14} color={accentCheckFg} strokeWidth={2.8} />
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Основная валюта',
        }}
      />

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
          В этой валюте будет отображаться общий баланс, графики и конвертер
        </Text>

        {isSearching ? (
          filteredCurrencies.length > 0 ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: pagePalette.block,
                  borderColor: pagePalette.blockBorder,
                },
              ]}
            >
              {filteredCurrencies.map((item, idx) =>
                renderCurrencyRow(item, idx === filteredCurrencies.length - 1),
              )}
            </View>
          ) : (
            <SearchEmptyStateCard
              title="Валюта не найдена"
              subtitle="Попробуйте ввести код, например USD или EUR"
            />
          )
        ) : (
          <View style={styles.cardsStack}>
            <View style={styles.groupBlock}>
              <Text
                style={[
                  styles.groupLabel,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Популярные
              </Text>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: pagePalette.block,
                    borderColor: pagePalette.blockBorder,
                  },
                ]}
              >
                {popularCurrencies.map((item, idx) =>
                  renderCurrencyRow(item, idx === popularCurrencies.length - 1),
                )}
              </View>
            </View>

            <View style={styles.groupBlock}>
              <Text
                style={[
                  styles.groupLabel,
                  { color: pagePalette.textSecondary },
                ]}
              >
                Все валюты
              </Text>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: pagePalette.block,
                    borderColor: pagePalette.blockBorder,
                  },
                ]}
              >
                {otherCurrencies.map((item, idx) =>
                  renderCurrencyRow(item, idx === otherCurrencies.length - 1),
                )}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <OnboardingBottomBar
        label={`Продолжить · ${selectedCurrency}`}
        disabled={submitting || !selectedCurrency}
        onPress={handleContinue}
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
    gap: 16,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    paddingHorizontal: 2,
  },
  cardsStack: {
    gap: 18,
  },
  groupBlock: {
    gap: 8,
  },
  groupLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.08,
    paddingHorizontal: 16,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  currencyFallbackSymbol: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
  },
  currencyTextCol: {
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
  selectedCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPressed: {
    opacity: 0.78,
  },
});

export default OnboardingCurrencyScreen;

