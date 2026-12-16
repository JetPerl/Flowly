import { httpRequest } from '@/services/http';
import type { RatesMap } from '@/types/rates';

export async function getRates(signal?: AbortSignal): Promise<RatesMap> {
  return httpRequest<RatesMap>('/rates', { signal });
}

