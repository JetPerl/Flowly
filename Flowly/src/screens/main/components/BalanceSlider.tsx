import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Dimensions,
    FlatList,
    LayoutChangeEvent,
    NativeScrollEvent,
    NativeSyntheticEvent,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import Reanimated, {
    Extrapolation,
    interpolate,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    type SharedValue,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
    IosPageControl,
    isIosPageControlAvailable,
} from '../../../../modules/ios-page-control';
import { APP_FONT_FAMILY, HERO_CONTROL_SURFACE } from '@/shared/theme';
import type { FlowlyThemePalette } from '../../../theme/backdropPalette';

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
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
    getCurrencySymbol: (code?: string | null) => string;
    palette: FlowlyThemePalette;
};

const SLIDER_TEXT_COLOR = HERO_CONTROL_SURFACE.foreground;
const IOS_PILL_HEIGHT = 28;
const SWIPE_TOP_EXTENSION = 56;
const IOS_PILL_MIN_WIDTH = 48;
const IOS_PILL_MAX_WIDTH = 72;
const IOS_INDICATOR_SCALE = 0.78;
const MAX_VISIBLE_DOTS = 5;
const MAX_SIDE_DOTS = 2;
const FALLBACK_DOT_SIZE = 6;
const FALLBACK_DOT_GAP = 6;
const FALLBACK_DOT_STEP = FALLBACK_DOT_SIZE + FALLBACK_DOT_GAP;
const PILL_PRESS_IN_SPRING = { damping: 15, stiffness: 340, mass: 0.52 };
const PILL_PRESS_OUT_SPRING = { damping: 16, stiffness: 260, mass: 0.58 };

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
): string {
    const absVal = Math.abs(value);
    const isWhole = Math.abs(absVal - Math.round(absVal)) < 0.005;
    if (isWhole) {
        const wholeStr = Math.round(absVal).toLocaleString('ru-RU');
        return `${wholeStr} ${getCurrencySymbol(currency)}`;
    }
    return formatCurrency(absVal, true, currency);
}

const SlideContent: React.FC<{
    item: BalanceSlide;
    totals: Totals | null;
    formatCurrency: (value: number, withSymbol?: boolean, currency?: string) => string;
    getCurrencySymbol: (code?: string | null) => string;
}> = ({
    item,
    totals,
    formatCurrency,
    getCurrencySymbol,
}) => {
        const symbol = getCurrencySymbol(item.currency);
        const hasBalance =
            item.balance !== null && item.balance !== undefined && Number.isFinite(item.balance);
        const split = hasBalance ? splitFormattedBalance(item.balance as number) : null;

        const incomeText = totals
            ? `+${formatCompactTotal(totals.income, totals.currency, formatCurrency, getCurrencySymbol)}`
            : '—';
        const expenseText = totals
            ? `−${formatCompactTotal(totals.expense, totals.currency, formatCurrency, getCurrencySymbol)}`
            : '—';

        return (
            <View style={styles.slideContainer}>
                <Text
                    style={[styles.slideSubtitle, { color: SLIDER_TEXT_COLOR }]}
                    numberOfLines={1}
                >
                    {item.title} · {item.currency}
                </Text>

                {split ? (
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
                ) : (
                    <Text
                        style={[styles.balanceHero, styles.balanceWhole, { color: SLIDER_TEXT_COLOR }]}
                        numberOfLines={1}
                    >
                        — {symbol}
                    </Text>
                )}

                <View style={styles.statsRow}>
                    <View style={styles.statItem}>
                        <Ionicons
                            name="arrow-up"
                            size={14}
                            color={SLIDER_TEXT_COLOR}
                            style={styles.statIcon}
                        />
                        <Text
                            style={[styles.statText, { color: SLIDER_TEXT_COLOR }]}
                            numberOfLines={1}
                        >
                            {incomeText}
                        </Text>
                    </View>

                    <Text style={[styles.statDot, { color: SLIDER_TEXT_COLOR }]}>·</Text>

                    <View style={styles.statItem}>
                        <Ionicons
                            name="arrow-down"
                            size={14}
                            color={SLIDER_TEXT_COLOR}
                            style={styles.statIcon}
                        />
                        <Text
                            style={[styles.statText, { color: SLIDER_TEXT_COLOR }]}
                            numberOfLines={1}
                        >
                            {expenseText}
                        </Text>
                    </View>
                </View>
            </View>
        );
    };

const IosNativePageControlPill: React.FC<{
    numberOfPages: number;
    currentPage: number;
    onSelectPage: (index: number) => void;
    palette: FlowlyThemePalette;
}> = ({ numberOfPages, currentPage, onSelectPage, palette }) => {
    // Compact width forces UIKit's UIPageControl to natively activate its
    // tapered scrolling dot indicator (· • • • ·) when pages overflow.
    const pillWidth = useMemo(
        () =>
            Math.min(
                IOS_PILL_MAX_WIDTH,
                Math.max(IOS_PILL_MIN_WIDTH, numberOfPages * 11 + 22),
            ),
        [numberOfPages],
    );

    const handleNativePageChange = useCallback(
        (event: { nativeEvent: { page: number } }) => {
            const nextPage = event?.nativeEvent?.page;
            if (typeof nextPage === 'number') {
                onSelectPage(nextPage);
            }
        },
        [onSelectPage],
    );

    const press = useSharedValue(0);

    const handlePressIn = useCallback(() => {
        press.value = withSpring(1, PILL_PRESS_IN_SPRING);
    }, [press]);

    const handlePressOut = useCallback(() => {
        press.value = withSpring(0, PILL_PRESS_OUT_SPRING);
    }, [press]);

    const pillAnimatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.1]) }],
        opacity: interpolate(press.value, [0, 1], [1, 0.72]),
    }));

    return (
        <View style={styles.pillWrapper} pointerEvents="box-none">
            <Reanimated.View
                onTouchStart={handlePressIn}
                onTouchEnd={handlePressOut}
                onTouchCancel={handlePressOut}
                style={[
                    styles.iosPill,
                    palette.isDark ? styles.pillDark : styles.pillLight,
                    { width: pillWidth },
                    pillAnimatedStyle,
                ]}
            >
                <IosPageControl
                    numberOfPages={numberOfPages}
                    currentPage={currentPage}
                    currentPageIndicatorTintColor={HERO_CONTROL_SURFACE.foreground}
                    pageIndicatorTintColor={HERO_CONTROL_SURFACE.inactiveDot}
                    indicatorScale={IOS_INDICATOR_SCALE}
                    onPageChange={handleNativePageChange}
                    style={styles.iosPageControl}
                />
            </Reanimated.View>
        </View>
    );
};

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

const FallbackPageControlPill: React.FC<{
    slides: BalanceSlide[];
    slideProgress: SharedValue<number>;
    palette: FlowlyThemePalette;
    onSelectIndex: (index: number) => void;
}> = ({ slides, slideProgress, palette, onSelectIndex }) => {
    const total = slides.length;
    const visibleCount = Math.min(total, MAX_VISIBLE_DOTS);
    const viewportWidth =
        visibleCount * FALLBACK_DOT_SIZE + Math.max(visibleCount - 1, 0) * FALLBACK_DOT_GAP;
    const trackWidth =
        total * FALLBACK_DOT_SIZE + Math.max(total - 1, 0) * FALLBACK_DOT_GAP;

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

    const pillAnimatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: interpolate(press.value, [0, 1], [1, 1.1]) }],
        opacity: interpolate(press.value, [0, 1], [1, 0.72]),
    }));

    return (
        <View style={styles.pillWrapper} pointerEvents="box-none">
            <Reanimated.View
                onTouchStart={handlePressIn}
                onTouchEnd={handlePressOut}
                onTouchCancel={handlePressOut}
                style={[
                    styles.fallbackPill,
                    palette.isDark ? styles.pillDark : styles.pillLight,
                    pillAnimatedStyle,
                ]}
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
        </View>
    );
};

export const BalanceSlider: React.FC<BalanceSliderProps> = ({
    slides,
    activeIndex,
    slideProgress,
    onSelectSlide,
    historyTotals,
    formatCurrency,
    getCurrencySymbol,
    palette,
}) => {
    const [sliderWidth, setSliderWidth] = useState(Dimensions.get('window').width);
    const sliderRef = useRef<FlatList<BalanceSlide>>(null);
    const programmaticTargetRef = useRef<number | null>(null);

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

    const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 55,
    }).current;

    const onViewableItemsChanged = useRef(
        ({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
            const first = viewableItems[0];
            if (first?.index === null || first?.index === undefined) return;
            const nextIdx = first.index;
            if (programmaticTargetRef.current !== null) {
                if (nextIdx === programmaticTargetRef.current) {
                    programmaticTargetRef.current = null;
                }
                return;
            }
            if (nextIdx !== activeIndexRef.current) {
                const target = slidesRef.current[nextIdx];
                if (target) {
                    onSelectSlideRef.current(nextIdx, target.accountId ?? null);
                }
            }
        },
    ).current;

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
        (index: number) => {
            const bounded = Math.max(0, Math.min(index, slides.length - 1));
            const clamped = Math.max(0, Math.min(bounded * itemWidth, maxSliderOffset));
            programmaticTargetRef.current = bounded;
            onSelectSlide(bounded, slides[bounded]?.accountId ?? null);
            sliderRef.current?.scrollToOffset({ offset: clamped, animated: true });
        },
        [itemWidth, maxSliderOffset, onSelectSlide, slides],
    );

    const hasNativeIosPageControl = useMemo(() => isIosPageControlAvailable(), []);

    const handleIosPageControlSelect = useCallback(
        (nextIdx: number) => {
            if (nextIdx < 0 || nextIdx >= slides.length || nextIdx === activeIndex) return;
            scrollToSlide(nextIdx);
        },
        [activeIndex, scrollToSlide, slides.length],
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
        programmaticTargetRef.current = null;
    }, []);

    const handleMomentumScrollEnd = useCallback(
        (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            programmaticTargetRef.current = null;
            const { contentOffset, layoutMeasurement } = e.nativeEvent;
            const width = layoutMeasurement?.width || itemWidth;
            const nextIndex = Math.round(contentOffset.x / width);
            const bounded = Math.max(0, Math.min(nextIndex, slides.length - 1));
            if (bounded !== activeIndex) {
                onSelectSlide(bounded, slides[bounded]?.accountId ?? null);
            }
        },
        [activeIndex, itemWidth, onSelectSlide, slides],
    );

    const getTotalsForSlide = useCallback(
        (item: BalanceSlide): Totals | null =>
            item.accountId === null
                ? historyTotals.all
                : historyTotals.perAccount[item.accountId] || null,
        [historyTotals],
    );

    const renderSlide = useCallback(
        ({ item }: { item: BalanceSlide }) => (
            <View style={{ width: itemWidth }}>
                <SlideContent
                    item={item}
                    totals={getTotalsForSlide(item)}
                    formatCurrency={formatCurrency}
                    getCurrencySymbol={getCurrencySymbol}
                />
            </View>
        ),
        [formatCurrency, getCurrencySymbol, getTotalsForSlide, itemWidth],
    );

    return (
        <View style={styles.wrapper} onLayout={handleLayout}>
            <Reanimated.FlatList
                ref={sliderRef}
                data={slides}
                extraData={palette}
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
                onMomentumScrollEnd={handleMomentumScrollEnd}
                viewabilityConfig={viewabilityConfig}
                onViewableItemsChanged={onViewableItemsChanged}
            />

            {slides.length > 1 ? (
                hasNativeIosPageControl ? (
                    <IosNativePageControlPill
                        numberOfPages={slides.length}
                        currentPage={activeIndex}
                        onSelectPage={handleIosPageControlSelect}
                        palette={palette}
                    />
                ) : (
                    <FallbackPageControlPill
                        slides={slides}
                        slideProgress={slideProgress}
                        palette={palette}
                        onSelectIndex={scrollToSlide}
                    />
                )
            ) : null}
        </View>
    );
};

const styles = StyleSheet.create({
    wrapper: {
        width: '100%',
        marginTop: -SWIPE_TOP_EXTENSION,
    },
    slideContainer: {
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
        paddingTop: 64 + 12 + SWIPE_TOP_EXTENSION,
        paddingBottom: 10 + 72 + IOS_PILL_HEIGHT + 4,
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
        gap: 6,
    },
    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
    },
    statIcon: {
        marginTop: 0.5,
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
    iosPill: {
        height: IOS_PILL_HEIGHT,
        borderRadius: IOS_PILL_HEIGHT / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    iosPageControl: {
        width: '100%',
        height: '100%',
    },
    fallbackPill: {
        height: IOS_PILL_HEIGHT,
        paddingHorizontal: 11,
        borderRadius: IOS_PILL_HEIGHT / 2,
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
