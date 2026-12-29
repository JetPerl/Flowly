import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Reanimated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BlurView } from 'expo-blur';
import { useStableSafeAreaInsets } from '@/shared/hooks/useStableSafeAreaInsets';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { SearchEmptyStateCard } from '@/shared/ui';
import type { AccountResponse } from '@/types/account';
import type { HistoryItem } from '@/utils/operationHelpers';
import CategoryIcon from '../../../components/CategoryIcon';
import { OperationRow } from '../../../components/operations';
import {
  filterMainSearchResults,
  getAccountTypeLabel,
} from '../domain/mainSearchHelpers';

const SECTION_PREVIEW_LIMIT = 3;
const SECTION_EXPANDED_LIMIT = 10;
const EMPTY_SEARCH_RESULTS = {
  hasQuery: false,
  accounts: [] as AccountResponse[],
  operations: [] as HistoryItem[],
  totalAccounts: 0,
  totalOperations: 0,
};
const EXPAND_DURATION_MS = 300;
const COLLAPSE_DURATION_MS = 240;
const EXPAND_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const COLLAPSE_EASING = Easing.out(Easing.cubic);

type CollapsibleExtraRowsProps = {
  expanded: boolean;
  resetKey: string;
  children: React.ReactNode;
};

const CollapsibleExtraRows: React.FC<CollapsibleExtraRowsProps> = ({
  expanded,
  resetKey,
  children,
}) => {
  const measuredHeight = useSharedValue(0);
  const expandProgress = useSharedValue(expanded ? 1 : 0);
  const prevResetKeyRef = useRef(resetKey);

  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      expandProgress.value = expanded ? 1 : 0;
      return;
    }

    expandProgress.value = withTiming(expanded ? 1 : 0, {
      duration: expanded ? EXPAND_DURATION_MS : COLLAPSE_DURATION_MS,
      easing: expanded ? EXPAND_EASING : COLLAPSE_EASING,
    });
  }, [expandProgress, expanded, resetKey]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight > 0 && Math.abs(measuredHeight.value - nextHeight) > 0.5) {
        measuredHeight.value = nextHeight;
      }
    },
    [measuredHeight],
  );

  const clipAnimatedStyle = useAnimatedStyle(() => ({
    height: measuredHeight.value * expandProgress.value,
  }));

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      expandProgress.value,
      [0, 0.25, 1],
      [0, 0.4, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          expandProgress.value,
          [0, 1],
          [-6, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  return (
    <Reanimated.View
      pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'yes' : 'no-hide-descendants'}
      style={[styles.collapsibleClip, clipAnimatedStyle]}
    >
      <Reanimated.View
        onLayout={handleLayout}
        style={[styles.collapsibleInner, contentAnimatedStyle]}
      >
        {children}
      </Reanimated.View>
    </Reanimated.View>
  );
};

type MainSearchOverlayProps = {
  visible: boolean;
  topOffset: number;
  query: string;
  accounts: readonly AccountResponse[];
  operations: readonly HistoryItem[];
  accountsById: Record<number, AccountResponse>;
  formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
  onSelectAccount: (account: AccountResponse) => void;
  onSelectOperation: (item: HistoryItem) => void;
  onOpenAllOperations: () => void;
  onClose: () => void;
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

export const MainSearchOverlay: React.FC<MainSearchOverlayProps> = React.memo(({
  visible,
  topOffset,
  query,
  accounts,
  operations,
  accountsById,
  formatCurrency,
  onSelectAccount,
  onSelectOperation,
  onOpenAllOperations,
  onClose,
}) => {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useStableSafeAreaInsets();
  const [rendered, setRendered] = useState(visible);
  const [extrasReady, setExtrasReady] = useState(visible);
  const [accountsExpanded, setAccountsExpanded] = useState(false);
  const [operationsExpanded, setOperationsExpanded] = useState(false);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);
  const progress = useSharedValue(visible ? 1 : 0);
  const frozenQueryRef = useRef(query);

  if (visible && !rendered) {
    setRendered(true);
  }
  const shouldRender = rendered || visible;

  if (visible) {
    frozenQueryRef.current = query;
  }
  const effectiveQuery = visible ? query : frozenQueryRef.current;
  const deferredQuery = useDeferredValue(effectiveQuery);

  useEffect(() => {
    if (!visible && !rendered) {
      setAccountsExpanded(false);
      setOperationsExpanded(false);
      setExtrasReady(false);
    }
  }, [rendered, visible]);

  useEffect(() => {
    setAccountsExpanded(false);
    setOperationsExpanded(false);
  }, [query]);

  useEffect(() => {
    if (visible) {
      progress.value = withTiming(
        1,
        {
          duration: 240,
          easing: Easing.out(Easing.cubic),
        },
        finished => {
          if (finished) {
            scheduleOnRN(setExtrasReady, true);
          }
        },
      );
      return;
    }

    progress.value = withTiming(
      0,
      {
        duration: 200,
        easing: Easing.inOut(Easing.cubic),
      },
      finished => {
        if (finished) {
          scheduleOnRN(setRendered, false);
        }
      },
    );
  }, [progress, visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  useEffect(() => {
    if (Platform.OS === 'ios' || !visible) {
      setAndroidKeyboardHeight(0);
      return;
    }
    const showSub = Keyboard.addListener('keyboardDidShow', event => {
      setAndroidKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setAndroidKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
      setAndroidKeyboardHeight(0);
    };
  }, [visible]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.25, 1], [0, 0.4, 1]),
    transform: [{ translateY: interpolate(progress.value, [0, 1], [14, 0]) }],
  }));

  const results = useMemo(() => {
    if (!shouldRender) {
      return EMPTY_SEARCH_RESULTS;
    }
    return filterMainSearchResults({
      query: deferredQuery,
      accounts,
      operations,
      maxAccounts: SECTION_EXPANDED_LIMIT,
      maxOperations: SECTION_EXPANDED_LIMIT,
    });
  }, [accounts, deferredQuery, operations, shouldRender]);

  const previewAccounts = results.accounts.slice(0, SECTION_PREVIEW_LIMIT);
  const extraAccounts = results.accounts.slice(SECTION_PREVIEW_LIMIT);
  const canExpandAccounts = extraAccounts.length > 0;

  const previewOperations = results.operations.slice(0, SECTION_PREVIEW_LIMIT);
  const extraOperations = results.operations.slice(SECTION_PREVIEW_LIMIT);
  const canExpandOperations = extraOperations.length > 0;

  const renderAccountRow = (account: AccountResponse) => {
    const rawColor =
      typeof account.color === 'string' && account.color.trim().length > 0
        ? account.color.trim()
        : null;
    const iconColor = rawColor || colors.iconPrimary;
    const circleBg = getTintedCircleBg(
      rawColor,
      colors.isDark,
      colors.iconSurface,
    );

    return (
      <TouchableOpacity
        key={account.id}
        style={styles.accountRow}
        activeOpacity={0.7}
        onPress={() => onSelectAccount(account)}
      >
        <View style={[styles.accountIconCircle, { backgroundColor: circleBg }]}>
          <CategoryIcon
            name={account.icon || 'wallet'}
            color={iconColor}
            backgroundColor="transparent"
            fallbackColor="transparent"
            size={34}
          />
        </View>
        <View style={styles.accountInfo}>
          <Text
            style={[styles.accountName, { color: pagePalette.textPrimary }]}
            numberOfLines={1}
          >
            {account.name}
          </Text>
          <Text
            style={[styles.accountMeta, { color: accountMetaColor }]}
            numberOfLines={1}
          >
            {account.currency} · {getAccountTypeLabel(account.type)}
          </Text>
        </View>
        <Text
          style={[styles.accountBalance, { color: pagePalette.textPrimary }]}
          numberOfLines={1}
        >
          {formatCurrency(account.balance, true, account.currency)}
        </Text>
      </TouchableOpacity>
    );
  };

  const expandLinkColor = colors.isDark ? '#5B9BFF' : '#0075EB';
  const sectionTitleColor = colors.isDark ? pagePalette.textPrimary : '#0F172A';
  const accountMetaColor = colors.isDark
    ? pagePalette.textSecondary
    : colors.textSecondary;
  const cardSurfaceStyle = {
    backgroundColor: colors.isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(255, 255, 255, 0.78)',
    borderColor: colors.isDark
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(255, 255, 255, 0.65)',
  };

  if (!shouldRender) {
    return null;
  }

  const isEmptyNoQuery =
    !results.hasQuery &&
    results.accounts.length === 0 &&
    results.operations.length === 0;
  const isEmptyWithQuery =
    results.hasQuery &&
    results.accounts.length === 0 &&
    results.operations.length === 0;

  return (
    <Reanimated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, overlayAnimatedStyle]}
    >
      {Platform.OS === 'ios' ? (
        <>
          <BlurView
            intensity={50}
            tint={colors.isDark ? 'dark' : 'extraLight'}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colors.isDark
                  ? 'rgba(11, 14, 22, 0.40)'
                  : 'rgba(245, 247, 252, 0.68)',
              },
            ]}
          />
        </>
      ) : (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: colors.isDark
                ? 'rgba(11, 14, 22, 0.90)'
                : 'rgba(242, 244, 248, 0.92)',
            },
          ]}
        />
      )}

      <Reanimated.View style={[styles.contentWrap, contentAnimatedStyle]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'none' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: topOffset + 16,
            paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
            paddingBottom: Math.max(insets.bottom, 24) + 20 + androidKeyboardHeight,
          }}
        >
          {isEmptyWithQuery ? (
            <SearchEmptyStateCard query={effectiveQuery} variant="page" />
          ) : null}

        {isEmptyNoQuery ? (
          <View style={styles.hintWrap}>
            <Text style={[styles.hintText, { color: pagePalette.textSecondary }]}>
              Введите название счёта, категорию или сумму
            </Text>
          </View>
        ) : null}

        {previewAccounts.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: sectionTitleColor }]}
              >
                Счета
              </Text>
              {canExpandAccounts ? (
                <TouchableOpacity
                  activeOpacity={0.7}
                  hitSlop={8}
                  onPress={() => setAccountsExpanded(prev => !prev)}
                >
                  <Text style={[styles.expandLink, { color: expandLinkColor }]}>
                    {accountsExpanded ? 'Свернуть' : 'Развернуть'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={[styles.searchCard, cardSurfaceStyle]}>
              {previewAccounts.map(renderAccountRow)}
              {canExpandAccounts && (extrasReady || accountsExpanded) ? (
                <CollapsibleExtraRows
                  expanded={accountsExpanded}
                  resetKey={effectiveQuery}
                >
                  {extraAccounts.map(renderAccountRow)}
                </CollapsibleExtraRows>
              ) : null}
            </View>
          </View>
        ) : null}

        {previewOperations.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: sectionTitleColor }]}
              >
                {results.hasQuery ? 'Операции' : 'Недавние операции'}
              </Text>
              {canExpandOperations ? (
                <TouchableOpacity
                  activeOpacity={0.7}
                  hitSlop={8}
                  onPress={() => setOperationsExpanded(prev => !prev)}
                >
                  <Text style={[styles.expandLink, { color: expandLinkColor }]}>
                    {operationsExpanded ? 'Свернуть' : 'Развернуть'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={[styles.searchCard, cardSurfaceStyle]}>
              {previewOperations.map(item => (
                <OperationRow
                  key={item.id}
                  item={item}
                  accountsById={accountsById}
                  onPress={onSelectOperation}
                  showDivider={false}
                  dateDisplay="full"
                />
              ))}
              {canExpandOperations && (extrasReady || operationsExpanded) ? (
                <CollapsibleExtraRows
                  expanded={operationsExpanded}
                  resetKey={effectiveQuery}
                >
                  {extraOperations.map(item => (
                    <OperationRow
                      key={item.id}
                      item={item}
                      accountsById={accountsById}
                      onPress={onSelectOperation}
                      showDivider={false}
                      dateDisplay="full"
                    />
                  ))}
                  {results.totalOperations > results.operations.length ? (
                    <TouchableOpacity
                      activeOpacity={0.7}
                      style={styles.viewAllButton}
                      onPress={onOpenAllOperations}
                    >
                      <Text
                        style={[
                          styles.viewAllText,
                          { color: colors.actionLink },
                        ]}
                      >
                        Показать все операции
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </CollapsibleExtraRows>
              ) : null}
            </View>
          </View>
        ) : null}
        </ScrollView>
      </Reanimated.View>
    </Reanimated.View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
  },
  contentWrap: {
    flex: 1,
  },
  hintWrap: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  hintText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  section: {
    marginBottom: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '600',
    letterSpacing: -0.35,
  },
  expandLink: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  searchCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 6,
  },
  collapsibleClip: {
    overflow: 'hidden',
  },
  collapsibleInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  accountIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
    marginRight: 12,
  },
  accountName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  accountMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.15,
  },
  accountBalance: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.31,
    flexShrink: 0,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  viewAllButton: {
    marginHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    alignItems: 'center',
  },
  viewAllText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.23,
  },
});

export default MainSearchOverlay;

