import {
  buildRateHistoryLineSeries,
  formatExchangeRate,
  formatRateDelta,
  formatRateDeltaPercentOnly,
  getRatePeriodSubtitle,
  resolveDefaultChartPair,
} from '@/features/converter/converterChartHelpers';

describe('converterChartHelpers', () => {
  it('formats exchange rates with adaptive decimal precision', () => {
    expect(formatExchangeRate(3.24567)).toBe('3,2457');
    expect(formatExchangeRate(32.5678)).toBe('32,568');
    expect(formatExchangeRate(1456.789)).toBe('1 456,79');
    expect(formatExchangeRate(0.002346)).toBe('0,00235');
    expect(formatExchangeRate(0)).toBe('—');
  });

  it('formats positive, negative, and zero deltas cleanly', () => {
    expect(formatRateDelta(0.045, 1.412)).toBe('+0,0450 (+1,41%)');
    expect(formatRateDelta(-0.021, -0.65)).toBe('−0,0210 (−0,65%)');
    expect(formatRateDelta(0, 0)).toBe('0,0000 (0,00%)');
    expect(formatRateDeltaPercentOnly(2.5)).toBe('+2,50%');
    expect(formatRateDeltaPercentOnly(-1.25)).toBe('−1,25%');
  });

  it('returns Russian subtitles for all periods', () => {
    expect(getRatePeriodSubtitle('1w')).toBe('За последнюю неделю');
    expect(getRatePeriodSubtitle('1m')).toBe('За последний месяц');
    expect(getRatePeriodSubtitle('6m')).toBe('За последние 6 месяцев');
    expect(getRatePeriodSubtitle('1y')).toBe('За последний год');
  });

  it('builds ReportLineSeries from API history and falls back cleanly when empty', () => {
    const series = buildRateHistoryLineSeries(
      {
        from: 'USD',
        to: 'BYN',
        period: '1m',
        currentRate: 3.25,
        startRate: 3.18,
        minRate: 3.15,
        maxRate: 3.28,
        changeAbsolute: 0.07,
        changePercent: 2.2,
        points: [
          { date: '2026-12-01', rate: 3.18 },
          { date: '2026-12-15', rate: 3.15 },
          { date: '2026-12-30', rate: 3.25 },
        ],
      },
      3.24,
      '1m',
    );

    expect(series.points).toHaveLength(3);
    expect(series.total).toBe(3.25);
    expect(series.minValue).toBe(3.15);
    expect(series.peakValue).toBe(3.28);
    expect(series.xStartLabel).toContain('дек');

    const fallback = buildRateHistoryLineSeries(undefined, 3.2, '1w');
    expect(fallback.points).toHaveLength(2);
    expect(fallback.total).toBe(3.2);
    expect(fallback.minValue).toBe(3.2);
    expect(fallback.peakValue).toBe(3.2);
  });

  it('picks a non-identical default currency pair', () => {
    expect(resolveDefaultChartPair(['BYN', 'USD', 'EUR'], 'EUR', 'BYN')).toEqual({
      from: 'EUR',
      to: 'BYN',
    });
    expect(resolveDefaultChartPair(['BYN', 'USD', 'EUR'], 'BYN', 'BYN')).toEqual({
      from: 'USD',
      to: 'BYN',
    });
    expect(resolveDefaultChartPair(['USD', 'EUR'], 'USD', 'USD')).toEqual({
      from: 'EUR',
      to: 'USD',
    });
  });
});
