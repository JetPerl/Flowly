import type { CurrencyCatalogItem } from '@/types/currency';

export const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: '₽',
  BYN: 'Br',
  USD: '$',
  EUR: '€',
  GBP: '£',
  PLN: 'zł',
  CHF: '₣',
  JPY: '¥',
  CNY: '¥',
  KZT: '₸',
  UAH: '₴',
  TRY: '₺',
  GEL: '₾',
  CZK: 'Kč',
  CAD: 'CA$',
  AUD: 'A$',
  AED: 'د.إ',
  AFN: '؋',
  ALL: 'L',
  AMD: '֏',
  ANG: 'ƒ',
  AOA: 'Kz',
  ARS: '$',
  AZN: '₼',
  BGN: 'лв',
  BHD: '.د.ب',
  BRL: 'R$',
  CLP: '$',
  COP: '$',
  DKK: 'kr',
  EGP: '£',
  HKD: '$',
  HRK: 'kn',
  HUF: 'Ft',
  IDR: 'Rp',
  ILS: '₪',
  INR: '₹',
  KRW: '₩',
  MAD: 'د.م.',
  MXN: '$',
  MYR: 'RM',
  NOK: 'kr',
  NZD: '$',
  PEN: 'S/',
  PHP: '₱',
  RON: 'lei',
  RSD: 'дин.',
  SAR: 'ر.س',
  SEK: 'kr',
  SGD: '$',
  THB: '฿',
  TWD: 'NT$',
  VND: '₫',
  XOF: 'CFA',
  ZAR: 'R',
};

export const DEFAULT_MAIN_CURRENCY = 'BYN';

export const CURRENCY_META: Record<string, { name: string; flag?: string }> = {
  BYN: { name: 'Белорусский рубль', flag: '🇧🇾' },
  EUR: { name: 'Евро', flag: '🇪🇺' },
  USD: { name: 'Доллар США', flag: '🇺🇸' },
  AED: { name: 'Дирхам ОАЭ', flag: '🇦🇪' },
  AFN: { name: 'Афгани', flag: '🇦🇫' },
  ALL: { name: 'Албанский лек', flag: '🇦🇱' },
  AMD: { name: 'Армянский драм', flag: '🇦🇲' },
  ANG: { name: 'Нидерландский антильский гульден', flag: '🇨🇼' },
  AOA: { name: 'Ангольская кванза', flag: '🇦🇴' },
  ARS: { name: 'Аргентинский песо', flag: '🇦🇷' },
  AUD: { name: 'Австралийский доллар', flag: '🇦🇺' },
  AZN: { name: 'Азербайджанский манат', flag: '🇦🇿' },
  BGN: { name: 'Болгарский лев', flag: '🇧🇬' },
  BHD: { name: 'Бахрейнский динар', flag: '🇧🇭' },
  BRL: { name: 'Бразильский реал', flag: '🇧🇷' },
  CAD: { name: 'Канадский доллар', flag: '🇨🇦' },
  CHF: { name: 'Швейцарский франк', flag: '🇨🇭' },
  CNY: { name: 'Юань', flag: '🇨🇳' },
  CZK: { name: 'Чешская крона', flag: '🇨🇿' },
  DKK: { name: 'Датская крона', flag: '🇩🇰' },
  EGP: { name: 'Египетский фунт', flag: '🇪🇬' },
  GBP: { name: 'Фунт стерлингов', flag: '🇬🇧' },
  GEL: { name: 'Грузинский лари', flag: '🇬🇪' },
  HKD: { name: 'Гонконгский доллар', flag: '🇭🇰' },
  HUF: { name: 'Венгерский форинт', flag: '🇭🇺' },
  ILS: { name: 'Новый израильский шекель', flag: '🇮🇱' },
  INR: { name: 'Индийская рупия', flag: '🇮🇳' },
  JPY: { name: 'Японская иена', flag: '🇯🇵' },
  KZT: { name: 'Казахстанский тенге', flag: '🇰🇿' },
  MXN: { name: 'Мексиканский песо', flag: '🇲🇽' },
  NOK: { name: 'Норвежская крона', flag: '🇳🇴' },
  PLN: { name: 'Польский злотый', flag: '🇵🇱' },
  RON: { name: 'Румынский лей', flag: '🇷🇴' },
  RUB: { name: 'Российский рубль', flag: '🇷🇺' },
  SEK: { name: 'Шведская крона', flag: '🇸🇪' },
  SGD: { name: 'Сингапурский доллар', flag: '🇸🇬' },
  TRY: { name: 'Турецкая лира', flag: '🇹🇷' },
  UAH: { name: 'Украинская гривна', flag: '🇺🇦' },
  ZAR: { name: 'Южноафриканский рэнд', flag: '🇿🇦' },
  NZD: { name: 'Новозеландский доллар', flag: '🇳🇿' },
  IDR: { name: 'Индонезийская рупия', flag: '🇮🇩' },
  PHP: { name: 'Филиппинское песо', flag: '🇵🇭' },
  THB: { name: 'Таиландский бат', flag: '🇹🇭' },
  KRW: { name: 'Южнокорейская вона', flag: '🇰🇷' },
  MAD: { name: 'Марокканский дирхам', flag: '🇲🇦' },
  MYR: { name: 'Малайзийский ринггит', flag: '🇲🇾' },
  COP: { name: 'Колумбийское песо', flag: '🇨🇴' },
  CLP: { name: 'Чилийское песо', flag: '🇨🇱' },
  PEN: { name: 'Перуанский соль', flag: '🇵🇪' },
  SAR: { name: 'Саудовский риял', flag: '🇸🇦' },
  TWD: { name: 'Новый тайваньский доллар', flag: '🇹🇼' },
  VND: { name: 'Вьетнамский донг', flag: '🇻🇳' },
  RSD: { name: 'Сербский динар', flag: '🇷🇸' },
  HRK: { name: 'Хорватская куна', flag: '🇭🇷' },
  XOF: { name: 'Западноафриканский франк CFA', flag: '🌍' },
};

const catalogCache = new Map<string, CurrencyCatalogItem>();

export function syncCurrencyCatalogCache(items: readonly CurrencyCatalogItem[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  catalogCache.clear();
  for (const item of items) {
    if (item && typeof item.code === 'string' && item.code.trim()) {
      catalogCache.set(item.code.trim().toUpperCase(), item);
    }
  }
}

export function clearCurrencyCatalogCache(): void {
  catalogCache.clear();
}

export function getCurrencyDecimalDigits(code?: string | null): number {
  if (!code) return 2;
  const upper = code.trim().toUpperCase();
  const cached = catalogCache.get(upper);
  if (cached && typeof cached.decimalDigits === 'number' && cached.decimalDigits >= 0) {
    return cached.decimalDigits;
  }
  return 2;
}

export function getCurrencyName(code?: string | null): string {
  if (!code) return '';
  const upper = code.trim().toUpperCase();
  return catalogCache.get(upper)?.name || CURRENCY_META[upper]?.name || upper;
}

export function getCurrencyFlag(code?: string | null): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  return catalogCache.get(upper)?.flagEmoji || CURRENCY_META[upper]?.flag || null;
}

export function getCurrencySymbol(code?: string | null): string {
  if (!code) return '₽';
  const upper = code.trim().toUpperCase();
  return catalogCache.get(upper)?.symbol || CURRENCY_SYMBOLS[upper] || code;
}

export function formatCurrency(
  value: number,
  withSymbol = true,
  currency: string = DEFAULT_MAIN_CURRENCY,
): string {
  const formatted = value.toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!withSymbol) return formatted;
  const symbol = getCurrencySymbol(currency);
  return `${formatted} ${symbol}`;
}

export function extractCurrencyFromLabel(label: string): string | null {
  const trimmed = (label || '').trim();
  const match = trimmed.match(/([A-Za-zА-Яа-я₽$€£¥₮₸₴₹฿]+)$/u);
  return match ? match[1] : null;
}

export function inferCurrencyCodeFromLabel(label: string): string | null {
  const cur = extractCurrencyFromLabel(label);
  if (!cur) return null;
  const upper = cur.toUpperCase();
  const found = Object.entries(CURRENCY_SYMBOLS).find(
    ([code, symbol]) => code === upper || symbol.toUpperCase() === upper,
  );
  return found ? found[0] : null;
}

export function getRateToMain(
  currency: string,
  ratesMap: Record<string, number>,
  mainCurrency: string = DEFAULT_MAIN_CURRENCY,
): number {
  if (!currency) return 1;
  const upper = currency.toUpperCase();
  const mainUpper = mainCurrency.toUpperCase();
  if (upper === mainUpper) return 1;

  const mainRate = ratesMap[mainUpper];
  const curRate = ratesMap[upper];

  const mainVal =
    typeof mainRate === 'number' && !Number.isNaN(mainRate) && mainRate > 0
      ? mainRate
      : 1;

  const curVal =
    typeof curRate === 'number' && !Number.isNaN(curRate) && curRate > 0
      ? curRate
      : mainVal;

  if (mainVal === 0) return 1;
  return curVal / mainVal;
}

export function convertCurrency(
  value: number,
  from: string | null | undefined,
  to: string | null | undefined,
  ratesMap: Record<string, number>,
  mainCurrency: string = DEFAULT_MAIN_CURRENCY,
): number {
  if (!from || !to || from.toUpperCase() === to.toUpperCase()) return value;
  const fromRate = getRateToMain(from, ratesMap, mainCurrency);
  const toRate = getRateToMain(to, ratesMap, mainCurrency);
  if (!fromRate || !toRate) return value;
  return value * (fromRate / toRate);
}

