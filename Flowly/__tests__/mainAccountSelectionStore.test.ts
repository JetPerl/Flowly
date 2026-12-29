import {
  formatAccountsCountLabel,
  useMainAccountSelectionStore,
} from '@/shared/navigation/mainAccountSelectionStore';

describe('mainAccountSelectionStore', () => {
  beforeEach(() => {
    useMainAccountSelectionStore.setState({
      activeAccountId: null,
      pendingSelection: null,
    });
  });

  describe('formatAccountsCountLabel', () => {
    it('formats Russian declensions accurately', () => {
      expect(formatAccountsCountLabel(0)).toBe('0 счетов');
      expect(formatAccountsCountLabel(1)).toBe('1 счёт');
      expect(formatAccountsCountLabel(2)).toBe('2 счёта');
      expect(formatAccountsCountLabel(4)).toBe('4 счёта');
      expect(formatAccountsCountLabel(5)).toBe('5 счетов');
      expect(formatAccountsCountLabel(11)).toBe('11 счетов');
      expect(formatAccountsCountLabel(12)).toBe('12 счетов');
      expect(formatAccountsCountLabel(14)).toBe('14 счетов');
      expect(formatAccountsCountLabel(21)).toBe('21 счёт');
      expect(formatAccountsCountLabel(22)).toBe('22 счёта');
      expect(formatAccountsCountLabel(25)).toBe('25 счетов');
    });
  });

  describe('useMainAccountSelectionStore', () => {
    it('syncs activeAccountId without creating a pending selection', () => {
      useMainAccountSelectionStore.getState().setActiveAccountId(42);
      const state = useMainAccountSelectionStore.getState();
      expect(state.activeAccountId).toBe(42);
      expect(state.pendingSelection).toBeNull();
    });

    it('increments seq on each requestSelectAccount and clears pending selection', () => {
      const store = useMainAccountSelectionStore.getState();
      store.requestSelectAccount(7);
      const first = useMainAccountSelectionStore.getState();
      expect(first.activeAccountId).toBe(7);
      expect(first.pendingSelection?.accountId).toBe(7);
      const firstSeq = first.pendingSelection?.seq ?? 0;
      expect(firstSeq).toBeGreaterThan(0);

      store.requestSelectAccount(null);
      const second = useMainAccountSelectionStore.getState();
      expect(second.activeAccountId).toBeNull();
      expect(second.pendingSelection?.accountId).toBeNull();
      expect(second.pendingSelection?.seq).toBeGreaterThan(firstSeq);

      store.clearPendingSelection();
      expect(useMainAccountSelectionStore.getState().pendingSelection).toBeNull();
      expect(useMainAccountSelectionStore.getState().activeAccountId).toBeNull();
    });
  });
});

