import { CITIZENSHIPS } from '@/data/citizenships';
import {
  COUNTRY_FLAG_LOADERS,
  CURRENCY_TO_COUNTRY_CODE,
  getCurrencyCountryCode,
  hasCountryFlagIcon,
  hasCurrencyFlagIcon,
  resolveCountryFlagIcon,
  resolveCurrencyFlagIcon,
} from '@/icons/countryIcons';

describe('countryIcons SVG registry', () => {
  it('registers SVG loaders for common countries case-insensitively', () => {
    for (const code of ['BY', 'US', 'EU', 'RU', 'PL', 'EE', 'KM', 'ZW', 'by']) {
      expect(hasCountryFlagIcon(code)).toBe(true);
      const loader = COUNTRY_FLAG_LOADERS[code.toUpperCase()];
      expect(typeof loader).toBe('function');
      expect(loader()).toBeTruthy();
    }
  });

  it('covers 100% of CITIZENSHIPS country codes', () => {
    expect(CITIZENSHIPS.length).toBeGreaterThanOrEqual(200);
    for (const item of CITIZENSHIPS) {
      expect(hasCountryFlagIcon(item.code)).toBe(true);
      expect(COUNTRY_FLAG_LOADERS[item.code]()).toBeTruthy();
    }
  });

  it('maps and registers an SVG loader for every currency code', () => {
    const codes = Object.keys(CURRENCY_TO_COUNTRY_CODE);
    expect(codes.length).toBeGreaterThanOrEqual(53);
    for (const code of codes) {
      expect(hasCurrencyFlagIcon(code)).toBe(true);
      const countryCode = getCurrencyCountryCode(code);
      expect(countryCode).toBeTruthy();
      expect(COUNTRY_FLAG_LOADERS[countryCode as string]()).toBeTruthy();
    }
  });

  it('returns null for unknown or empty codes', () => {
    expect(resolveCountryFlagIcon('')).toBeNull();
    expect(resolveCountryFlagIcon(null)).toBeNull();
    expect(resolveCountryFlagIcon('XXX')).toBeNull();
    expect(resolveCurrencyFlagIcon('')).toBeNull();
    expect(resolveCurrencyFlagIcon(null)).toBeNull();
    expect(resolveCurrencyFlagIcon('XXX')).toBeNull();
  });
});
