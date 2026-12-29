import { httpRequest } from '@/services/http';
import type { CurrencyCatalogItem, CurrencyListResponse } from '@/types/currency';

export async function getCurrencies(signal?: AbortSignal): Promise<CurrencyCatalogItem[]> {
  return httpRequest<CurrencyCatalogItem[]>('/currencies', { signal });
}

export async function getFavoriteCurrencies(signal?: AbortSignal): Promise<string[]> {
  const res = await httpRequest<CurrencyListResponse>('/currencies/favorites', { signal });
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function addFavoriteCurrency(code: string): Promise<string[]> {
  const normalized = code.trim().toUpperCase();
  const res = await httpRequest<CurrencyListResponse>(
    `/currencies/favorites/${encodeURIComponent(normalized)}`,
    { method: 'PUT' },
  );
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function removeFavoriteCurrency(code: string): Promise<string[]> {
  const normalized = code.trim().toUpperCase();
  const res = await httpRequest<CurrencyListResponse>(
    `/currencies/favorites/${encodeURIComponent(normalized)}`,
    { method: 'DELETE' },
  );
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function replaceFavoriteCurrencies(currencies: string[]): Promise<string[]> {
  const res = await httpRequest<CurrencyListResponse>('/currencies/favorites', {
    method: 'PUT',
    body: JSON.stringify({ currencies }),
  });
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function getConverterCurrencies(
  mainCurrency?: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const query = mainCurrency?.trim()
    ? `?mainCurrency=${encodeURIComponent(mainCurrency.trim().toUpperCase())}`
    : '';
  const res = await httpRequest<CurrencyListResponse>(`/converter/currencies${query}`, { signal });
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function addConverterCurrency(code: string): Promise<string[]> {
  const normalized = code.trim().toUpperCase();
  const res = await httpRequest<CurrencyListResponse>('/converter/currencies', {
    method: 'POST',
    body: JSON.stringify({ code: normalized }),
  });
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function removeConverterCurrency(code: string): Promise<string[]> {
  const normalized = code.trim().toUpperCase();
  const res = await httpRequest<CurrencyListResponse>(
    `/converter/currencies/${encodeURIComponent(normalized)}`,
    { method: 'DELETE' },
  );
  return Array.isArray(res?.currencies) ? res.currencies : [];
}

export async function reorderConverterCurrenciesApi(currencies: string[]): Promise<string[]> {
  const res = await httpRequest<CurrencyListResponse>('/converter/currencies/order', {
    method: 'PUT',
    body: JSON.stringify({ currencies }),
  });
  return Array.isArray(res?.currencies) ? res.currencies : [];
}
