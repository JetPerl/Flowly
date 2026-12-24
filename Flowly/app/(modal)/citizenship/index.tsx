import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Animated as RNAnimated,
  Keyboard,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  MAX_CITIZENSHIPS_LENGTH,
  filterCitizenships,
  formatCitizenshipsCodes,
  isoCodeToFlagEmoji,
  parseCitizenshipsString,
  type CitizenshipOption,
} from '@/data/citizenships';
import { usePickerSessionStore } from '@/features/pickers/pickerSessionStore';
import { APP_FONT_FAMILY, useModalPalette, useThemeColors } from '@/shared/theme';
import {
  BottomFeatheredBlur,
  ModalPrimaryButton,
  createModalHeaderButtons,
  useToast,
} from '@/shared/ui';

const NAV_ROW_HEIGHT = 44;
const LIST_TOP_GAP = 10;
const LARGE_TITLE_FADE_START = 12;
const LARGE_TITLE_FADE_END = 48;
const COMPACT_HEADER_START = 24;
const COMPACT_HEADER_END = 60;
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

      <View style={[styles.flagCircle, { backgroundColor: flagBg }]}>
        <Text style={styles.flagEmoji}>{isoCodeToFlagEmoji(item.code)}</Text>
      </View>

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
  const liquidGlassEnabled = useMemo(
    () => Platform.OS === 'ios' && isLiquidGlassAvailable(),
    [],
  );

  const sessionId = typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const resolvedRef = useRef(false);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [selectedCodes, setSelectedCodes] = useState<string[]>(() =>
    parseCitizenshipsString(typeof params.selected === 'string' ? params.selected : null),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const scrollY = useRef(new RNAnimated.Value(0)).current;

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

  const topHeaderOffset = Platform.OS === 'ios' ? 16 : Math.max(insets.top, 8);
  const headerHeight = topHeaderOffset + NAV_ROW_HEIGHT;
  const headerFeatherHeight = headerHeight + 36;
  const bottomBarPaddingBottom = Math.max(insets.bottom + 14, 28);
  const dockClearance = 60 + bottomBarPaddingBottom;
  const bottomBlurHeight = 38 + 12 + 54 + bottomBarPaddingBottom;

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: () => router.back(),
      }),
    [modalPalette.textPrimary, router],
  );

  const largeTitleOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [1, 0],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const largeTitleScale = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [1, 0.94],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const largeTitleTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [0, -6],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const compactHeaderOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [COMPACT_HEADER_START, COMPACT_HEADER_END],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const compactHeaderTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [COMPACT_HEADER_START, COMPACT_HEADER_END],
        outputRange: [-10, 0],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const topBackdropOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );

  const topHeaderBlurTint = modalPalette.isDark ? 'dark' : 'light';
  const topHeaderBlurBands = useMemo(
    () => [
      { key: 'hb1', height: Math.max(0, headerHeight - 24), intensity: 18 },
      { key: 'hb2', height: Math.max(0, headerHeight - 14), intensity: 15 },
      { key: 'hb3', height: Math.max(0, headerHeight - 5), intensity: 12 },
      { key: 'hb4', height: headerHeight + 2, intensity: 9 },
      { key: 'hb5', height: headerHeight + 9, intensity: 6 },
      { key: 'hb6', height: headerHeight + 15, intensity: 4 },
      { key: 'hb7', height: headerHeight + 20, intensity: 2 },
      { key: 'hb8', height: headerHeight + 24, intensity: 1 },
    ],
    [headerHeight],
  );
  const topHeaderVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      modalPalette.isDark
        ? [
            'rgba(28, 28, 30, 0.90)',
            'rgba(28, 28, 30, 0.78)',
            'rgba(28, 28, 30, 0.56)',
            'rgba(28, 28, 30, 0.34)',
            'rgba(28, 28, 30, 0.16)',
            'rgba(28, 28, 30, 0.06)',
            'rgba(28, 28, 30, 0.02)',
            'rgba(28, 28, 30, 0)',
          ]
        : [
            'rgba(247, 247, 247, 0.90)',
            'rgba(247, 247, 247, 0.78)',
            'rgba(247, 247, 247, 0.56)',
            'rgba(247, 247, 247, 0.34)',
            'rgba(247, 247, 247, 0.16)',
            'rgba(247, 247, 247, 0.06)',
            'rgba(247, 247, 247, 0.02)',
            'rgba(247, 247, 247, 0)',
          ],
    [modalPalette.isDark],
  );
  const androidHeaderVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      modalPalette.isDark
        ? [
            'rgba(28, 28, 30, 0.98)',
            'rgba(28, 28, 30, 0.94)',
            'rgba(28, 28, 30, 0.72)',
            'rgba(28, 28, 30, 0.34)',
            'rgba(28, 28, 30, 0.08)',
            'rgba(28, 28, 30, 0)',
          ]
        : [
            'rgba(247, 247, 247, 0.98)',
            'rgba(247, 247, 247, 0.94)',
            'rgba(247, 247, 247, 0.72)',
            'rgba(247, 247, 247, 0.34)',
            'rgba(247, 247, 247, 0.08)',
            'rgba(247, 247, 247, 0)',
          ],
    [modalPalette.isDark],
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

  const searchInputRow = useMemo(
    () => (
      <View style={styles.searchInnerRow}>
        <Ionicons name="search" size={18} color={modalPalette.textSecondary} />
        <TextInput
          ref={searchInputRef}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Поиск"
          placeholderTextColor={modalPalette.textSecondary}
          keyboardAppearance={colors.isDark ? 'dark' : 'light'}
          selectionColor={modalPalette.textPrimary}
          returnKeyType="search"
          autoCorrect={false}
          style={[
            styles.searchInput,
            { color: modalPalette.textPrimary },
            searchQuery.length > 0 && styles.searchInputFilled,
          ]}
        />
        {searchQuery.length > 0 ? (
          <TouchableOpacity
            onPress={() => setSearchQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Очистить поиск"
          >
            <Ionicons
              name="close-circle"
              size={18}
              color={modalPalette.textSecondary}
            />
          </TouchableOpacity>
        ) : null}
      </View>
    ),
    [colors.isDark, modalPalette.textPrimary, modalPalette.textSecondary, searchQuery],
  );

  const listHeader = useMemo(
    () => (
      <View style={styles.listHeader}>
        <RNAnimated.View
          style={[
            styles.largeTitleWrap,
            {
              opacity: largeTitleOpacity,
              transform: [
                { translateY: largeTitleTranslateY },
                { scale: largeTitleScale },
              ],
            },
          ]}
        >
          <Text style={[styles.largeTitle, { color: modalPalette.textPrimary }]}>
            {SCREEN_TITLE}
          </Text>
        </RNAnimated.View>

        <Text style={[styles.subtitle, { color: modalPalette.textSecondary }]}>
          Укажите все имеющиеся у вас гражданства. Эта информация необходима для соблюдения требований местного законодательства.
        </Text>

        <Pressable
          onPress={() => searchInputRef.current?.focus()}
          style={styles.searchPillOuter}
          accessibilityRole="search"
        >
          {liquidGlassEnabled ? (
            <GlassView
              key={colors.isDark ? 'citizenship-search-glass-dark' : 'citizenship-search-glass-light'}
              glassEffectStyle="regular"
              colorScheme={colors.isDark ? 'dark' : 'light'}
              tintColor={
                colors.isDark
                  ? 'rgba(58, 58, 62, 0.72)'
                  : 'rgba(255, 255, 255, 0.65)'
              }
              isInteractive
              style={styles.searchGlassPill}
            >
              {searchInputRow}
            </GlassView>
          ) : (
            <View
              style={[
                styles.searchPill,
                {
                  backgroundColor: modalPalette.isDark
                    ? modalPalette.blockElevated
                    : modalPalette.block,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              {searchInputRow}
            </View>
          )}
        </Pressable>
      </View>
    ),
    [
      colors.cardBorder,
      colors.isDark,
      largeTitleOpacity,
      largeTitleScale,
      largeTitleTranslateY,
      liquidGlassEnabled,
      modalPalette.block,
      modalPalette.blockElevated,
      modalPalette.isDark,
      modalPalette.textPrimary,
      modalPalette.textSecondary,
      searchInputRow,
    ],
  );

  const listEmpty = useMemo(
    () => (
      <View style={styles.emptyWrap}>
        <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
          Ничего не найдено
        </Text>
      </View>
    ),
    [modalPalette.textSecondary],
  );

  const ctaLabel =
    selectedCodes.length > 1 ? `Готово (${selectedCodes.length})` : 'Готово';

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: '',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          ...headerButtons,
        }}
      />

      <RNAnimated.FlatList
        data={filteredCountries}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        extraData={selectedSet}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        indicatorStyle={modalPalette.isDark ? 'white' : 'black'}
        scrollIndicatorInsets={{ top: headerHeight, bottom: dockClearance }}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={9}
        scrollEventThrottle={16}
        onScroll={RNAnimated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
        contentContainerStyle={{
          paddingTop: headerHeight + LIST_TOP_GAP,
          paddingBottom: dockClearance + 24,
        }}
      />

      {/* Progressive frosted top header backdrop */}
      <RNAnimated.View
        pointerEvents="none"
        style={[
          styles.topHeaderOverlay,
          {
            height: headerFeatherHeight,
            opacity: topBackdropOpacity,
          },
        ]}
      >
        {Platform.OS === 'ios' ? (
          <>
            {topHeaderBlurBands.map(band => (
              <BlurView
                key={band.key}
                intensity={band.intensity}
                tint={topHeaderBlurTint}
                pointerEvents="none"
                style={[styles.topHeaderBlurFill, { height: band.height }]}
              />
            ))}
            <LinearGradient
              pointerEvents="none"
              colors={topHeaderVeilColors}
              locations={[0, 0.32, 0.50, 0.64, 0.76, 0.86, 0.94, 1]}
              style={[styles.topHeaderBlurFill, { height: headerFeatherHeight }]}
            />
          </>
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={androidHeaderVeilColors}
            locations={[0, 0.45, 0.66, 0.80, 0.91, 1]}
            style={[styles.topHeaderBlurFill, { height: headerFeatherHeight }]}
          />
        )}
      </RNAnimated.View>

      {/* Compact centered header title revealed on scroll */}
      <RNAnimated.View
        pointerEvents="none"
        style={[
          styles.compactHeaderOverlay,
          {
            paddingTop: topHeaderOffset,
            height: headerHeight,
            opacity: compactHeaderOpacity,
            transform: [{ translateY: compactHeaderTranslateY }],
          },
        ]}
      >
        <Text
          style={[styles.compactTitle, { color: modalPalette.textPrimary }]}
          numberOfLines={1}
        >
          {SCREEN_TITLE}
        </Text>
      </RNAnimated.View>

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
        <BottomFeatheredBlur height={bottomBlurHeight} />
        <ModalPrimaryButton
          label={ctaLabel}
          onPress={handleApply}
          accessibilityLabel="Сохранить выбранные гражданства"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listHeader: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  largeTitleWrap: {
    transformOrigin: 'left center',
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: 0.37,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.24,
    marginTop: 6,
    marginBottom: 14,
  },
  searchPillOuter: {
    width: '100%',
    height: 44,
  },
  searchGlassPill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  searchPill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  searchInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxHeight: '100%',
    overflow: 'hidden',
  },
  searchInput: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    paddingVertical: 0,
    marginTop: Platform.OS === 'ios' ? -1 : 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  searchInputFilled: {
    letterSpacing: -0.31,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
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
  flagCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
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
  emptyWrap: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
  },
  topHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topHeaderBlurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compactHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 11,
    paddingHorizontal: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.43,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
});

