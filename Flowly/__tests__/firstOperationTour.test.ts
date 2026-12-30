import {
  FIRST_OPERATION_TOUR_STEPS,
  computeTooltipLayout,
  getNextTourStep,
  getOrderedTourSteps,
  getTourStepProgress,
} from '@/features/onboarding/domain/firstOperationTour';
import { useFirstOperationTourStore } from '@/features/onboarding/store/firstOperationTourStore';

describe('firstOperationTour', () => {
  beforeEach(() => {
    useFirstOperationTourStore.setState({
      activeStep: null,
      hasOperationsBlock: true,
    });
  });

  describe('step ordering and progress', () => {
    it('includes main-operations when operations block is visible', () => {
      const steps = getOrderedTourSteps(true);
      expect(steps).toHaveLength(9);
      expect(steps).toContain('main-operations');
      expect(steps).toContain('tx-actions');
      expect(getNextTourStep('main-quick-actions', true)).toBe(
        'main-operations',
      );
      expect(getNextTourStep('main-operations', true)).toBe(
        'main-create-operation',
      );
      expect(getNextTourStep('tx-details', true)).toBe('tx-actions');
      expect(getNextTourStep('tx-actions', true)).toBe('tx-save');
      expect(getTourStepProgress('tx-save', true)).toEqual({
        current: 9,
        total: 9,
      });
    });

    it('skips main-operations when operations block is hidden', () => {
      const steps = getOrderedTourSteps(false);
      expect(steps).toHaveLength(8);
      expect(steps).not.toContain('main-operations');
      expect(getNextTourStep('main-quick-actions', false)).toBe(
        'main-create-operation',
      );
      expect(getTourStepProgress('tx-save', false)).toEqual({
        current: 8,
        total: 8,
      });
    });

    it('returns null after the final step', () => {
      expect(getNextTourStep('tx-save', true)).toBeNull();
    });
  });

  describe('copy hygiene', () => {
    it('has no trailing periods on step titles or bodies', () => {
      for (const meta of Object.values(FIRST_OPERATION_TOUR_STEPS)) {
        expect(meta.title.endsWith('.')).toBe(false);
        expect(meta.body.endsWith('.')).toBe(false);
      }
    });

    it('provides non-empty native icon specs for every step', () => {
      for (const meta of Object.values(FIRST_OPERATION_TOUR_STEPS)) {
        expect(meta.sfSymbol.length).toBeGreaterThan(0);
        expect(meta.ionicon.length).toBeGreaterThan(0);
      }
    });

    it('describes account picker below the amount rather than on the left', () => {
      expect(FIRST_OPERATION_TOUR_STEPS['tx-amount'].body).toContain('снизу');
      expect(FIRST_OPERATION_TOUR_STEPS['tx-amount'].body).not.toContain(
        'слева',
      );
    });
  });

  describe('computeTooltipLayout', () => {
    const container = { width: 390, height: 844 };

    it('places tooltip below target when there is enough space', () => {
      const layout = computeTooltipLayout(
        { x: 20, y: 100, width: 350, height: 80 },
        container,
        { preferredPlacement: 'below' },
      );
      expect(layout.placement).toBe('below');
      expect(layout.top).toBe(194);
      expect(layout.width).toBe(358);
      expect(layout.left).toBe(16);
    });

    it('flips tooltip above target near bottom edge', () => {
      const layout = computeTooltipLayout(
        { x: 20, y: 740, width: 350, height: 54 },
        container,
        { preferredPlacement: 'below', bottomInset: 24 },
      );
      expect(layout.placement).toBe('above');
      expect(layout.bottom).toBe(118);
    });

    it('clamps horizontal position and arrow inside bounds', () => {
      const layout = computeTooltipLayout(
        { x: 0, y: 200, width: 40, height: 40 },
        container,
        { horizontalPadding: 16 },
      );
      expect(layout.left).toBe(16);
      expect(layout.arrowLeft).toBeGreaterThanOrEqual(26);
    });
  });

  describe('useFirstOperationTourStore', () => {
    it('walks through start -> advance -> transaction phase -> complete', () => {
      const store = useFirstOperationTourStore.getState();
      store.startTour();
      expect(useFirstOperationTourStore.getState().activeStep).toBe(
        'main-balance',
      );

      store.advanceStep();
      expect(useFirstOperationTourStore.getState().activeStep).toBe(
        'main-quick-actions',
      );

      store.setHasOperationsBlock(false);
      store.advanceStep();
      expect(useFirstOperationTourStore.getState().activeStep).toBe(
        'main-create-operation',
      );

      store.enterTransactionPhase();
      expect(useFirstOperationTourStore.getState().activeStep).toBe('tx-type');

      store.advanceStep();
      expect(useFirstOperationTourStore.getState().activeStep).toBe(
        'tx-amount',
      );

      store.completeTour();
      expect(useFirstOperationTourStore.getState().activeStep).toBeNull();
    });

    it('dismissTour clears active step', () => {
      const store = useFirstOperationTourStore.getState();
      store.startTour();
      store.dismissTour();
      expect(useFirstOperationTourStore.getState().activeStep).toBeNull();
    });
  });
});

