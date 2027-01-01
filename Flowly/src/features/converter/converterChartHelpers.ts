import type {
  RateHistoryPeriod,
  RateHistoryResponse,
} from '@/entities/rates/api';
import type { ReportLinePoint, ReportLineSeries } from '@/features/reports/domain/reportTypes';

const MONTHS_SHORT_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

function parseIsoDateMs(dateStr: string): number {
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && parts.every(n => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0).getTime();
  }
  const parsed = Date.parse(dateStr);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function formatShortRuDate(ts: number): string {
  const d = new Date(ts);
  const day = d.getDate();
  const mon = MONTHS_SHORT_RU[d.getMonth()] ?? '';
  return `${day} ${mon}`;
}

function formatAxisRuDate(ts: number, period: RateHistoryPeriod): string {
  const d = new Date(ts);
  const day = d.getDate();
  const mon = MONTHS_SHORT_RU[d.getMonth()] ?? '';
  if (period === '1y' || period === '6m') {
    const year = String(d.getFullYear()).slice(-2);
    return `${mon} '${year}`;
  }
  return `${day} ${mon}`;
}

export function formatExchangeRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  let decimals = 4;
  if (value >= 100) decimals = 2;
  else if (value >= 10) decimals = 3;
  else if (value < 0.01) decimals = 5;

  const fixed = value.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return fracPart !== undefined ? `${formattedInt},${fracPart}` : formattedInt;
}

export function formatRateDelta(
  changeAbs: number,
  changePct: number,
): string {
  if (!Number.isFinite(changeAbs) || !Number.isFinite(changePct)) {
    return '0,0000 (0,00%)';
  }
  const absVal = Math.abs(changeAbs);
  const sign = changeAbs > 1e-9 ? '+' : changeAbs < -1e-9 ? '−' : '';
  const absText = absVal === 0 ? '0,0000' : formatExchangeRate(absVal);
  const pctSign = changePct > 1e-6 ? '+' : changePct < -1e-6 ? '−' : '';
  const pctText = Math.abs(changePct).toFixed(2).replace('.', ',');
  return `${sign}${absText} (${pctSign}${pctText}%)`;
}

export function formatRateDeltaPercentOnly(changePct: number): string {
  if (!Number.isFinite(changePct)) return '0,00%';
  const pctSign = changePct > 1e-6 ? '+' : changePct < -1e-6 ? '−' : '';
  return `${pctSign}${Math.abs(changePct).toFixed(2).replace('.', ',')}%`;
}

export function getRatePeriodSubtitle(period: RateHistoryPeriod): string {
  switch (period) {
    case '1w':
      return 'За последнюю неделю';
    case '6m':
      return 'За последние 6 месяцев';
    case '1y':
      return 'За последний год';
    default:
      return 'За последний месяц';
  }
}

export function buildRateHistoryLineSeries(
  history: RateHistoryResponse | undefined,
  fallbackRate: number | null,
  period: RateHistoryPeriod,
): ReportLineSeries {
  if (history && Array.isArray(history.points) && history.points.length > 0) {
    const points: ReportLinePoint[] = history.points.map((pt, idx) => {
      const ts = parseIsoDateMs(pt.date);
      return {
        index: idx,
        timestamp: ts,
        value: pt.rate,
        label: formatShortRuDate(ts),
      };
    });

    const firstTs = points[0].timestamp;
    const lastTs = points[points.length - 1].timestamp;
    const minVal = Number.isFinite(history.minRate)
      ? history.minRate
      : Math.min(...points.map(p => p.value));
    const maxVal = Number.isFinite(history.maxRate)
      ? history.maxRate
      : Math.max(...points.map(p => p.value));
    const current = Number.isFinite(history.currentRate)
      ? history.currentRate
      : points[points.length - 1].value;

    return {
      points,
      total: current,
      peakValue: maxVal,
      minValue: minVal,
      xStartLabel: formatAxisRuDate(firstTs, period),
      xEndLabel: formatAxisRuDate(lastTs, period),
    };
  }

  const safeFallback =
    fallbackRate !== null && Number.isFinite(fallbackRate) && fallbackRate > 0
      ? fallbackRate
      : 0;
  const now = Date.now();
  const days =
    period === '1w' ? 7 : period === '6m' ? 180 : period === '1y' ? 365 : 30;
  const startTs = now - days * 24 * 60 * 60 * 1000;

  if (safeFallback <= 0) {
    return {
      points: [
        { index: 0, timestamp: startTs, value: 0, label: formatShortRuDate(startTs) },
        { index: 1, timestamp: now, value: 0, label: formatShortRuDate(now) },
      ],
      total: 0,
      peakValue: 0,
      minValue: 0,
      xStartLabel: formatAxisRuDate(startTs, period),
      xEndLabel: formatAxisRuDate(now, period),
    };
  }

  return {
    points: [
      {
        index: 0,
        timestamp: startTs,
        value: safeFallback,
        label: formatShortRuDate(startTs),
      },
      {
        index: 1,
        timestamp: now,
        value: safeFallback,
        label: formatShortRuDate(now),
      },
    ],
    total: safeFallback,
    peakValue: safeFallback,
    minValue: safeFallback,
    xStartLabel: formatAxisRuDate(startTs, period),
    xEndLabel: formatAxisRuDate(now, period),
  };
}

export function resolveDefaultChartPair(
  currencies: readonly string[],
  activeCurrency: string,
  mainCurrency: string,
): { from: string; to: string } {
  const normalizedMain = (mainCurrency || 'BYN').trim().toUpperCase();
  const normalizedActive = (activeCurrency || '').trim().toUpperCase();
  const list = currencies
    .map(c => c.trim().toUpperCase())
    .filter((c, i, arr) => Boolean(c) && arr.indexOf(c) === i);

  if (normalizedActive && normalizedActive !== normalizedMain) {
    return { from: normalizedActive, to: normalizedMain };
  }

  if (list.includes('USD') && normalizedMain !== 'USD') {
    return { from: 'USD', to: normalizedMain };
  }

  const other = list.find(c => c !== normalizedMain);
  if (other) {
    return { from: other, to: normalizedMain };
  }

  if (list.length >= 2) {
    return { from: list[0], to: list[1] };
  }

  const fallbackFrom = normalizedMain === 'USD' ? 'EUR' : 'USD';
  return { from: fallbackFrom, to: normalizedMain };
}

