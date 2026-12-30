import type { CategoryIconName } from '@/icons/categoryIcons';
import type { AccountType } from '@/types/account';
import type { UserProfile } from '@/types/auth';

export type OnboardingStep = 0 | 1 | 2 | 3;

export const ONBOARDING_TOTAL_STEPS = 4;

export const ONBOARDING_POPULAR_CURRENCIES = [
  'BYN',
  'USD',
  'EUR',
  'RUB',
  'PLN',
  'KZT',
] as const;

export function needsOnboarding(user: UserProfile | null): boolean {
  return user !== null && user.onboardingCompleted === false;
}

export interface OnboardingAccountPreset {
  id: 'card' | 'cash' | 'savings';
  label: string;
  defaultName: string;
  type: AccountType;
  icon: CategoryIconName;
  color: string;
  description: string;
}

export const ONBOARDING_ACCOUNT_PRESETS: readonly OnboardingAccountPreset[] = [
  {
    id: 'card',
    label: 'Основная карта',
    defaultName: 'Основная карта',
    type: 'CARD',
    icon: 'card',
    color: '#22252A',
    description: 'Дебетовая или зарплатная карта',
  },
  {
    id: 'cash',
    label: 'Наличные',
    defaultName: 'Наличные',
    type: 'CASH',
    icon: 'wallet',
    color: '#2E9F4E',
    description: 'Купюры и повседневные траты',
  },
  {
    id: 'savings',
    label: 'Накопления',
    defaultName: 'Накопления',
    type: 'SAVINGS',
    icon: 'target',
    color: '#1392DF',
    description: 'Копилка, вклад или резерв',
  },
];

export type OnboardingGuideIconName =
  | 'swap-horizontal'
  | 'hand-left-outline'
  | 'document-text-outline'
  | 'analytics-outline';

export interface OnboardingGuideItem {
  id: string;
  icon: OnboardingGuideIconName;
  title: string;
  subtitle: string;
}

export const ONBOARDING_GUIDE_ITEMS: readonly OnboardingGuideItem[] = [
  {
    id: 'swipes',
    icon: 'swap-horizontal',
    title: 'Свайпы на главном экране',
    subtitle:
      'Листайте карточки счетов в стороны, а свайпом от левого края открывайте профиль',
  },
  {
    id: 'long-press',
    icon: 'hand-left-outline',
    title: 'Быстрые действия по зажатию',
    subtitle:
      'Удерживайте операцию или блок, чтобы закрепить, дублировать, скрыть или настроить отображение',
  },
  {
    id: 'statements',
    icon: 'document-text-outline',
    title: 'Импорт банковских выписок',
    subtitle:
      'Загружайте PDF, CSV или фото выписки из профиля — операции распознаются автоматически',
  },
  {
    id: 'converter',
    icon: 'analytics-outline',
    title: 'Конвертер и аналитика',
    subtitle:
      'Переводите суммы между валютами по актуальным курсам и следите за динамикой расходов',
  },
];

export function partitionOnboardingCurrencies<T extends { code: string }>(
  allCurrencies: readonly T[],
): { popular: T[]; others: T[] } {
  const byCode = new Map<string, T>();
  for (const item of allCurrencies) {
    byCode.set(item.code.toUpperCase(), item);
  }

  const popular: T[] = [];
  const popularCodes = new Set<string>();
  for (const code of ONBOARDING_POPULAR_CURRENCIES) {
    const match = byCode.get(code);
    if (match) {
      popular.push(match);
      popularCodes.add(code);
    }
  }

  const others = allCurrencies.filter(
    item => !popularCodes.has(item.code.toUpperCase()),
  );

  return { popular, others };
}

const BALANCE_MAX_LENGTH = 12;

export function sanitizeOnboardingBalanceInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  if (!cleaned) return '';

  const withLeadingZero = /^[.,]/.test(cleaned) ? `0${cleaned}` : cleaned;
  const sepIndex = withLeadingZero.search(/[.,]/);
  if (sepIndex === -1) {
    return withLeadingZero.slice(0, BALANCE_MAX_LENGTH);
  }

  const head = withLeadingZero.slice(0, sepIndex + 1);
  const tail = withLeadingZero
    .slice(sepIndex + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2);
  return `${head}${tail}`.slice(0, BALANCE_MAX_LENGTH);
}

export function parseOnboardingBalance(raw: string): number {
  const normalized = sanitizeOnboardingBalanceInput(raw).replace(',', '.');
  if (!normalized) return 0;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

