import {
  formatOperandForDisplay,
  isCalculatorOperator,
} from '@/features/transactions/domain/amountCalculator';

export const DEFAULT_CONVERTER_FALLBACKS = [
  'EUR',
  'USD',
  'PLN',
  'GBP',
  'BYN',
  'RUB',
] as const;

export function buildDefaultConverterCurrencies(mainCurrency: string): string[] {
  const normalizedMain =
    typeof mainCurrency === 'string' && mainCurrency.trim()
      ? mainCurrency.trim().toUpperCase()
      : 'BYN';
  const result: string[] = [normalizedMain];
  for (const fallback of DEFAULT_CONVERTER_FALLBACKS) {
    if (result.length >= 4) break;
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }
  return result;
}

export function hasLiveRate(
  code: string,
  ratesMap: Record<string, number>,
): boolean {
  if (!code) return false;
  const upper = code.trim().toUpperCase();
  if (upper === 'BYN') return true;
  const rate = ratesMap[upper];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0;
}

export function convertConverterAmount(
  amount: number,
  fromCode: string,
  toCode: string,
  ratesMap: Record<string, number>,
): number | null {
  if (!Number.isFinite(amount)) return null;
  const from = fromCode.trim().toUpperCase();
  const to = toCode.trim().toUpperCase();
  if (!from || !to) return null;
  if (from === to) return amount;
  if (!hasLiveRate(from, ratesMap) || !hasLiveRate(to, ratesMap)) return null;

  const fromRate = from === 'BYN' ? 1 : ratesMap[from];
  const toRate = to === 'BYN' ? 1 : ratesMap[to];
  if (!fromRate || !toRate || toRate <= 0) return null;

  return (amount * fromRate) / toRate;
}

export function formatConverterValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value <= 0) return '0';
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) return '0';
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function formatConverterExpression(expression: string): string {
  const cleaned = expression.replace(/,/g, '.').replace(/\s+/g, '');
  if (!cleaned) return '0';

  let result = '';
  let currentOperand = '';

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (isCalculatorOperator(ch)) {
      if (currentOperand.length > 0) {
        result += formatOperandForDisplay(currentOperand);
        currentOperand = '';
      }
      result += ch;
    } else if ((ch >= '0' && ch <= '9') || ch === '.') {
      currentOperand += ch;
    }
  }

  if (currentOperand.length > 0) {
    result += formatOperandForDisplay(currentOperand);
  }

  return result || '0';
}

export function reorderConverterCurrencies(
  current: readonly string[],
  nextOrder: readonly string[],
): string[] {
  const normalizedCurrent: string[] = [];
  for (const code of current) {
    const upper = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (upper && !normalizedCurrent.includes(upper)) {
      normalizedCurrent.push(upper);
    }
  }

  const result: string[] = [];
  for (const code of nextOrder) {
    const upper = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (upper && !result.includes(upper)) {
      result.push(upper);
    }
  }

  if (result.length === 0) {
    return normalizedCurrent;
  }

  for (const code of normalizedCurrent) {
    if (!result.includes(code)) {
      result.push(code);
    }
  }

  return result;
}

