import React, {
    forwardRef,
    memo,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Dimensions,
    FlatList,
    LayoutChangeEvent,
    NativeScrollEvent,
    NativeSyntheticEvent,
    Pressable,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import Reanimated, {
    Easing,
    Extrapolation,
    interpolate,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { APP_FONT_FAMILY, HERO_CONTROL_SURFACE } from '@/shared/theme';
import type { FlowlyThemePalette } from '../../../theme/backdropPalette';
import {
    ANIMATED_NUMBER_DURATION_MS,
    buildSlideAnimationResetKey,
    hasFractionalCents,
} from '../domain/animatedNumberMath';
import type { SliderStatsPeriod } from '@/features/dashboard/domain/mainScreenSettings';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';

export type BalanceSlide = {
    key: string;
    title: string;
    currency: string;
    balance: number | null;
    accountId: number | null;
    color?: string | null;
};

type Totals = {
    income: number;
    expense: number;
    currency: string;
};

type BalanceSliderProps = {
    slides: BalanceSlide[];
    activeIndex: number;
    slideProgress: SharedValue<number>;
    onSelectSlide: (index: number, accountId: number | null) => void;
    historyTotals: {
        all: Totals;
        perAccount: Record<number, Totals>;
    };
    showStats?: boolean;
    statsPeriod?: SliderStatsPeriod;
    isTotalsLoading?: boolean;
    hasRatesLoaded?: boolean;
    isFocused?: boolean;
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
    getCurrencySymbol: (code?: string | null) => string;
    palette: FlowlyThemePalette;
    onOpenAccounts?: () => void;
    onPressStat?: (metric: 'income' | 'expense', accountId: number | null) => void;
};

const SLIDER_TEXT_COLOR = HERO_CONTROL_SURFACE.foreground;
const IOS_PILL_HEIGHT = 36;
const MAX_VISIBLE_DOTS = 5;

export function computeBalanceSliderHeight(windowHeight: number): number {
    return Math.round(Math.min(340, Math.max(250, windowHeight * 0.36)));
}
const MAX_SIDE_DOTS = 2;
const FALLBACK_DOT_SIZE = 6;
const FALLBACK_DOT_GAP = 6;
const FALLBACK_DOT_STEP = FALLBACK_DOT_SIZE + FALLBACK_DOT_GAP;
const PILL_PRESS_IN_SPRING = { damping: 15, stiffness: 340, mass: 0.52 };
const PILL_PRESS_OUT_SPRING = { damping: 16, stiffness: 260, mass: 0.58 };
const SLIDER_IDLE_DELAY_MS = 2000;
const PILL_MORPH_DURATION_MS = 260;
const PILL_MORPH_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const ACCOUNTS_PILL_WIDTH = 84;

type SplitBalance = {
    whole: string;
    fraction: string;
};

function splitFormattedBalance(value: number): SplitBalance {
    const isNegative = value < 0;
    const absVal = Math.abs(value);
    const formatted = absVal.toLocaleString('ru-RU', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    const sepIdx = Math.max(formatted.lastIndexOf(','), formatted.lastIndexOf('.'));
    const prefix = isNegative ? '−' : '';
    if (sepIdx === -1) {
        return { whole: `${prefix}${formatted}`, fraction: '' };
    }
    return {
        whole: `${prefix}${formatted.slice(0, sepIdx)}`,
        fraction: formatted.slice(sepIdx),
    };
}

function formatCompactTotal(
    value: number,
    currency: string,
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string,
    getCurrencySymbol: (code?: string | null) => string,
    preserveDecimals?: boolean,
): string {
    const absVal = Math.abs(value);
    const shouldShowWhole =
        preserveDecimals === undefined
            ? Math.abs(absVal - Math.round(absVal)) < 0.005
            : !preserveDecimals;
    if (shouldShowWhole) {
        const wholeStr = Math.round(absVal).toLocaleString('ru-RU');
        return `${wholeStr} ${getCurrencySymbol(currency)}`;
    }
    return formatCurrency(absVal, true, currency);
}

const SliderStatButton = memo(function SliderStatButtonInner({
    name,
    text,
    backgroundColor,
    accessibilityLabel,
    onPress,
}: {
    name: 'trending-up' | 'trending-down';
    text: string;
    backgroundColor: string;
    accessibilityLabel: string;
    onPress?: () => void;
}) {
    const press = useSharedValue(0);

    const handlePressIn = useCallback(() => {
        press.value = withSpring(1, PILL_PRESS_IN_SPRING);
    }, [press]);

    const handlePressOut = useCallback(() => {
        press.value = withSpring(0, PILL_PRESS_OUT_SPRING);
    }, [press]);

    const circleAnimatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.1]) }],
        opacity: interpolate(press.value, [0, 1], [1, 0.72]),
    }));

    const iconAnimatedStyle = useAnimatedStyle(() => ({
        opacity: interpolate(press.value, [0, 1], [1, 0.42]),
    }));

    const labelAnimatedStyle = useAnimatedStyle(() => ({
        opacity: interpolate(press.value, [0, 1], [1, 0.72]),
    }));

    return (
        <Pressable
            onPress={onPress}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            disabled={!onPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            style={styles.statItem}
        >
            <Reanimated.View
                style={[
                    styles.statIconButton,
                    { backgroundColor },
                    circleAnimatedStyle,
                ]}
            >
                <Reanimated.View style={iconAnimatedStyle}>
                    <MaterialIcons name={name} size={14} color={SLIDER_TEXT_COLOR} />
                </Reanimated.View>
            </Reanimated.View>
            <Reanimated.Text
                style={[styles.statText, { color: SLIDER_TEXT_COLOR }, labelAnimatedStyle]}
                numberOfLines={1}
            >
                {text}
            </Reanimated.Text>
        </Pressable>
    );
});

const AnimatedHeroBalance = memo(function AnimatedHeroBalanceInner({
    rawBalance,
    balanceResetKey,
    symbol,
    isFocused,
    isSlideActive,
}: {
    rawBalance: number | null;
    balanceResetKey: string;
    symbol: string;
    isFocused: boolean;
    isSlideActive: boolean;
}) {
    const animatedBalance = useAnimatedNumber(
        rawBalance,
        balanceResetKey,
        ANIMATED_NUMBER_DURATION_MS,
        isFocused,
        0.01,
        isSlideActive,
    );
    const split =
        animatedBalance !== null ? splitFormattedBalance(animatedBalance) : null;

    if (!split) {
        return (
            <Text
                style={[styles.balanceHero, styles.balanceWhole, { color: SLIDER_TEXT_COLOR }]}
                numberOfLines={1}
            >
                — {symbol}
            </Text>
        );
    }

    return (
        <Text
            style={[styles.balanceHero, { color: SLIDER_TEXT_COLOR }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
        >
            <Text style={styles.balanceWhole}>{split.whole}</Text>
            <Text style={styles.balanceFraction}>
                {split.fraction} {symbol}
            </Text>
        </Text>
    );
});

const AnimatedStatAmount = memo(function AnimatedStatAmountInner({
    name,
    prefix,
    rawValue,
    totalsCurrency,
    totalsResetKey,
    backgroundColor,
    accessibilityLabel,
    isFocused,
    isSlideActive,
    formatCurrency,
    getCurrencySymbol,
    onPress,
}: {
    name: 'trending-up' | 'trending-down';
    prefix: '+' | '−';
    rawValue: number | null;
    totalsCurrency: string | null;
    totalsResetKey: string;
    backgroundColor: string;
    accessibilityLabel: string;
    isFocused: boolean;
    isSlideActive: boolean;
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
    getCurrencySymbol: (code?: string | null) => string;
    onPress?: () => void;
}) {
    const preserveDecimals = rawValue !== null ? hasFractionalCents(rawValue) : false;
    const animatedValue = useAnimatedNumber(
        rawValue,
        totalsResetKey,
        ANIMATED_NUMBER_DURATION_MS,
        isFocused,
        preserveDecimals ? 0.01 : 1,
        isSlideActive,
    );

    const text =
        totalsCurrency && animatedValue !== null
            ? `${prefix}${formatCompactTotal(
                  animatedValue,
                  totalsCurrency,
                  formatCurrency,
                  getCurrencySymbol,
                  preserveDecimals,
              )}`
            : '—';

    return (
        <SliderStatButton
            name={name}
            text={text}
            backgroundColor={backgroundColor}
            accessibilityLabel={accessibilityLabel}
            onPress={onPress}
        />
    );
});

const SlideContent: React.FC<{
    item: BalanceSlide;
    totals: Totals | null;
    showStats: boolean;
    isDark: boolean;
    hasRatesLoaded: boolean;
    isFocused: boolean;
    isSlideActive: boolean;
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
    getCurrencySymbol: (code?: string | null) => string;
    onPressStat?: (metric: 'income' | 'expense', accountId: number | null) => void;
}> = memo(function SlideContentInner({
    item,
    totals,
    showStats,
    isDark,
    hasRatesLoaded,
    isFocused,
    isSlideActive,
    formatCurrency,
    getCurrencySymbol,
    onPressStat,
}) {
        const symbol = getCurrencySymbol(item.currency);
        const buttonBg = isDark
            ? HERO_CONTROL_SURFACE.backgroundDark
            : HERO_CONTROL_SURFACE.backgroundLight;
        const rawBalance =
            item.balance !== null && item.balance !== undefined && Number.isFinite(item.balance)
                ? item.balance
                : null;
        const rawIncome = totals && Number.isFinite(totals.income) ? totals.income : null;
        const rawExpense = totals && Number.isFinite(totals.expense) ? totals.expense : null;

        const balanceResetKey = buildSlideAnimationResetKey(
            item.key,
            item.currency,
            hasRatesLoaded,
        );
        const totalsResetKey = buildSlideAnimationResetKey(
            item.key,
            totals?.currency ?? '',
            hasRatesLoaded,
        );

        const handlePressIncome = useCallback(() => {
            onPressStat?.('income', item.accountId);
        }, [item.accountId, onPressStat]);

        const handlePressExpense = useCallback(() => {
            onPressStat?.('expense', item.accountId);
        }, [item.accountId, onPressStat]);

        return (
            <View style={styles.slideContainer}>
                <Text
                    style={[styles.slideSubtitle, { color: SLIDER_TEXT_COLOR }]}
                    numberOfLines={1}
                >
                    {item.title} · {item.currency}
                </Text>

                <AnimatedHeroBalance
                    rawBalance={rawBalance}
                    balanceResetKey={balanceResetKey}
                    symbol={symbol}
                    isFocused={isFocused}
                    isSlideActive={isSlideActive}
                />

                {showStats ? (
                    <View style={styles.statsRow}>
                        <AnimatedStatAmount
                            name="trending-up"
                            prefix="+"
                            rawValue={rawIncome}
                            totalsCurrency={totals?.currency ?? null}
                            totalsResetKey={totalsResetKey}
                            backgroundColor={buttonBg}
                            accessibilityLabel="Открыть график доходов"
                            isFocused={isFocused}
                            isSlideActive={isSlideActive}
                            formatCurrency={formatCurrency}
                            getCurrencySymbol={getCurrencySymbol}
                            onPress={onPressStat ? handlePressIncome : undefined}
                        />

                        <Text style={[styles.statDot, { color: SLIDER_TEXT_COLOR }]}>·</Text>

                        <AnimatedStatAmount
                            name="trending-down"
                            prefix="−"
                            rawValue={rawExpense}
                            totalsCurrency={totals?.currency ?? null}
                            totalsResetKey={totalsResetKey}
                            backgroundColor={buttonBg}
                            accessibilityLabel="Открыть график расходов"
                            isFocused={isFocused}
                            isSlideActive={isSlideActive}
                            formatCurrency={formatCurrency}
                            getCurrencySymbol={getCurrencySymbol}
                            onPress={onPressStat ? handlePressExpense : undefined}
                        />
                    </View>
                ) : null}
            </View>
        );
    });

const FallbackIndicatorDot: React.FC<{
    index: number;
    total: number;
    slideProgress: SharedValue<number>;
    color: string;
    onPress: () => void;
}> = ({ index, total, slideProgress, color, onPress }) => {
    const animatedStyle = useAnimatedStyle(() => {
        const maxWindowStart = Math.max(total - MAX_VISIBLE_DOTS, 0);
        const windowStart = Math.max(
            0,
            Math.min(slideProgress.value - MAX_SIDE_DOTS, maxWindowStart),
        );
        const posInWindow = index - windowStart;
        const edgeVisibility =
            total <= MAX_VISIBLE_DOTS
                ? 1
                : interpolate(
                    posInWindow,
                    [-0.85, 0, MAX_VISIBLE_DOTS - 1, MAX_VISIBLE_DOTS - 0.15],
                    [0, 1, 1, 0],
                    Extrapolation.CLAMP,
                );

        const distance = Math.abs(slideProgress.value - index);
        const baseOpacity = interpolate(
            distance,
            [0, 1, 2, 3, 4],
            [1, 0.48, 0.34, 0.28, 0.22],
            Extrapolation.CLAMP,
        );
        const baseScale = interpolate(
            distance,
            [0, 1, 2, 3, 4],
            [1, 0.78, 0.56, 0.46, 0.38],
            Extrapolation.CLAMP,
        );

        return {
            opacity: baseOpacity * edgeVisibility,
            transform: [{ scale: baseScale * edgeVisibility }],
        };
    });

    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.7}
            style={styles.fallbackDotSlot}
            hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
        >
            <Reanimated.View
                style={[styles.fallbackDot, { backgroundColor: color }, animatedStyle]}
            />
        </TouchableOpacity>
    );
};

const MorphingPageControlPill: React.FC<{
    slides: BalanceSlide[];
    slideProgress: SharedValue<number>;
    isDark: boolean;
    showDots: boolean;
    onSelectIndex: (index: number) => void;
    onOpenAccounts?: () => void;
}> = memo(function MorphingPageControlPillInner({
    slides,
    slideProgress,
    isDark,
    showDots,
    onSelectIndex,
    onOpenAccounts,
}) {
    const total = slides.length;
    const hasMultipleSlides = total > 1;
    const visibleCount = Math.min(total, MAX_VISIBLE_DOTS);
    const viewportWidth =
        visibleCount * FALLBACK_DOT_SIZE + Math.max(visibleCount - 1, 0) * FALLBACK_DOT_GAP;
    const dotsPillWidth = viewportWidth + 22;
    const pillWidth = Math.max(ACCOUNTS_PILL_WIDTH, dotsPillWidth);
    const trackWidth =
        total * FALLBACK_DOT_SIZE + Math.max(total - 1, 0) * FALLBACK_DOT_GAP;

    const effectiveShowDots = hasMultipleSlides && showDots;
    const morphProgress = useSharedValue(effectiveShowDots ? 1 : 0);

    useEffect(() => {
        morphProgress.value = withTiming(effectiveShowDots ? 1 : 0, {
            duration: PILL_MORPH_DURATION_MS,
            easing: PILL_MORPH_EASING,
        });
    }, [effectiveShowDots, morphProgress]);

    // Continuously translate the full dot track on the UI thread so middle-page
    // transitions glide smoothly without mounting/unmounting dots.
    const trackAnimatedStyle = useAnimatedStyle(() => {
        const maxWindowStart = Math.max(total - MAX_VISIBLE_DOTS, 0);
        const windowStart = Math.max(
            0,
            Math.min(slideProgress.value - MAX_SIDE_DOTS, maxWindowStart),
        );
        return {
            transform: [{ translateX: -windowStart * FALLBACK_DOT_STEP }],
        };
    }, [total]);

    const press = useSharedValue(0);

    const handlePressIn = useCallback(() => {
        press.value = withSpring(1, PILL_PRESS_IN_SPRING);
    }, [press]);

    const handlePressOut = useCallback(() => {
        press.value = withSpring(0, PILL_PRESS_OUT_SPRING);
    }, [press]);

    const handleAccountsPress = useCallback(() => {
        if (!onOpenAccounts) return;
        onOpenAccounts();
    }, [onOpenAccounts]);

    const pillAnimatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.08]) }],
        opacity: interpolate(press.value, [0, 1], [1, 0.72]),
    }));

    const accountsLayerStyle = useAnimatedStyle(() => ({
        opacity: interpolate(
            morphProgress.value,
            [0, 0.55],
            [1, 0],
            Extrapolation.CLAMP,
        ),
        transform: [
            {
                scale: interpolate(
                    morphProgress.value,
                    [0, 0.6],
                    [1, 0.88],
                    Extrapolation.CLAMP,
                ),
            },
        ],
    }));

    const dotsLayerStyle = useAnimatedStyle(() => ({
        opacity: interpolate(
            morphProgress.value,
            [0.45, 1],
            [0, 1],
            Extrapolation.CLAMP,
        ),
        transform: [
            {
                scale: interpolate(
                    morphProgress.value,
                    [0.4, 1],
                    [0.88, 1],
                    Extrapolation.CLAMP,
                ),
            },
        ],
    }));

    return (
        <View style={styles.pillWrapper} pointerEvents="box-none">
            <View collapsable={false}>
                <Reanimated.View
                    onTouchStart={handlePressIn}
                    onTouchEnd={handlePressOut}
                    onTouchCancel={handlePressOut}
                    style={[
                        styles.fallbackPill,
                        { width: pillWidth },
                        isDark ? styles.pillDark : styles.pillLight,
                        pillAnimatedStyle,
                    ]}
                >
                    {onOpenAccounts ? (
                        <Reanimated.View
                            pointerEvents={effectiveShowDots ? 'none' : 'auto'}
                            style={[styles.pillLayer, accountsLayerStyle]}
                        >
                            <Pressable
                                onPress={handleAccountsPress}
                                onPressIn={handlePressIn}
                                onPressOut={handlePressOut}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel="Счета"
                                style={styles.accountsHitArea}
                            >
                                <Text style={styles.accountsPillText}>Счета</Text>
                            </Pressable>
                        </Reanimated.View>
                    ) : null}

                    {hasMultipleSlides ? (
                        <Reanimated.View
                            pointerEvents={effectiveShowDots ? 'auto' : 'none'}
                            style={[styles.pillLayer, dotsLayerStyle]}
                        >
                            <View style={[styles.fallbackDotsViewport, { width: viewportWidth }]}>
                                <Reanimated.View
                                    style={[
                                        styles.fallbackDotsTrack,
                                        { width: trackWidth },
                                        trackAnimatedStyle,
                                    ]}
                                >
                                    {slides.map((slide, idx) => (
                                        <FallbackIndicatorDot
                                            key={slide.key}
                                            index={idx}
                                            total={total}
                                            slideProgress={slideProgress}
                                            color={HERO_CONTROL_SURFACE.foreground}
                                            onPress={() => onSelectIndex(idx)}
                                        />
                                    ))}
                                </Reanimated.View>
                            </View>
                        </Reanimated.View>
                    ) : null}
                </Reanimated.View>
            </View>
        </View>
    );
});

export interface BalanceSliderHandle {
    scrollToIndex: (index: number, animated?: boolean) => void;
}

export const BalanceSlider = forwardRef<BalanceSliderHandle, BalanceSliderProps>(({
    slides,
    activeIndex,
    slideProgress,
    onSelectSlide,
    historyTotals,
    showStats = true,
    statsPeriod = 'all',
    isTotalsLoading = false,
    hasRatesLoaded = true,
    isFocused = true,
    formatCurrency,
    getCurrencySymbol,
    palette,
    onOpenAccounts,
    onPressStat,
}, ref) => {
    const [sliderWidth, setSliderWidth] = useState(Dimensions.get('window').width);
    const [showDots, setShowDots] = useState(slides.length > 1);
    const sliderRef = useRef<FlatList<BalanceSlide>>(null);
    const programmaticTargetRef = useRef<number | null>(null);
    const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearSettleTimer = useCallback(() => {
        if (settleTimerRef.current) {
            clearTimeout(settleTimerRef.current);
            settleTimerRef.current = null;
        }
    }, []);

    useEffect(() => clearSettleTimer, [clearSettleTimer]);

    const clearIdleTimer = useCallback(() => {
        if (idleTimerRef.current) {
            clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
        }
    }, []);

    const scheduleIdleToAccounts = useCallback(() => {
        clearIdleTimer();
        if (!onOpenAccounts) return;
        idleTimerRef.current = setTimeout(() => {
            idleTimerRef.current = null;
            setShowDots(false);
        }, SLIDER_IDLE_DELAY_MS);
    }, [clearIdleTimer, onOpenAccounts]);

    const activateDots = useCallback(() => {
        if (slides.length <= 1) return;
        clearIdleTimer();
        setShowDots(true);
    }, [clearIdleTimer, slides.length]);

    useEffect(() => {
        if (slides.length > 1) {
            setShowDots(true);
            scheduleIdleToAccounts();
        } else {
            clearIdleTimer();
            setShowDots(false);
        }
        return clearIdleTimer;
    }, [clearIdleTimer, scheduleIdleToAccounts, slides.length]);

    const { height: windowHeight } = useWindowDimensions();
    const sliderHeight = computeBalanceSliderHeight(windowHeight);
    const itemWidth = useMemo(() => Math.max(sliderWidth, 1), [sliderWidth]);
    const itemWidthShared = useSharedValue(itemWidth);

    useEffect(() => {
        itemWidthShared.value = itemWidth;
    }, [itemWidth, itemWidthShared]);

    useEffect(() => {
        if (!slides.length) return;
        if (activeIndex > slides.length - 1) {
            programmaticTargetRef.current = null;
            onSelectSlide(0, slides[0]?.accountId ?? null);
            slideProgress.value = 0;
            sliderRef.current?.scrollToOffset({ offset: 0, animated: false });
        }
    }, [activeIndex, onSelectSlide, slideProgress, slides]);

    const maxSliderOffset = useMemo(
        () => Math.max((slides.length - 1) * itemWidth, 0),
        [itemWidth, slides.length],
    );

    const slidesRef = useRef(slides);
    slidesRef.current = slides;
    const activeIndexRef = useRef(activeIndex);
    activeIndexRef.current = activeIndex;
    const onSelectSlideRef = useRef(onSelectSlide);
    onSelectSlideRef.current = onSelectSlide;

    const commitSlideIndex = useCallback((rawIndex: number) => {
        const list = slidesRef.current;
        if (!list.length) return;
        const bounded = Math.max(0, Math.min(rawIndex, list.length - 1));
        if (bounded !== activeIndexRef.current) {
            onSelectSlideRef.current(bounded, list[bounded]?.accountId ?? null);
        }
    }, []);

    const handleLayout = useCallback(
        (e: LayoutChangeEvent) => {
            const layoutWidth = e?.nativeEvent?.layout?.width || 0;
            const screenWidth = Dimensions.get('window').width || 0;
            const width = Math.max(layoutWidth, screenWidth);
            if (width && width !== sliderWidth) {
                setSliderWidth(width);
            }
        },
        [sliderWidth],
    );

    const scrollToSlide = useCallback(
        (index: number, animated: boolean = true) => {
            if (!slides.length) return;
            clearSettleTimer();
            const bounded = Math.max(0, Math.min(index, slides.length - 1));
            const clamped = Math.max(0, Math.min(bounded * itemWidth, maxSliderOffset));
            programmaticTargetRef.current = animated ? bounded : null;
            onSelectSlide(bounded, slides[bounded]?.accountId ?? null);
            sliderRef.current?.scrollToOffset({ offset: clamped, animated });
            if (!animated) {
                slideProgress.value = bounded;
            } else if (slides.length > 1) {
                activateDots();
                scheduleIdleToAccounts();
            }
        },
        [activateDots, clearSettleTimer, itemWidth, maxSliderOffset, onSelectSlide, scheduleIdleToAccounts, slideProgress, slides],
    );

    useImperativeHandle(
        ref,
        () => ({
            scrollToIndex: (index: number, animated: boolean = true) => {
                scrollToSlide(index, animated);
            },
        }),
        [scrollToSlide],
    );

    const scrollHandler = useAnimatedScrollHandler({
        onScroll: (event) => {
            const w = itemWidthShared.value;
            if (w > 0) {
                slideProgress.value = event.contentOffset.x / w;
            }
        },
    });

    const handleScrollBeginDrag = useCallback(() => {
        clearSettleTimer();
        programmaticTargetRef.current = null;
        activateDots();
        const approxIndex = Math.round(slideProgress.value);
        if (approxIndex !== activeIndexRef.current) {
            commitSlideIndex(approxIndex);
        }
    }, [activateDots, clearSettleTimer, commitSlideIndex, slideProgress]);

    const handleMomentumScrollBegin = useCallback(() => {
        clearSettleTimer();
        activateDots();
    }, [activateDots, clearSettleTimer]);

    const handleScrollEndDrag = useCallback(
        (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            scheduleIdleToAccounts();
            const offsetX = e.nativeEvent.contentOffset.x;
            const width = e.nativeEvent.layoutMeasurement?.width || itemWidth;
            clearSettleTimer();
            settleTimerRef.current = setTimeout(() => {
                settleTimerRef.current = null;
                commitSlideIndex(Math.round(offsetX / width));
            }, 80);
        },
        [clearSettleTimer, commitSlideIndex, itemWidth, scheduleIdleToAccounts],
    );

    const handleMomentumScrollEnd = useCallback(
        (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            clearSettleTimer();
            programmaticTargetRef.current = null;
            const { contentOffset, layoutMeasurement } = e.nativeEvent;
            const width = layoutMeasurement?.width || itemWidth;
            const nextIndex = Math.round(contentOffset.x / width);
            const bounded = Math.max(0, Math.min(nextIndex, slides.length - 1));
            commitSlideIndex(bounded);
            scheduleIdleToAccounts();
        },
        [clearSettleTimer, commitSlideIndex, itemWidth, scheduleIdleToAccounts, slides.length],
    );

    const getTotalsForSlide = useCallback(
        (item: BalanceSlide): Totals | null => {
            if (isTotalsLoading) return null;
            return item.accountId === null
                ? historyTotals.all
                : historyTotals.perAccount[item.accountId] || null;
        },
        [historyTotals, isTotalsLoading],
    );

    const flatListExtraData = useMemo(
        () => ({
            activeIndex,
            isDark: palette.isDark,
            historyTotals,
            showStats,
            statsPeriod,
            isTotalsLoading,
            hasRatesLoaded,
            isFocused,
            onPressStat,
        }),
        [
            activeIndex,
            palette.isDark,
            historyTotals,
            showStats,
            statsPeriod,
            isTotalsLoading,
            hasRatesLoaded,
            isFocused,
            onPressStat,
        ],
    );

    const renderSlide = useCallback(
        ({ item, index }: { item: BalanceSlide; index: number }) => (
            <View style={{ width: itemWidth, height: sliderHeight }}>
                <SlideContent
                    item={item}
                    totals={getTotalsForSlide(item)}
                    showStats={showStats}
                    isDark={palette.isDark}
                    hasRatesLoaded={hasRatesLoaded}
                    isFocused={isFocused}
                    isSlideActive={index === activeIndex}
                    formatCurrency={formatCurrency}
                    getCurrencySymbol={getCurrencySymbol}
                    onPressStat={onPressStat}
                />
            </View>
        ),
        [
            activeIndex,
            formatCurrency,
            getCurrencySymbol,
            getTotalsForSlide,
            hasRatesLoaded,
            isFocused,
            itemWidth,
            onPressStat,
            palette.isDark,
            showStats,
            sliderHeight,
        ],
    );

    return (
        <View style={[styles.wrapper, { height: sliderHeight }]} onLayout={handleLayout}>
            <Reanimated.FlatList
                ref={sliderRef}
                style={styles.sliderList}
                data={slides}
                extraData={flatListExtraData}
                horizontal
                scrollsToTop={false}
                scrollEventThrottle={16}
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item) => item.key}
                renderItem={renderSlide}
                snapToInterval={itemWidth}
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum
                initialNumToRender={slides.length}
                maxToRenderPerBatch={slides.length}
                windowSize={Math.max(slides.length * 2, 5)}
                removeClippedSubviews={false}
                onScroll={scrollHandler}
                onScrollBeginDrag={handleScrollBeginDrag}
                onScrollEndDrag={handleScrollEndDrag}
                onMomentumScrollBegin={handleMomentumScrollBegin}
                onMomentumScrollEnd={handleMomentumScrollEnd}
            />

            {slides.length > 1 || onOpenAccounts ? (
                <MorphingPageControlPill
                    slides={slides}
                    slideProgress={slideProgress}
                    isDark={palette.isDark}
                    showDots={showDots}
                    onSelectIndex={scrollToSlide}
                    onOpenAccounts={onOpenAccounts}
                />
            ) : null}
        </View>
    );
});

BalanceSlider.displayName = 'BalanceSlider';

const styles = StyleSheet.create({
    wrapper: {
        width: '100%',
    },
    sliderList: {
        flex: 1,
    },
    slideContainer: {
        flex: 1,
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
        paddingBottom: IOS_PILL_HEIGHT + 12,
    },
    slideSubtitle: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 15,
        lineHeight: 18,
        fontWeight: '500',
        letterSpacing: 0.1,
        textAlign: 'center',
    },
    balanceHero: {
        marginTop: 5,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    balanceWhole: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 38,
        lineHeight: 44,
        fontWeight: '700',
        letterSpacing: -0.9,
        fontVariant: ['tabular-nums'],
    },
    balanceFraction: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 20,
        lineHeight: 26,
        fontWeight: '700',
        letterSpacing: -0.3,
        fontVariant: ['tabular-nums'],
    },
    statsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 8,
        gap: 8,
    },
    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    statIconButton: {
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    statText: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 14,
        lineHeight: 18,
        fontWeight: '500',
        fontVariant: ['tabular-nums'],
    },
    statDot: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 14,
        fontWeight: '600',
    },
    pillWrapper: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
    },
    pillLayer: {
        ...StyleSheet.absoluteFill,
        alignItems: 'center',
        justifyContent: 'center',
    },
    accountsHitArea: {
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },
    accountsPillText: {
        fontFamily: APP_FONT_FAMILY,
        fontSize: 14,
        lineHeight: 18,
        fontWeight: '600',
        letterSpacing: -0.15,
        color: SLIDER_TEXT_COLOR,
    },
    fallbackPill: {
        height: IOS_PILL_HEIGHT,
        borderRadius: IOS_PILL_HEIGHT / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    fallbackDotsViewport: {
        height: IOS_PILL_HEIGHT,
        overflow: 'hidden',
        justifyContent: 'center',
    },
    fallbackDotsTrack: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: FALLBACK_DOT_GAP,
    },
    fallbackDotSlot: {
        width: FALLBACK_DOT_SIZE,
        height: IOS_PILL_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pillDark: {
        backgroundColor: HERO_CONTROL_SURFACE.backgroundDark,
    },
    pillLight: {
        backgroundColor: HERO_CONTROL_SURFACE.backgroundLight,
    },
    fallbackDot: {
        width: FALLBACK_DOT_SIZE,
        height: FALLBACK_DOT_SIZE,
        borderRadius: FALLBACK_DOT_SIZE / 2,
    },
});
