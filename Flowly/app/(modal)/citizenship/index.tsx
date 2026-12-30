import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import {
  MAX_CITIZENSHIPS_LENGTH,
  filterCitizenships,
  formatCitizenshipsCodes,
  isoCodeToFlagEmoji,
  parseCitizenshipsString,
  type CitizenshipOption,
} from '@/data/citizenships';
import { usePickerSessionStore } from '@/features/pickers/pickerSessionStore';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  BottomFeatheredBlur,
  ModalPrimaryButton,
  SearchEmptyStateCard,
  createModalHeaderButtons,
  useToast,
} from '@/shared/ui';

const SCREEN_TITLE = 'Все гражданства';

interface CitizenshipRowProps {
  item: CitizenshipOption;
  checked: boolean;
  isFirst: boolean;
  isLast: boolean;
  isDark: boolean;
  blockBg: string;
  flagBg: string;
  primaryTextColor: string;
  secondaryTextColor: string;
  checkedBg: string;
  checkIconColor: string;
  dividerColor: string;
  onToggle: (code: string) => void;
}

const CitizenshipRow = memo(function CitizenshipRowInner({
  item,
  checked,
  isFirst,
  isLast,
  isDark,
  blockBg,
  flagBg,
  primaryTextColor,
  secondaryTextColor,
  checkedBg,
  checkIconColor,
  dividerColor,
  onToggle,
}: CitizenshipRowProps) {
  const handlePress = useCallback(() => {
    onToggle(item.code);
  }, [item.code, onToggle]);

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={handlePress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={item.name}
      style={[
        styles.row,
        { backgroundColor: blockBg },
        isFirst && styles.rowFirst,
        isLast && styles.rowLast,
      ]}
    >
      {/* Exact checkbox geometry & check glyph from ImportOperationRow / OperationsFilterModal */}
      <View
        style={[
          styles.checkboxBox,
          checked
            ? { backgroundColor: checkedBg, borderColor: checkedBg }
            : isDark
              ? styles.checkboxUncheckedDark
              : styles.checkboxUncheckedLight,
        ]}
      >
        {checked ? (
          <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
            <Path
              d="M2.8 7.3L5.6 10.1L11.2 4.2"
              stroke={checkIconColor}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        ) : null}
      </View>

      <CountryFlagIcon
        countryCode={item.code}
        size={44}
        backgroundColor={flagBg}
        fallbackText={isoCodeToFlagEmoji(item.code)}
        fallbackTextStyle={styles.flagEmoji}
        style={styles.flagIcon}
      />

      <View
        style={[
          styles.textCol,
          !isLast && {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: dividerColor,
          },
        ]}
      >
        <Text
          numberOfLines={2}
          style={[styles.countryName, { color: primaryTextColor }]}
        >
          {item.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.countrySubtitle, { color: secondaryTextColor }]}
        >
          {item.subtitle}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

export default function CitizenshipPickerScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ sessionId?: string; selected?: string }>();

  const sessionId = typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const resolvedRef = useRef(false);

  const [selectedCodes, setSelectedCodes] = useState<string[]>(() =>
    parseCitizenshipsString(typeof params.selected === 'string' ? params.selected : null),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    return () => {
      if (sessionId && !resolvedRef.current) {
        usePickerSessionStore.getState().cancelCitizenshipPicker(sessionId);
      }
    };
  }, [sessionId]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const bottomBarPaddingBottom = Math.max(insets.bottom + 14, 28);
  const dockClearance = 60 + bottomBarPaddingBottom;
  const bottomBlurHeight = 38 + 6 + 54 + bottomBarPaddingBottom;

  const handleShowInfo = useCallback(() => {
    Alert.alert(
      'Гражданство',
      'Укажите все имеющиеся у вас гражданства. Эта информация необходима для соблюдения требований местного законодательства.',
      [{ text: 'Понятно' }],
    );
  }, []);

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: () => router.back(),
        onInfo: handleShowInfo,
      }),
    [handleShowInfo, modalPalette.textPrimary, router],
  );

  const searchBarOptions = useMemo(
    () => ({
      placeholder: 'Поиск',
      placement: 'stacked' as const,
      hideWhenScrolling: false,
      textColor: modalPalette.textPrimary,
      headerIconColor: modalPalette.textSecondary,
      hintTextColor: modalPalette.textSecondary,
      onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
        setSearchQuery((nativeEvent.text ?? '').toString()),
      onCancelButtonPress: () => setSearchQuery(''),
      onClose: () => setSearchQuery(''),
    }),
    [modalPalette.textPrimary, modalPalette.textSecondary],
  );

  const filteredCountries = useMemo(
    () => filterCitizenships(searchQuery),
    [searchQuery],
  );

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);

  const handleToggle = useCallback(
    (code: string) => {
      Haptics.selectionAsync().catch(() => {});
      setSelectedCodes(prev => {
        if (prev.includes(code)) {
          return prev.filter(c => c !== code);
        }
        const next = [...prev, code];
        if (formatCitizenshipsCodes(next).length > MAX_CITIZENSHIPS_LENGTH) {
          showToast({
            message: 'Можно указать не более 100 символов',
            tone: 'info',
          });
          return prev;
        }
        return next;
      });
    },
    [showToast],
  );

  const handleApply = useCallback(() => {
    const formatted = formatCitizenshipsCodes(selectedCodes);
    resolvedRef.current = true;
    if (sessionId) {
      usePickerSessionStore.getState().resolveCitizenshipPicker(sessionId, formatted);
    }
    router.back();
  }, [router, selectedCodes, sessionId]);

  const checkedBg = colors.isDark ? '#FFFFFF' : colors.textMain;
  const checkIconColor = colors.isDark ? '#121417' : '#FFFFFF';

  const keyExtractor = useCallback((item: CitizenshipOption) => item.code, []);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<CitizenshipOption>) => (
      <CitizenshipRow
        item={item}
        checked={selectedSet.has(item.code)}
        isFirst={index === 0}
        isLast={index === filteredCountries.length - 1}
        isDark={colors.isDark}
        blockBg={modalPalette.block}
        flagBg={colors.iconSurface}
        primaryTextColor={modalPalette.textPrimary}
        secondaryTextColor={modalPalette.textSecondary}
        checkedBg={checkedBg}
        checkIconColor={checkIconColor}
        dividerColor={colors.divider}
        onToggle={handleToggle}
      />
    ),
    [
      checkIconColor,
      checkedBg,
      colors.divider,
      colors.iconSurface,
      colors.isDark,
      filteredCountries.length,
      handleToggle,
      modalPalette.block,
      modalPalette.textPrimary,
      modalPalette.textSecondary,
      selectedSet,
    ],
  );

  const listEmpty = useMemo(
    () => (
      <SearchEmptyStateCard
        query={searchQuery}
        variant="modal"
        style={styles.searchEmptyCard}
      />
    ),
    [searchQuery],
  );

  const ctaLabel =
    selectedCodes.length > 1 ? `Готово (${selectedCodes.length})` : 'Готово';

  return (
    <>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: SCREEN_TITLE,
          headerLargeTitleEnabled: true,
          headerLargeTitleShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          headerLargeTitleStyle: {
            fontFamily: APP_FONT_FAMILY,
            fontWeight: '700',
            color: modalPalette.textPrimary,
          },
          headerSearchBarOptions: searchBarOptions,
          ...headerButtons,
        }}
      />

      <FlatList
        style={[styles.list, { backgroundColor: modalPalette.background }]}
        data={filteredCountries}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        extraData={selectedSet}
        ListEmptyComponent={listEmpty}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        indicatorStyle={modalPalette.isDark ? 'white' : 'black'}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={9}
        contentContainerStyle={{
          paddingTop: 10,
          paddingBottom: dockClearance + 24,
        }}
      />

      {/* Bottom pinned CTA */}
      <View
        pointerEvents={isKeyboardVisible ? 'none' : 'box-none'}
        style={[
          styles.bottomDock,
          {
            paddingBottom: bottomBarPaddingBottom,
            opacity: isKeyboardVisible ? 0 : 1,
          },
        ]}
      >
        <BottomFeatheredBlur
          height={bottomBlurHeight}
          bottomOffset={-bottomBarPaddingBottom}
        />
        <ModalPrimaryButton
          label={ctaLabel}
          onPress={handleApply}
          accessibilityLabel="Сохранить выбранные гражданства"
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingLeft: 16,
  },
  rowFirst: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 6,
  },
  rowLast: {
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    paddingBottom: 6,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  checkboxUncheckedDark: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  checkboxUncheckedLight: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(15, 23, 42, 0.28)',
  },
  flagIcon: {
    marginRight: 12,
  },
  flagEmoji: {
    fontSize: Platform.OS === 'ios' ? 56 : 34,
    lineHeight: Platform.OS === 'ios' ? 60 : 40,
    textAlign: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 16,
    paddingRight: 16,
    justifyContent: 'center',
  },
  countryName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  countrySubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.08,
    marginTop: 1,
  },
  searchEmptyCard: {
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 6,
  },
});
