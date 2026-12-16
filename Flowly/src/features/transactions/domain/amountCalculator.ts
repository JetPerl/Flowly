export type CalculatorOperator = '+' | '-' | '×' | '÷';
export type KeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | CalculatorOperator
  | '='
  | 'backspace'
  | 'clear';

export interface CalculatorStepResult {
  expression: string;
  /** Numeric value formatted for draft storage (dot decimal, max 2 decimals, no grouping). */
  numericAmount: string;
  /** True when key press was rejected (e.g. max digits, >2 decimals, divide by zero). */
  rejected: boolean;
}

export interface RevolutDisplayToken {
  key: string;
  char: string;
  tone: 'primary' | 'secondary' | 'placeholder';
}

const MAX_INTEGER_DIGITS = 9;
const MAX_DECIMAL_DIGITS = 2;
const OPERATORS: ReadonlySet<string> = new Set(['+', '-', '×', '÷']);

export function isCalculatorOperator(char: string): char is CalculatorOperator {
  return OPERATORS.has(char);
}

interface ParsedExpression {
  operands: string[];
  operators: CalculatorOperator[];
  hasTrailingOperator: boolean;
}

function parseExpression(raw: string): ParsedExpression {
  const cleaned = raw.replace(/,/g, '.').replace(/\s+/g, '');
  if (!cleaned) {
    return { operands: [], operators: [], hasTrailingOperator: false };
  }

  const operands: string[] = [];
  const operators: CalculatorOperator[] = [];
  let current = '';

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (isCalculatorOperator(ch)) {
      if (current.length > 0) {
        operands.push(current);
        current = '';
        operators.push(ch);
      } else if (operators.length > 0) {
        operators[operators.length - 1] = ch;
      }
    } else if ((ch >= '0' && ch <= '9') || ch === '.') {
      current += ch;
    }
  }

  const hasTrailingOperator =
    current.length === 0 && operators.length > 0 && operands.length === operators.length;

  if (current.length > 0) {
    operands.push(current);
  }

  return { operands, operators, hasTrailingOperator };
}

/**
 * Evaluates an arithmetic expression with standard precedence (×, ÷ before +, -).
 * Returns null if invalid, empty, or dividing by zero.
 */
export function evaluateAmountExpression(raw: string): number | null {
  const { operands, operators } = parseExpression(raw);
  if (operands.length === 0) return null;

  const numbers: number[] = [];
  for (const op of operands) {
    const num = Number(op);
    if (!Number.isFinite(num)) return null;
    numbers.push(num);
  }

  // Only use operators that actually connect two operands (ignore trailing operator).
  const activeOps = operators.slice(0, Math.max(0, numbers.length - 1));

  // Pass 1: resolve × and ÷
  const reducedNums: number[] = [numbers[0]];
  const reducedOps: ('+' | '-')[] = [];

  for (let i = 0; i < activeOps.length; i += 1) {
    const op = activeOps[i];
    const rhs = numbers[i + 1];
    if (op === '×') {
      reducedNums[reducedNums.length - 1] *= rhs;
    } else if (op === '÷') {
      if (rhs === 0) return null;
      reducedNums[reducedNums.length - 1] /= rhs;
    } else {
      reducedOps.push(op);
      reducedNums.push(rhs);
    }
  }

  // Pass 2: resolve + and -
  let total = reducedNums[0];
  for (let i = 0; i < reducedOps.length; i += 1) {
    if (reducedOps[i] === '+') {
      total += reducedNums[i + 1];
    } else {
      total -= reducedNums[i + 1];
    }
  }

  if (!Number.isFinite(total)) return null;
  if (total <= 0) return 0;
  const rounded = Math.round(total * 100) / 100;
  return rounded <= 0 ? 0 : rounded;
}

/**
 * Formats a numeric value for draft/API storage (no grouping, dot decimal, max 2 decimals).
 */
export function formatNumericStorageAmount(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return '';
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) return '';
  return String(rounded);
}

/**
 * Formats a single raw operand string (preserving trailing '.' or '.0' while typing)
 * with comma thousands separators and dot decimal separator, matching Revolut.
 */
export function formatOperandForDisplay(rawOperand: string): string {
  if (!rawOperand) return '';
  const dotIdx = rawOperand.indexOf('.');
  const rawInt = dotIdx === -1 ? rawOperand : rawOperand.slice(0, dotIdx);
  const rawFrac = dotIdx === -1 ? null : rawOperand.slice(dotIdx + 1);

  const normalizedInt = rawInt.replace(/^0+(?=\d)/, '') || '0';
  const groupedInt = normalizedInt.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (rawFrac === null) {
    return groupedInt;
  }
  return `${groupedInt}.${rawFrac}`;
}

/**
 * Formats a computed number for Revolut inline display (comma thousands, dot decimal).
 */
export function formatEvaluatedNumberForDisplay(value: number): string {
  const clamped = value <= 0 ? 0 : Math.round(value * 100) / 100;
  const hasFraction = Math.round(clamped * 100) % 100 !== 0;
  return clamped.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function expressionHasOperator(expression: string): boolean {
  for (let i = 0; i < expression.length; i += 1) {
    if (isCalculatorOperator(expression[i])) return true;
  }
  return false;
}

export function applyCalculatorKey(
  currentExpression: string,
  key: KeypadKey,
): CalculatorStepResult {
  const expr = currentExpression.replace(/,/g, '.');

  if (key === 'clear') {
    return { expression: '', numericAmount: '', rejected: false };
  }

  if (key === 'backspace') {
    if (!expr) {
      return { expression: '', numericAmount: '', rejected: false };
    }
    const next = expr.slice(0, -1);
    const evaluated = evaluateAmountExpression(next);
    return {
      expression: next,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: false,
    };
  }

  if (key === '=') {
    if (!expr) {
      return { expression: '', numericAmount: '', rejected: false };
    }
    const evaluated = evaluateAmountExpression(expr);
    if (evaluated === null) {
      return {
        expression: expr,
        numericAmount: '',
        rejected: true,
      };
    }
    const clamped = evaluated <= 0 ? 0 : evaluated;
    const committed = clamped === 0 ? '' : String(clamped);
    return {
      expression: committed,
      numericAmount: formatNumericStorageAmount(clamped),
      rejected: false,
    };
  }

  if (isCalculatorOperator(key)) {
    if (!expr) {
      return { expression: '', numericAmount: '', rejected: true };
    }
    const lastChar = expr[expr.length - 1];
    if (isCalculatorOperator(lastChar)) {
      const replaced = `${expr.slice(0, -1)}${key}`;
      const evaluated = evaluateAmountExpression(replaced);
      return {
        expression: replaced,
        numericAmount: formatNumericStorageAmount(evaluated),
        rejected: false,
      };
    }
    const cleanExpr = lastChar === '.' ? expr.slice(0, -1) : expr;
    if (!cleanExpr) {
      return { expression: '', numericAmount: '', rejected: true };
    }
    const next = `${cleanExpr}${key}`;
    const evaluated = evaluateAmountExpression(next);
    return {
      expression: next,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: false,
    };
  }

  // Current active operand (after the last operator, or full expression)
  let lastOpIdx = -1;
  for (let i = expr.length - 1; i >= 0; i -= 1) {
    if (isCalculatorOperator(expr[i])) {
      lastOpIdx = i;
      break;
    }
  }
  const head = lastOpIdx === -1 ? '' : expr.slice(0, lastOpIdx + 1);
  const currentOperand = lastOpIdx === -1 ? expr : expr.slice(lastOpIdx + 1);

  if (key === '.') {
    if (currentOperand.includes('.')) {
      const evaluated = evaluateAmountExpression(expr);
      return {
        expression: expr,
        numericAmount: formatNumericStorageAmount(evaluated),
        rejected: true,
      };
    }
    const nextOperand = currentOperand.length === 0 ? '0.' : `${currentOperand}.`;
    const next = `${head}${nextOperand}`;
    const evaluated = evaluateAmountExpression(next);
    return {
      expression: next,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: false,
    };
  }

  // Digit '0'..'9'
  const dotIdx = currentOperand.indexOf('.');
  if (dotIdx !== -1) {
    const fracLen = currentOperand.length - dotIdx - 1;
    if (fracLen >= MAX_DECIMAL_DIGITS) {
      const evaluated = evaluateAmountExpression(expr);
      return {
        expression: expr,
        numericAmount: formatNumericStorageAmount(evaluated),
        rejected: true,
      };
    }
    const next = `${expr}${key}`;
    const evaluated = evaluateAmountExpression(next);
    return {
      expression: next,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: false,
    };
  }

  // Integer part
  if (currentOperand === '0') {
    if (key === '0') {
      const evaluated = evaluateAmountExpression(expr);
      return {
        expression: expr,
        numericAmount: formatNumericStorageAmount(evaluated),
        rejected: false,
      };
    }
    const next = `${head}${key}`;
    const evaluated = evaluateAmountExpression(next);
    return {
      expression: next,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: false,
    };
  }

  if (currentOperand.length >= MAX_INTEGER_DIGITS) {
    const evaluated = evaluateAmountExpression(expr);
    return {
      expression: expr,
      numericAmount: formatNumericStorageAmount(evaluated),
      rejected: true,
    };
  }

  const next = `${expr}${key}`;
  const evaluated = evaluateAmountExpression(next);
  return {
    expression: next,
    numericAmount: formatNumericStorageAmount(evaluated),
    rejected: false,
  };
}

function appendOperandTokens(
  tokens: RevolutDisplayToken[],
  rawOperand: string,
  prefix: string,
  tone: 'primary' | 'secondary',
): void {
  const dotIdx = rawOperand.indexOf('.');
  const rawInt = dotIdx === -1 ? rawOperand : rawOperand.slice(0, dotIdx);
  const rawFrac = dotIdx === -1 ? null : rawOperand.slice(dotIdx + 1);
  const normalizedInt = rawInt.replace(/^0+(?=\d)/, '') || '0';
  const intLen = normalizedInt.length;

  // Assign stable positional keys from the left for digits so typing appends at the right
  // without remounting previously typed digits, while commas get keyed by group index.
  for (let i = 0; i < intLen; i += 1) {
    const remainingFromRight = intLen - i;
    if (i > 0 && remainingFromRight % 3 === 0) {
      const groupIdx = remainingFromRight / 3;
      tokens.push({
        key: `${prefix}-comma-${groupIdx}`,
        char: ',',
        tone,
      });
    }
    tokens.push({
      key: `${prefix}-int-${i}`,
      char: normalizedInt[i],
      tone,
    });
  }

  if (rawFrac !== null) {
    tokens.push({
      key: `${prefix}-dot`,
      char: '.',
      tone,
    });
    for (let j = 0; j < rawFrac.length; j += 1) {
      tokens.push({
        key: `${prefix}-frac-${j}`,
        char: rawFrac[j],
        tone,
      });
    }
  }
}

export interface RevolutDisplayModel {
  tokens: RevolutDisplayToken[];
  isExpressionMode: boolean;
  isEmpty: boolean;
  totalCharCount: number;
}

/**
 * Builds stable-keyed character tokens for Revolut-style smooth animated display:
 * - Empty: `0 zł` (placeholder tone)
 * - Single number: `1,000.86 zł` (primary tone)
 * - Expression with operator & rhs: `1,000.80+10.84=` (secondary tone) + `1,011.64` (primary tone)
 * - Expression with trailing operator only: `1,000.80+` (primary + secondary operator)
 */
export function buildRevolutDisplayModel(
  expression: string,
  currencySymbol: string,
): RevolutDisplayModel {
  const parsed = parseExpression(expression);

  if (parsed.operands.length === 0) {
    const tokens: RevolutDisplayToken[] = [
      { key: 'placeholder-0', char: '0', tone: 'placeholder' },
    ];
    if (currencySymbol) {
      tokens.push({ key: 'currency-space', char: ' ', tone: 'placeholder' });
      tokens.push({
        key: 'currency-symbol',
        char: currencySymbol,
        tone: 'placeholder',
      });
    }
    return {
      tokens,
      isExpressionMode: false,
      isEmpty: true,
      totalCharCount: 1 + (currencySymbol ? currencySymbol.length + 1 : 0),
    };
  }

  const hasOps = parsed.operators.length > 0;
  const hasCompleteRhs = hasOps && !parsed.hasTrailingOperator && parsed.operands.length > 1;
  const evaluated = hasCompleteRhs ? evaluateAmountExpression(expression) : null;

  const tokens: RevolutDisplayToken[] = [];

  if (hasCompleteRhs && evaluated !== null) {
    // Revolut Image 2: `1,000.80+10.84=` in gray + `1,011.64` in bold primary
    for (let i = 0; i < parsed.operands.length; i += 1) {
      appendOperandTokens(tokens, parsed.operands[i], `op${i}`, 'secondary');
      if (i < parsed.operators.length) {
        tokens.push({
          key: `operator-${i}`,
          char: parsed.operators[i],
          tone: 'secondary',
        });
      }
    }
    tokens.push({ key: 'expr-eq', char: '=', tone: 'secondary' });

    const formattedResult = formatEvaluatedNumberForDisplay(evaluated);
    for (let i = 0; i < formattedResult.length; i += 1) {
      tokens.push({
        key: `res-${i}`,
        char: formattedResult[i],
        tone: 'primary',
      });
    }

    const totalCharCount = tokens.reduce((acc, t) => acc + t.char.length, 0);
    return {
      tokens,
      isExpressionMode: true,
      isEmpty: false,
      totalCharCount,
    };
  }

  // Single number OR expression with trailing operator (`1,000.80+`)
  for (let i = 0; i < parsed.operands.length; i += 1) {
    appendOperandTokens(
      tokens,
      parsed.operands[i],
      `op${i}`,
      hasOps ? 'secondary' : 'primary',
    );
    if (i < parsed.operators.length) {
      tokens.push({
        key: `operator-${i}`,
        char: parsed.operators[i],
        tone: 'secondary',
      });
    }
  }

  if (!hasOps && currencySymbol) {
    tokens.push({ key: 'currency-space', char: ' ', tone: 'primary' });
    tokens.push({
      key: 'currency-symbol',
      char: currencySymbol,
      tone: 'primary',
    });
  }

  const totalCharCount = tokens.reduce((acc, t) => acc + t.char.length, 0);
  return {
    tokens,
    isExpressionMode: hasOps,
    isEmpty: false,
    totalCharCount,
  };
}

/**
 * Computes the smooth target display scale factor so long amounts or calculator
 * expressions gracefully shrink to stay centered on a single line (Revolut style).
 */
export function computeDisplayScale(totalCharCount: number): number {
  if (totalCharCount <= 8) return 1;
  if (totalCharCount <= 11) return 0.88;
  if (totalCharCount <= 14) return 0.76;
  if (totalCharCount <= 18) return 0.64;
  if (totalCharCount <= 22) return 0.54;
  if (totalCharCount <= 28) return 0.44;
  if (totalCharCount <= 34) return 0.36;
  return 0.3;
}

