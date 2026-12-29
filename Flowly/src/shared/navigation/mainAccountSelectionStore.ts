import { create } from 'zustand';

export interface PendingMainAccountSelection {
  accountId: number | null;
  seq: number;
}

interface MainAccountSelectionState {
  activeAccountId: number | null;
  pendingSelection: PendingMainAccountSelection | null;
  setActiveAccountId: (accountId: number | null) => void;
  requestSelectAccount: (accountId: number | null) => void;
  clearPendingSelection: () => void;
}

let selectionSeq = 0;

export function formatAccountsCountLabel(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;

  if (mod100 >= 11 && mod100 <= 14) {
    return `${abs} счетов`;
  }
  if (mod10 === 1) {
    return `${abs} счёт`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${abs} счёта`;
  }
  return `${abs} счетов`;
}

export const useMainAccountSelectionStore = create<MainAccountSelectionState>(
  set => ({
    activeAccountId: null,
    pendingSelection: null,
    setActiveAccountId: accountId => set({ activeAccountId: accountId }),
    requestSelectAccount: accountId => {
      selectionSeq += 1;
      set({
        activeAccountId: accountId,
        pendingSelection: { accountId, seq: selectionSeq },
      });
    },
    clearPendingSelection: () => set({ pendingSelection: null }),
  }),
);

