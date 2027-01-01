import React, { memo, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { buildMonthlyCumulativeLineSeries } from '@/features/dashboard/domain/dashboardSelectors';
import { ReportLineChart } from '@/features/reports/components/ReportLineChart';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
} from '@/shared/theme';
import { SurfaceCard } from '../../../components/SurfaceCard';
import { SlideDissolveContainer } from './SlideDissolveContainer';

type TrendPoint = {
  value: number;
  day: number;
};

type SlideTrend = {
  total: number;
  data: TrendPoint[];
  peak: number;
  labelDays: number[];
};

type MonthlySpendingChartProps = {
  slideProgress?: SharedValue<number>;
  activeSlideIndex?: number;
  slideKeys?: readonly string[];
  totalsBySlide?: readonly number[];
  trendsBySlide?: readonly SlideTrend[];
  primaryColorsBySlide?: readonly string[];
  monthLabel: string;
  monthStartMs: number;
  total: number;
  points: TrendPoint[];
  peak: number;
  labelDays: number[];
  currency: string;
  formatCurrency: (
    value: number,
    withSymbol?: boolean,
    currency?: string,
  ) => string;
  primaryColor?: string;
  textSecondaryColor?: string;
  textMainColor?: string;
  style?: StyleProp<ViewStyle>;
};

export const MonthlySpendingChart: React.FC<MonthlySpendingChartProps> = memo(
  function MonthlySpendingChartInner({
    slideProgress,
    activeSlideIndex = 0,
    slideKeys,
    totalsBySlide,
    trendsBySlide,
    monthLabel,
    monthStartMs,
    total,
    points,
    currency,
    formatCurrency,
    textSecondaryColor,
    textMainColor,
    style,
  }) {
    const pagePalette = usePagePalette();
    const { width: windowWidth } = useWindowDimensions();
    const resolvedTextMain = textMainColor ?? pagePalette.textPrimary;
    const resolvedTextSecondary =
      textSecondaryColor ?? pagePalette.textSecondary;

    const cardChartWidth = Math.max(
      200,
      windowWidth - SCREEN_HORIZONTAL_PADDING * 2 - 32,
    );

    const fallbackSeries = useMemo(
      () => buildMonthlyCumulativeLineSeries(points, monthStartMs),
      [monthStartMs, points],
    );
    const slideSeriesList = useMemo(
      () =>
        trendsBySlide?.map(trend =>
          buildMonthlyCumulativeLineSeries(trend.data, monthStartMs),
        ),
      [monthStartMs, trendsBySlide],
    );
    const activeSeries = slideSeriesList?.[activeSlideIndex] ?? fallbackSeries;

    const renderTotalSlide = useCallback(
      (index: number) => {
        const slideTotal = totalsBySlide?.[index] ?? total;
        return (
          <Text
            style={[styles.totalValue, { color: resolvedTextMain }]}
            numberOfLines={1}
          >
            {formatCurrency(slideTotal, true, currency)}
          </Text>
        );
      },
      [currency, formatCurrency, resolvedTextMain, total, totalsBySlide],
    );

    const totalSlideSignatures = useMemo(
      () =>
        slideKeys?.map((_, idx) =>
          formatCurrency(totalsBySlide?.[idx] ?? total, true, currency),
        ),
      [currency, formatCurrency, slideKeys, total, totalsBySlide],
    );

    const hasSlideTotals = Boolean(
      slideProgress && slideKeys && slideKeys.length > 0 && totalsBySlide,
    );

    return (
      <SurfaceCard
        style={[styles.card, style]}
        contentStyle={styles.cardContent}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={[styles.eyebrow, { color: resolvedTextSecondary }]}>
              Расходы за месяц
            </Text>
            <Text
              style={[styles.title, { color: resolvedTextMain }]}
              numberOfLines={1}
            >
              {monthLabel}
            </Text>
          </View>
          <View style={styles.totalBlock}>
            <Text style={[styles.totalLabel, { color: resolvedTextSecondary }]}>
              Итого
            </Text>
            {hasSlideTotals && slideProgress && slideKeys ? (
              <View style={styles.totalValueBox}>
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={styles.totalWidthSizer}
                >
                  {totalSlideSignatures?.map((label, idx) => (
                    <Text
                      key={slideKeys[idx] ?? idx}
                      style={[styles.totalValue, styles.totalSizerText]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  ))}
                </View>
                <SlideDissolveContainer
                  slideProgress={slideProgress}
                  activeIndex={activeSlideIndex}
                  slideKeys={slideKeys}
                  contentSignatures={totalSlideSignatures}
                  animateHeight={false}
                  shiftPx={8}
                  contentAlign="flex-end"
                  style={styles.totalDissolve}
                  renderSlide={renderTotalSlide}
                />
              </View>
            ) : (
              <Text
                style={[
                  styles.totalValue,
                  styles.totalValueFallback,
                  { color: resolvedTextMain },
                ]}
                numberOfLines={1}
              >
                {formatCurrency(total, true, currency)}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.graph}>
          <ReportLineChart
            series={activeSeries}
            slideSeries={slideSeriesList}
            slideProgress={slideProgress}
            metricLabel="Расходы"
            currencyCode={currency}
            height={228}
            initialWidth={cardChartWidth}
            axisHorizontalInset={0}
            showPeakBadge={false}
          />
        </View>
      </SurfaceCard>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    marginBottom: 14,
  },
  cardContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.08,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.35,
    marginTop: 3,
  },
  totalBlock: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '58%',
  },
  totalLabel: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.08,
  },
  totalValueBox: {
    marginTop: 3,
    alignItems: 'flex-end',
  },
  totalWidthSizer: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
  totalSizerText: {
    paddingLeft: 8,
  },
  totalDissolve: {
    alignSelf: 'stretch',
  },
  totalValue: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  totalValueFallback: {
    marginTop: 3,
  },
  graph: {
    marginTop: 2,
    position: 'relative',
  },
});
