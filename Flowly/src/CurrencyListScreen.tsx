import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Platform,
} from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import { useAuth } from '@/auth/AuthContext';
import { useMainCurrency } from '@/currency/CurrencyContext';
import { CURRENCY_FAVORITES_STORAGE_KEY } from '@/currency/currencyStorage';
import {
  useCurrenciesQuery,
  useFavoriteCurrenciesQuery,
  useToggleFavoriteCurrencyMutation,
} from '@/entities/currency/queries';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import Octicons from '@expo/vector-icons/Octicons';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { SearchEmptyStateCard } from '@/shared/ui';

export type CurrencyItem = {
  code: string;
  name: string;
  symbol: string;
  countryCode?: string | null;
};

export const BASE_CURRENCIES: CurrencyItem[] = [
  { code: 'BYN', name: 'Белорусский рубль', symbol: 'Br' },
  { code: 'EUR', name: 'Евро', symbol: '€' },
  { code: 'USD', name: 'Доллар США', symbol: '$' },
  { code: 'AED', name: 'Дирхам ОАЭ', symbol: 'د.إ' },
  { code: 'AFN', name: 'Афгани', symbol: '؋' },
  { code: 'ALL', name: 'Албанский лек', symbol: 'L' },
  { code: 'AMD', name: 'Армянский драм', symbol: '֏' },
  { code: 'ANG', name: 'Нидерландский антильский гульден', symbol: 'ƒ' },
  { code: 'AOA', name: 'Ангольская кванза', symbol: 'Kz' },
  { code: 'ARS', name: 'Аргентинский песо', symbol: '$' },
  { code: 'AUD', name: 'Австралийский доллар', symbol: '$' },
  { code: 'AZN', name: 'Азербайджанский манат', symbol: '₼' },
  { code: 'BGN', name: 'Болгарский лев', symbol: 'лв' },
  { code: 'BRL', name: 'Бразильский реал', symbol: 'R$' },
  { code: 'CAD', name: 'Канадский доллар', symbol: '$' },
  { code: 'CHF', name: 'Швейцарский франк', symbol: '₣' },
  { code: 'CNY', name: 'Юань', symbol: '¥' },
  { code: 'CZK', name: 'Чешская крона', symbol: 'Kč' },
  { code: 'DKK', name: 'Датская крона', symbol: 'kr' },
  { code: 'EGP', name: 'Египетский фунт', symbol: '£' },
  { code: 'GBP', name: 'Фунт стерлингов', symbol: '£' },
  { code: 'HKD', name: 'Гонконгский доллар', symbol: '$' },
  { code: 'HUF', name: 'Венгерский форинт', symbol: 'Ft' },
  { code: 'ILS', name: 'Новый израильский шекель', symbol: '₪' },
  { code: 'INR', name: 'Индийская рупия', symbol: '₹' },
  { code: 'JPY', name: 'Японская иена', symbol: '¥' },
  { code: 'KZT', name: 'Казахстанский тенге', symbol: '₸' },
  { code: 'MXN', name: 'Мексиканский песо', symbol: '$' },
  { code: 'NOK', name: 'Норвежская крона', symbol: 'kr' },
  { code: 'PLN', name: 'Польский злотый', symbol: 'zł' },
  { code: 'RON', name: 'Румынский лей', symbol: 'lei' },
  { code: 'RUB', name: 'Российский рубль', symbol: '₽' },
  { code: 'SEK', name: 'Шведская крона', symbol: 'kr' },
  { code: 'SGD', name: 'Сингапурский доллар', symbol: '$' },
  { code: 'TRY', name: 'Турецкая лира', symbol: '₺' },
  { code: 'UAH', name: 'Украинская гривна', symbol: '₴' },
  { code: 'ZAR', name: 'Южноафриканский рэнд', symbol: 'R' },
  { code: 'NZD', name: 'Новозеландский доллар', symbol: '$' },
  { code: 'IDR', name: 'Индонезийская рупия', symbol: 'Rp' },
  { code: 'PHP', name: 'Филиппинское песо', symbol: '₱' },
  { code: 'THB', name: 'Таиландский бат', symbol: '฿' },
  { code: 'KRW', name: 'Южнокорейская вона', symbol: '₩' },
  { code: 'MAD', name: 'Марокканский дирхам', symbol: 'د.م.' },
  { code: 'MYR', name: 'Малайзийский ринггит', symbol: 'RM' },
  { code: 'COP', name: 'Колумбийское песо', symbol: '$' },
  { code: 'CLP', name: 'Чилийское песо', symbol: '$' },
  { code: 'PEN', name: 'Перуанский соль', symbol: 'S/' },
  { code: 'SAR', name: 'Саудовский риял', symbol: 'ر.س' },
  { code: 'BHD', name: 'Бахрейнский динар', symbol: '.د.ب' },
  { code: 'TWD', name: 'Новый тайваньский доллар', symbol: 'NT$' },
  { code: 'VND', name: 'Вьетнамский донг', symbol: '₫' },
  { code: 'RSD', name: 'Сербский динар', symbol: 'дин.' },
  { code: 'HRK', name: 'Хорватская куна', symbol: 'kn' },
  { code: 'XOF', name: 'Западноафриканский франк CFA', symbol: 'CFA' },
];

export interface CurrencyListScreenProps {
  selectedCurrency?: string;
  excludeCurrencies?: readonly string[];
  onSelectCurrency?: (code: string) => void;
  variant?: 'page' | 'modal';
}

const CurrencyListScreen: React.FC<CurrencyListScreenProps> = ({
  selectedCurrency,
  excludeCurrencies,
  onSelectCurrency,
  variant = 'page',
}) => {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useStableSafeAreaInsets();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const modalPalette = useModalPalette();
  const isPageVariant = variant === 'page';
  const activePalette = isPageVariant ? pagePalette : modalPalette;
  const screenBg = activePalette.background;
  const blockBg = activePalette.block;
  const blockBorder = activePalette.blockBorder;
  const primaryTextColor = activePalette.textPrimary;
  const secondaryTextColor = activePalette.textSecondary;
  const { isAuthenticated } = useAuth();
  const { mainCurrency, setMainCurrency } = useMainCurrency();
  const currenciesQuery = useCurrenciesQuery();
  const favoritesQuery = useFavoriteCurrenciesQuery(isAuthenticated);
  const toggleFavoriteMutation = useToggleFavoriteCurrencyMutation();
  const [query, setQuery] = useState('');
  const [selectedCode, setSelectedCode] = useState(
    (selectedCurrency || mainCurrency || 'USD').toUpperCase(),
  );
  const [localFavorites, setLocalFavorites] = useState<Set<string>>(() => new Set(['EUR', 'USD']));
  const favoritesDirtyRef = useRef(false);

  useEffect(() => {
    if (selectedCurrency) {
      setSelectedCode(selectedCurrency.toUpperCase());
    }
  }, [selectedCurrency]);

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: 'Поиск',
        ...(Platform.OS === 'ios'
          ? {
              placement: 'stacked' as const,
              hideWhenScrolling: false,
              tintColor: primaryTextColor,
            }
          : {}),
        textColor: primaryTextColor,
        headerIconColor: secondaryTextColor,
        hintTextColor: secondaryTextColor,
        onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
          setQuery((nativeEvent.text ?? '').toString()),
        onCancelButtonPress: () => setQuery(''),
        onClose: () => setQuery(''),
      },
    });
  }, [navigation, primaryTextColor, secondaryTextColor]);

  // Load local favorites fallback when signed out or before server cache hydrates
  useEffect(() => {
    if (isAuthenticated && favoritesQuery.data !== undefined) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const stored = await AsyncStorage.getItem(CURRENCY_FAVORITES_STORAGE_KEY);
        if (stored && !cancelled && !favoritesDirtyRef.current) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const next = new Set(parsed.map((v: unknown) => String(v).toUpperCase()));
            setLocalFavorites(next);
          }
        }
      } catch (e) {
        console.warn('Не удалось загрузить избранные валюты', e);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [favoritesQuery.data, isAuthenticated]);

  const favorites = useMemo(() => {
    if (isAuthenticated && Array.isArray(favoritesQuery.data)) {
      return new Set(favoritesQuery.data.map(code => code.trim().toUpperCase()));
    }
    return localFavorites;
  }, [favoritesQuery.data, isAuthenticated, localFavorites]);

  const catalog = useMemo<CurrencyItem[]>(() => {
    const serverItems = currenciesQuery.data;
    if (Array.isArray(serverItems) && serverItems.length > 0) {
      return serverItems.map(item => ({
        code: item.code,
        name: item.name,
        symbol: item.symbol,
        countryCode: item.countryCode,
      }));
    }
    return BASE_CURRENCIES;
  }, [currenciesQuery.data]);

  const excludedSet = useMemo(() => {
    if (!Array.isArray(excludeCurrencies)) return null;
    return new Set(
      excludeCurrencies
        .map(code => (typeof code === 'string' ? code.trim().toUpperCase() : ''))
        .filter(Boolean),
    );
  }, [excludeCurrencies]);

  const filtered = useMemo(() => {
    const base = excludedSet
      ? catalog.filter(item => !excludedSet.has(item.code))
      : catalog;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      item =>
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.symbol.toLowerCase().includes(q),
    );
  }, [catalog, excludedSet, query]);

  const favoriteList = useMemo(
    () => filtered.filter(item => favorites.has(item.code)),
    [filtered, favorites],
  );

  const otherList = useMemo(
    () => filtered.filter(item => !favorites.has(item.code)),
    [filtered, favorites],
  );

  const toggleFavorite = useCallback(
    (code: string) => {
      const upper = code.trim().toUpperCase();
      favoritesDirtyRef.current = true;
      const nextIsFavorite = !favorites.has(upper);

      if (isAuthenticated) {
        const nextSet = new Set(favorites);
        if (nextIsFavorite) {
          nextSet.add(upper);
        } else {
          nextSet.delete(upper);
        }
        setLocalFavorites(nextSet);
        AsyncStorage.setItem(
          CURRENCY_FAVORITES_STORAGE_KEY,
          JSON.stringify(Array.from(nextSet)),
        ).catch(() => {});
        toggleFavoriteMutation.mutate({ code: upper, nextIsFavorite });
        return;
      }

      setLocalFavorites(prev => {
        const next = new Set(prev);
        if (next.has(upper)) {
          next.delete(upper);
        } else {
          next.add(upper);
        }
        AsyncStorage.setItem(
          CURRENCY_FAVORITES_STORAGE_KEY,
          JSON.stringify(Array.from(next)),
        ).catch(e => {
          console.warn('Не удалось сохранить избранные валюты', e);
        });
        return next;
      });
    },
    [favorites, isAuthenticated, toggleFavoriteMutation],
  );

  const handleSelectRow = useCallback(
    (code: string) => {
      setSelectedCode(code);
      if (onSelectCurrency) {
        onSelectCurrency(code);
        return;
      }
      setMainCurrency(code);
      router.back();
    },
    [onSelectCurrency, router, setMainCurrency],
  );

  const starInactiveColor = colors.isDark ? 'rgba(255, 255, 255, 0.25)' : '#c9ced6';
  const selectedBadgeBg = primaryTextColor;
  const selectedBadgeCheckColor = blockBg;

  const renderCurrencyRow = (item: CurrencyItem, index: number, list: CurrencyItem[]) => {
    const isFavorite = favorites.has(item.code);
    const isSelected = excludedSet ? false : selectedCode === item.code;
    const isLast = index === list.length - 1;

    return (
      <TouchableOpacity
        key={item.code}
        style={[
          styles.row,
          {
            borderBottomColor: colors.divider,
            borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
          },
        ]}
        activeOpacity={0.8}
        onPress={() => handleSelectRow(item.code)}
      >
        <TouchableOpacity
          style={styles.starHit}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => toggleFavorite(item.code)}
        >
          <Octicons
            name={isFavorite ? 'star-fill' : 'star'}
            size={20}
            color={isFavorite ? selectedBadgeBg : starInactiveColor}
          />
        </TouchableOpacity>
        <CountryFlagIcon
          countryCode={item.countryCode}
          currencyCode={item.code}
          size={44}
          backgroundColor={colors.iconSurface}
          fallbackText={item.symbol}
          fallbackTextStyle={[styles.flagFallbackSymbol, { color: primaryTextColor }]}
          style={styles.flagIcon}
        />
        <View style={styles.nameWrapper}>
          <Text
            numberOfLines={2}
            style={[styles.name, { color: primaryTextColor }]}
          >
            {item.name} ({item.symbol})
          </Text>
          <Text style={[styles.codeSubtitle, { color: secondaryTextColor }]}>
            {item.code}
          </Text>
        </View>
        <View style={styles.checkmarkSlot}>
          {isSelected ? (
            <View
              style={[
                styles.selectedBadgeCircle,
                { backgroundColor: selectedBadgeBg },
              ]}
            >
              <FontAwesome6
                name="check"
                size={11}
                color={selectedBadgeCheckColor}
              />
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const sectionCardThemeStyle = {
    backgroundColor: blockBg,
    borderColor: blockBorder,
  };

  return (
    <>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <ScrollView
        style={[styles.scroll, { backgroundColor: screenBg }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            backgroundColor: screenBg,
            paddingBottom: Math.max(insets.bottom + 24, 44),
          },
        ]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        {filtered.length === 0 && query.trim().length > 0 ? (
          <SearchEmptyStateCard
            query={query}
            variant={isPageVariant ? 'page' : 'modal'}
            style={styles.searchEmptyCard}
          />
        ) : null}
        {favoriteList.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: secondaryTextColor }]}>Избранные</Text>
            <View style={[styles.sectionCard, sectionCardThemeStyle]}>
              {favoriteList.map((item, idx) => renderCurrencyRow(item, idx, favoriteList))}
            </View>
            <Text
              style={[
                styles.sectionTitle,
                styles.sectionTitleOffset,
                { color: secondaryTextColor },
              ]}
            >
              Все валюты
            </Text>
          </>
        )}
        {favoriteList.length === 0 && otherList.length > 0 && (
          <Text style={[styles.sectionTitle, { color: secondaryTextColor }]}>Все валюты</Text>
        )}
        {otherList.length > 0 && (
          <View style={[styles.sectionCard, sectionCardThemeStyle]}>
            {otherList.map((item, idx) => renderCurrencyRow(item, idx, otherList))}
          </View>
        )}
      </ScrollView>
    </>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  contentContainer: {
    paddingTop: 18,
    paddingBottom: 44,
  },
  sectionTitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    fontFamily: APP_FONT_FAMILY,
    letterSpacing: -0.15,
    marginHorizontal: SCREEN_HORIZONTAL_PADDING + 4,
    marginBottom: 10,
  },
  sectionTitleOffset: {
    marginTop: 24,
  },
  sectionCard: {
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  searchEmptyCard: {
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    paddingVertical: 12,
  },
  starHit: {
    width: 28,
    marginRight: 12,
    alignItems: 'center',
  },
  flagIcon: {
    marginRight: 12,
  },
  flagFallbackSymbol: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
  },
  nameWrapper: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  name: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  codeSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    marginTop: 1,
  },
  checkmarkSlot: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default CurrencyListScreen;
