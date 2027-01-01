import { httpRequest } from '@/services/http';
import type { RatesMap } from '@/types/rates';

export type RateHistoryPeriod = '1w' | '1m' | '6m' | '1y';

export interface RateHistoryPoint {
  date: string;
  rate: number;
}

export interface RateHistoryResponse {
  from: string;
  to: string;
  period: RateHistoryPeriod;
  currentRate: number;
  startRate: number;
  minRate: number;
  maxRate: number;
  changeAbsolute: number;
  changePercent: number;
  points: RateHistoryPoint[];
}

export async function getRates(signal?: AbortSignal): Promise<RatesMap> {
  return httpRequest<RatesMap>('/rates', { signal });
}

export async function getRateHistory(
  from: string,
  to: string,
  period: RateHistoryPeriod,
  signal?: AbortSignal,
): Promise<RateHistoryResponse> {
  const f = encodeURIComponent(from.trim().toUpperCase());
  const t = encodeURIComponent(to.trim().toUpperCase());
  const p = encodeURIComponent(period);
  return httpRequest<RateHistoryResponse>(
    `/rates/history?from=${f}&to=${t}&period=${p}`,
    { signal },
  );
}

