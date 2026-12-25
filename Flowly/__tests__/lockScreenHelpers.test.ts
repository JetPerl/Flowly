import {
  buildLockGreeting,
  buildUserInitials,
  computeLockoutSeconds,
  extractLockDisplayName,
} from '@/features/security/lockScreenHelpers';

describe('lockScreenHelpers', () => {
  describe('extractLockDisplayName', () => {
    it('prefers first word of fullName', () => {
      expect(
        extractLockDisplayName({
          fullName: 'Aliaksei Burnos',
          email: 'aliaksei@example.com',
        }),
      ).toBe('Aliaksei');
      expect(
        extractLockDisplayName({
          fullName: '  Мария  ',
          email: 'm@example.com',
        }),
      ).toBe('Мария');
    });

    it('falls back to short email local part or null', () => {
      expect(
        extractLockDisplayName({ fullName: '   ', email: 'ilya@example.com' }),
      ).toBe('ilya');
      expect(
        extractLockDisplayName({
          fullName: null,
          email: 'very.long.email.address.name@example.com',
        }),
      ).toBeNull();
      expect(extractLockDisplayName(null)).toBeNull();
    });
  });

  describe('buildLockGreeting', () => {
    it('returns personalized or generic greeting', () => {
      expect(
        buildLockGreeting({ fullName: 'Aliaksei Burnos', email: 'a@b.com' }),
      ).toBe('Здравствуйте, Aliaksei!');
      expect(buildLockGreeting(null)).toBe('Здравствуйте!');
    });
  });

  describe('buildUserInitials', () => {
    it('extracts two-letter uppercase initials from fullName or email', () => {
      expect(
        buildUserInitials({ fullName: 'Aliaksei Burnos', email: 'a@b.com' }),
      ).toBe('AB');
      expect(buildUserInitials({ fullName: 'Илья', email: 'i@b.com' })).toBe(
        'ИЛ',
      );
      expect(buildUserInitials({ fullName: null, email: 'alex@b.com' })).toBe(
        'AL',
      );
      expect(buildUserInitials(null)).toBeNull();
    });
  });

  describe('computeLockoutSeconds', () => {
    it('applies exponential cooldown every 5 failed attempts capped at 300s', () => {
      expect(computeLockoutSeconds(0)).toBe(0);
      expect(computeLockoutSeconds(4)).toBe(0);
      expect(computeLockoutSeconds(5)).toBe(30);
      expect(computeLockoutSeconds(6)).toBe(0);
      expect(computeLockoutSeconds(10)).toBe(60);
      expect(computeLockoutSeconds(15)).toBe(120);
      expect(computeLockoutSeconds(20)).toBe(240);
      expect(computeLockoutSeconds(25)).toBe(300);
      expect(computeLockoutSeconds(50)).toBe(300);
    });
  });
});

