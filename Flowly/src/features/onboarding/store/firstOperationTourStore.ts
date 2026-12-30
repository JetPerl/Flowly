import { create } from 'zustand';
import {
  getNextTourStep,
  type FirstOperationTourStep,
} from '../domain/firstOperationTour';

interface FirstOperationTourState {
  activeStep: FirstOperationTourStep | null;
  hasOperationsBlock: boolean;
  startTour: () => void;
  setHasOperationsBlock: (has: boolean) => void;
  advanceStep: () => void;
  enterTransactionPhase: () => void;
  completeTour: () => void;
  dismissTour: () => void;
}

export const useFirstOperationTourStore = create<FirstOperationTourState>(
  (set, get) => ({
    activeStep: null,
    hasOperationsBlock: true,

    startTour: () => set({ activeStep: 'main-balance' }),

    setHasOperationsBlock: has => set({ hasOperationsBlock: has }),

    advanceStep: () => {
      const { activeStep, hasOperationsBlock } = get();
      if (!activeStep) return;
      const next = getNextTourStep(activeStep, hasOperationsBlock);
      set({ activeStep: next });
    },

    enterTransactionPhase: () => set({ activeStep: 'tx-type' }),

    completeTour: () => set({ activeStep: null }),

    dismissTour: () => set({ activeStep: null }),
  }),
);

