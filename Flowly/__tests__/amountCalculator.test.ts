import {
  applyCalculatorKey,
  buildRevolutDisplayModel,
  computeDisplayScale,
  evaluateAmountExpression,
  formatOperandForDisplay,
} from '@/features/transactions/domain/amountCalculator';

describe('amountCalculator (Revolut hero input & keypad)', () => {
  it('formats single operands with comma thousands and dot decimals while preserving trailing decimals', () => {
    expect(formatOperandForDisplay('1000.86')).toBe('1,000.86');
    expect(formatOperandForDisplay('1000.')).toBe('1,000.');
    expect(formatOperandForDisplay('1000.80')).toBe('1,000.80');
    expect(formatOperandForDisplay('1234567')).toBe('1,234,567');
  });

  it('evaluates expressions with standard operator precedence and 2-decimal precision', () => {
    expect(evaluateAmountExpression('1000.80+10.84')).toBe(1011.64);
    expect(evaluateAmountExpression('10+5×2')).toBe(20);
    expect(evaluateAmountExpression('100÷4-5')).toBe(20);
    expect(evaluateAmountExpression('0.1+0.2')).toBe(0.3);
    expect(evaluateAmountExpression('50÷0')).toBeNull();
  });

  it('builds Revolut inline expression tokens matching reference (gray expression + bold result)', () => {
    const empty = buildRevolutDisplayModel('', 'zł');
    expect(empty.isEmpty).toBe(true);
    expect(empty.tokens.map(t => t.char).join('')).toBe('0 zł');
    expect(empty.tokens.every(t => t.tone === 'placeholder')).toBe(true);

    const single = buildRevolutDisplayModel('1000.86', 'zł');
    expect(single.isExpressionMode).toBe(false);
    expect(single.tokens.map(t => t.char).join('')).toBe('1,000.86 zł');
    expect(single.tokens.every(t => t.tone === 'primary')).toBe(true);

    const expr = buildRevolutDisplayModel('1000.80+10.84', 'zł');
    expect(expr.isExpressionMode).toBe(true);
    expect(expr.tokens.map(t => t.char).join('')).toBe('1,000.80+10.84=1,011.64');
    const secondaryPart = expr.tokens
      .filter(t => t.tone === 'secondary')
      .map(t => t.char)
      .join('');
    const primaryPart = expr.tokens
      .filter(t => t.tone === 'primary')
      .map(t => t.char)
      .join('');
    expect(secondaryPart).toBe('1,000.80+10.84=');
    expect(primaryPart).toBe('1,011.64');
  });

  it('enforces max 2 decimals, operator replacement, equals commit, and clear', () => {
    let step = applyCalculatorKey('12.34', '5');
    expect(step.rejected).toBe(true);
    expect(step.expression).toBe('12.34');

    step = applyCalculatorKey('12.34', '+');
    expect(step.rejected).toBe(false);
    expect(step.expression).toBe('12.34+');

    step = applyCalculatorKey('12.34+', '×');
    expect(step.expression).toBe('12.34×');

    step = applyCalculatorKey('12.34+', '.');
    expect(step.expression).toBe('12.34+0.');

    step = applyCalculatorKey('1000.80+10.84', '=');
    expect(step.rejected).toBe(false);
    expect(step.expression).toBe('1011.64');
    expect(step.numericAmount).toBe('1011.64');

    step = applyCalculatorKey('1000.80+10.84', 'clear');
    expect(step.expression).toBe('');
    expect(step.numericAmount).toBe('');
  });

  it('clamps negative expression results to 0 both inline and on equals', () => {
    expect(evaluateAmountExpression('10-50')).toBe(0);
    expect(evaluateAmountExpression('4949484-848946496')).toBe(0);

    const model = buildRevolutDisplayModel('10-50', '€');
    expect(model.tokens.map(t => t.char).join('')).toBe('10-50=0');

    const committed = applyCalculatorKey('10-50', '=');
    expect(committed.rejected).toBe(false);
    expect(committed.expression).toBe('');
    expect(committed.numericAmount).toBe('');
  });

  it('scales display smoothly down as character count increases', () => {
    expect(computeDisplayScale(6)).toBe(1);
    expect(computeDisplayScale(11)).toBeLessThan(1);
    expect(computeDisplayScale(20)).toBeLessThan(computeDisplayScale(11));
    expect(computeDisplayScale(35)).toBeLessThan(computeDisplayScale(20));
  });
});

