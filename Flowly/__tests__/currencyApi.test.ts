jest.mock('@/services/http', () => ({
  httpRequest: jest.fn(),
  isApiError: jest.fn(() => false),
}));

import { httpRequest } from '@/services/http';
import {
  addConverterCurrency,
  addFavoriteCurrency,
  getConverterCurrencies,
  getCurrencies,
  getFavoriteCurrencies,
  removeConverterCurrency,
  removeFavoriteCurrency,
  reorderConverterCurrenciesApi,
} from '@/entities/currency/api';
import {
  clearCurrencyCatalogCache,
  getCurrencyDecimalDigits,
  getCurrencyName,
  getCurrencySymbol,
  syncCurrencyCatalogCache,
} from '@/utils/currency';

const mockHttpRequest = httpRequest as jest.MockedFunction<typeof httpRequest>;

describe('currency API and catalog cache', () => {
  beforeEach(() => {
    mockHttpRequest.mockReset();
    clearCurrencyCatalogCache();
  });

  it('calls currency-service endpoints with expected paths and methods', async () => {
    mockHttpRequest.mockResolvedValueOnce([]);
    await getCurrencies();
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/currencies', { signal: undefined });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['EUR', 'USD'] });
    expect(await getFavoriteCurrencies()).toEqual(['EUR', 'USD']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/currencies/favorites', { signal: undefined });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['EUR', 'USD', 'GEL'] });
    expect(await addFavoriteCurrency('gel')).toEqual(['EUR', 'USD', 'GEL']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/currencies/favorites/GEL', { method: 'PUT' });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['EUR', 'USD'] });
    expect(await removeFavoriteCurrency('gel')).toEqual(['EUR', 'USD']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/currencies/favorites/GEL', { method: 'DELETE' });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['BYN', 'USD'] });
    expect(await getConverterCurrencies('byn')).toEqual(['BYN', 'USD']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/converter/currencies?mainCurrency=BYN', {
      signal: undefined,
    });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['BYN', 'USD', 'PLN'] });
    expect(await addConverterCurrency('pln')).toEqual(['BYN', 'USD', 'PLN']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/converter/currencies', {
      method: 'POST',
      body: JSON.stringify({ code: 'PLN' }),
    });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['BYN', 'PLN'] });
    expect(await removeConverterCurrency('usd')).toEqual(['BYN', 'PLN']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/converter/currencies/USD', { method: 'DELETE' });

    mockHttpRequest.mockResolvedValueOnce({ currencies: ['PLN', 'BYN'] });
    expect(await reorderConverterCurrenciesApi(['PLN', 'BYN'])).toEqual(['PLN', 'BYN']);
    expect(mockHttpRequest).toHaveBeenLastCalledWith('/converter/currencies/order', {
      method: 'PUT',
      body: JSON.stringify({ currencies: ['PLN', 'BYN'] }),
    });
  });

  it('prefers synced backend catalog metadata over static fallback and includes GEL', () => {
    expect(getCurrencyName('GEL')).toBe('Грузинский лари');
    expect(getCurrencySymbol('GEL')).toBe('₾');
    expect(getCurrencyDecimalDigits('JPY')).toBe(2);

    syncCurrencyCatalogCache([
      {
        code: 'JPY',
        name: 'Японская иена (сервер)',
        symbol: '¥',
        decimalDigits: 0,
        countryCode: 'JP',
        flagEmoji: '🇯🇵',
        sortOrder: 290,
        rateToByn: 0.021,
        hasRate: true,
      },
    ]);

    expect(getCurrencyName('JPY')).toBe('Японская иена (сервер)');
    expect(getCurrencyDecimalDigits('JPY')).toBe(0);
  });
});
