import {
  ONBOARDING_ACCOUNT_PRESETS,
  ONBOARDING_GUIDE_ITEMS,
  ONBOARDING_POPULAR_CURRENCIES,
  needsOnboarding,
  parseOnboardingBalance,
  partitionOnboardingCurrencies,
  sanitizeOnboardingBalanceInput,
} from '@/features/onboarding/domain/onboardingHelpers';
import type { UserProfile } from '@/types/auth';

const baseUser: UserProfile = {
  id: 1,
  email: 'user@flowly.dev',
  baseCurrency: 'BYN',
};

describe('onboardingHelpers', () => {
  describe('needsOnboarding', () => {
    it('returns true only when user explicitly has onboardingCompleted === false', () => {
      expect(needsOnboarding(null)).toBe(false);
      expect(needsOnboarding(baseUser)).toBe(false);
      expect(needsOnboarding({ ...baseUser, onboardingCompleted: true })).toBe(
        false,
      );
      expect(needsOnboarding({ ...baseUser, onboardingCompleted: false })).toBe(
        true,
      );
    });
  });

  describe('sanitizeOnboardingBalanceInput', () => {
    it('strips non-numeric chars and limits decimals to 2 digits', () => {
      expect(sanitizeOnboardingBalanceInput('')).toBe('');
      expect(sanitizeOnboardingBalanceInput('abc')).toBe('');
      expect(sanitizeOnboardingBalanceInput('1250')).toBe('1250');
      expect(sanitizeOnboardingBalanceInput('.5')).toBe('0.5');
      expect(sanitizeOnboardingBalanceInput(',75')).toBe('0,75');
      expect(sanitizeOnboardingBalanceInput('12,345')).toBe('12,34');
      expect(sanitizeOnboardingBalanceInput('10.2.3.4')).toBe('10.23');
      expect(sanitizeOnboardingBalanceInput('123456789012345')).toBe(
        '123456789012',
      );
    });
  });

  describe('parseOnboardingBalance', () => {
    it('parses valid positive numbers and defaults invalid input to 0', () => {
      expect(parseOnboardingBalance('')).toBe(0);
      expect(parseOnboardingBalance('abc')).toBe(0);
      expect(parseOnboardingBalance('150')).toBe(150);
      expect(parseOnboardingBalance('150,5')).toBe(150.5);
      expect(parseOnboardingBalance('150.567')).toBe(150.56);
    });
  });

  describe('partitionOnboardingCurrencies', () => {
    it('places popular currencies first and omits them from others', () => {
      const sample = [
        { code: 'AED' },
        { code: 'USD' },
        { code: 'BYN' },
        { code: 'GBP' },
        { code: 'EUR' },
        { code: 'RUB' },
        { code: 'PLN' },
        { code: 'KZT' },
        { code: 'TRY' },
      ];
      const { popular, others } = partitionOnboardingCurrencies(sample);
      expect(popular.map(c => c.code)).toEqual([
        'BYN',
        'USD',
        'EUR',
        'RUB',
        'PLN',
        'KZT',
      ]);
      expect(others.map(c => c.code)).toEqual(['AED', 'GBP', 'TRY']);
      const popularSet = new Set(popular.map(c => c.code));
      expect(others.some(c => popularSet.has(c.code))).toBe(false);
    });
  });

  describe('presets and guide data', () => {
    it('provides popular currencies, account presets, and guide items without trailing periods', () => {
      expect(ONBOARDING_POPULAR_CURRENCIES.length).toBeGreaterThanOrEqual(4);
      expect(ONBOARDING_ACCOUNT_PRESETS.map(p => p.id)).toEqual([
        'card',
        'cash',
        'savings',
      ]);
      expect(ONBOARDING_GUIDE_ITEMS.length).toBe(4);
      for (const preset of ONBOARDING_ACCOUNT_PRESETS) {
        expect(preset.description.endsWith('.')).toBe(false);
      }
      for (const item of ONBOARDING_GUIDE_ITEMS) {
        expect(item.subtitle.endsWith('.')).toBe(false);
      }
    });
  });
});
