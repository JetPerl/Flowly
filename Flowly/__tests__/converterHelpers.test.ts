import {
  buildDefaultConverterCurrencies,
  convertConverterAmount,
  formatConverterExpression,
  formatConverterValue,
  hasLiveRate,
  reorderConverterCurrencies,
} from '@/features/converter/converterHelpers';

describe('converterHelpers', () => {
  const ratesMap: Record<string, number> = {
    BYN: 1,
    USD: 3.2,
    EUR: 3.5,
    PLN: 0.8,
    GBP: 4.1,
  };

  describe('buildDefaultConverterCurrencies', () => {
    it('starts with mainCurrency and fills up to 4 unique codes', () => {
      expect(buildDefaultConverterCurrencies('pln')).toEqual([
        'PLN',
        'EUR',
        'USD',
        'GBP',
      ]);
      expect(buildDefaultConverterCurrencies('BYN')).toEqual([
        'BYN',
        'EUR',
        'USD',
        'PLN',
      ]);
      expect(buildDefaultConverterCurrencies('')).toEqual([
        'BYN',
        'EUR',
        'USD',
        'PLN',
      ]);
    });
  });

  describe('hasLiveRate', () => {
    it('treats BYN as always available and requires positive finite rates for others', () => {
      expect(hasLiveRate('BYN', {})).toBe(true);
      expect(hasLiveRate('usd', ratesMap)).toBe(true);
      expect(hasLiveRate('AUD', ratesMap)).toBe(false);
      expect(hasLiveRate('ZERO', { ZERO: 0 })).toBe(false);
      expect(hasLiveRate('', ratesMap)).toBe(false);
    });
  });

  describe('convertConverterAmount', () => {
    it('converts accurately via BYN base rate and returns null for missing rates', () => {
      expect(convertConverterAmount(100, 'PLN', 'PLN', ratesMap)).toBe(100);
      expect(convertConverterAmount(100, 'PLN', 'USD', ratesMap)).toBeCloseTo(
        25,
        5,
      );
      expect(convertConverterAmount(100, 'USD', 'BYN', ratesMap)).toBeCloseTo(
        320,
        5,
      );
      expect(convertConverterAmount(100, 'BYN', 'EUR', ratesMap)).toBeCloseTo(
        100 / 3.5,
        5,
      );
      expect(convertConverterAmount(100, 'PLN', 'AUD', ratesMap)).toBeNull();
      expect(convertConverterAmount(100, 'AUD', 'USD', ratesMap)).toBeNull();
    });
  });

  describe('formatConverterValue', () => {
    it('formats values cleanly without unnecessary trailing zeroes', () => {
      expect(formatConverterValue(null)).toBe('—');
      expect(formatConverterValue(0)).toBe('0');
      expect(formatConverterValue(-5)).toBe('0');
      expect(formatConverterValue(100)).toBe('100');
      expect(formatConverterValue(22.55)).toBe('22.55');
      expect(formatConverterValue(24.1)).toBe('24.1');
      expect(formatConverterValue(18.894)).toBe('18.89');
      expect(formatConverterValue(1234.5)).toBe('1,234.5');
    });
  });

  describe('formatConverterExpression', () => {
    it('preserves trailing decimals and operators while formatting operands', () => {
      expect(formatConverterExpression('')).toBe('0');
      expect(formatConverterExpression('1000')).toBe('1,000');
      expect(formatConverterExpression('1000.')).toBe('1,000.');
      expect(formatConverterExpression('1000.0')).toBe('1,000.0');
      expect(formatConverterExpression('1000+250.5')).toBe('1,000+250.5');
      expect(formatConverterExpression('1200÷3')).toBe('1,200÷3');
    });
  });

  describe('reorderConverterCurrencies', () => {
    it('deduplicates, normalizes case, and preserves any missing current items', () => {
      expect(
        reorderConverterCurrencies(
          ['BYN', 'EUR', 'USD', 'GBP'],
          ['usd', 'BYN', 'USD', 'eur'],
        ),
      ).toEqual(['USD', 'BYN', 'EUR', 'GBP']);

      expect(reorderConverterCurrencies(['BYN', 'EUR'], [])).toEqual([
        'BYN',
        'EUR',
      ]);
    });
  });
});

