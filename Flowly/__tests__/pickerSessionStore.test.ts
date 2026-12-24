import { usePickerSessionStore } from '@/features/pickers';

describe('features/pickers/pickerSessionStore', () => {
  beforeEach(() => {
    usePickerSessionStore.getState().clearAll();
  });

  it('registers and resolves an account picker callback once', () => {
    const onSelect = jest.fn();
    const sessionId = usePickerSessionStore.getState().registerAccountPicker(onSelect);

    const payload = { id: 12, name: 'Основная карта', currency: 'BYN' };
    expect(usePickerSessionStore.getState().resolveAccountPicker(sessionId, payload)).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(payload);

    // Single-shot: second resolution is a no-op
    expect(usePickerSessionStore.getState().resolveAccountPicker(sessionId, payload)).toBe(false);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('cancels an unresolved account picker session cleanly', () => {
    const onSelect = jest.fn();
    const sessionId = usePickerSessionStore.getState().registerAccountPicker(onSelect);
    usePickerSessionStore.getState().cancelAccountPicker(sessionId);

    expect(
      usePickerSessionStore
        .getState()
        .resolveAccountPicker(sessionId, { id: 1, name: 'Cash' }),
    ).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('registers, resolves, and cancels category picker sessions independently', () => {
    const onCatA = jest.fn();
    const onCatB = jest.fn();
    const idA = usePickerSessionStore.getState().registerCategoryPicker(onCatA);
    const idB = usePickerSessionStore.getState().registerCategoryPicker(onCatB);

    usePickerSessionStore.getState().cancelCategoryPicker(idA);
    expect(
      usePickerSessionStore.getState().resolveCategoryPicker(idB, { id: 5, name: 'Еда' }),
    ).toBe(true);

    expect(onCatA).not.toHaveBeenCalled();
    expect(onCatB).toHaveBeenCalledWith({ id: 5, name: 'Еда' });
  });

  it('resolves appearance, currency, and parentCategory picker sessions once', () => {
    const onAppearance = jest.fn();
    const aprId = usePickerSessionStore.getState().registerAppearancePicker(onAppearance);
    expect(
      usePickerSessionStore
        .getState()
        .resolveAppearancePicker(aprId, { icon: 'coffee', color: '#9A6D48' }),
    ).toBe(true);
    expect(onAppearance).toHaveBeenCalledWith({ icon: 'coffee', color: '#9A6D48' });
    expect(
      usePickerSessionStore
        .getState()
        .resolveAppearancePicker(aprId, { icon: 'food' }),
    ).toBe(false);

    const onCurrency = jest.fn();
    const curId = usePickerSessionStore.getState().registerCurrencyPicker(onCurrency);
    expect(usePickerSessionStore.getState().resolveCurrencyPicker(curId, 'USD')).toBe(true);
    expect(onCurrency).toHaveBeenCalledWith('USD');

    const onParent = jest.fn();
    const pcatId = usePickerSessionStore.getState().registerParentCategoryPicker(onParent);
    expect(usePickerSessionStore.getState().resolveParentCategoryPicker(pcatId, null)).toBe(true);
    expect(onParent).toHaveBeenCalledWith(null);
  });

  it('registers, resolves once (including 0 and decimals), and cancels balance picker sessions', () => {
    const onBalanceZero = jest.fn();
    const zeroId = usePickerSessionStore.getState().registerBalancePicker(onBalanceZero);
    expect(usePickerSessionStore.getState().resolveBalancePicker(zeroId, 0)).toBe(true);
    expect(onBalanceZero).toHaveBeenCalledTimes(1);
    expect(onBalanceZero).toHaveBeenCalledWith(0);
    expect(usePickerSessionStore.getState().resolveBalancePicker(zeroId, 123.45)).toBe(false);
    expect(onBalanceZero).toHaveBeenCalledTimes(1);

    const onBalanceDecimal = jest.fn();
    const decId = usePickerSessionStore.getState().registerBalancePicker(onBalanceDecimal);
    expect(usePickerSessionStore.getState().resolveBalancePicker(decId, -125.75)).toBe(true);
    expect(onBalanceDecimal).toHaveBeenCalledWith(-125.75);

    const onBalanceCancel = jest.fn();
    const cancelId = usePickerSessionStore.getState().registerBalancePicker(onBalanceCancel);
    usePickerSessionStore.getState().cancelBalancePicker(cancelId);
    expect(usePickerSessionStore.getState().resolveBalancePicker(cancelId, 50)).toBe(false);
    expect(onBalanceCancel).not.toHaveBeenCalled();
  });
});

