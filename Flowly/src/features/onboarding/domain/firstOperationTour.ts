export type FirstOperationTourStep =
  | 'main-balance'
  | 'main-quick-actions'
  | 'main-operations'
  | 'main-create-operation'
  | 'tx-type'
  | 'tx-amount'
  | 'tx-details'
  | 'tx-actions'
  | 'tx-save';

export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TourSfSymbol =
  | 'creditcard.fill'
  | 'bolt.fill'
  | 'list.bullet.rectangle.portrait.fill'
  | 'plus.circle.fill'
  | 'arrow.left.arrow.right'
  | 'banknote.fill'
  | 'tag.fill'
  | 'square.grid.2x2.fill'
  | 'checkmark.circle.fill';

export type TourIoniconName =
  | 'wallet-outline'
  | 'flash-outline'
  | 'receipt-outline'
  | 'add-circle-outline'
  | 'swap-horizontal-outline'
  | 'cash-outline'
  | 'pricetag-outline'
  | 'grid-outline'
  | 'checkmark-circle-outline';

export interface TourStepMeta {
  step: FirstOperationTourStep;
  phase: 'main' | 'transaction';
  title: string;
  body: string;
  primaryLabel: string;
  sfSymbol: TourSfSymbol;
  ionicon: TourIoniconName;
  borderRadius: number;
  padding: number;
  preferredPlacement?: 'above' | 'below';
}

export const FIRST_OPERATION_TOUR_STEPS: Record<
  FirstOperationTourStep,
  TourStepMeta
> = {
  'main-balance': {
    step: 'main-balance',
    phase: 'main',
    title: 'Ваши счета и баланс',
    body: 'Свайпайте в стороны для переключения счетов, а свайпом от левого края открывайте профиль',
    primaryLabel: 'Далее',
    sfSymbol: 'creditcard.fill',
    ionicon: 'wallet-outline',
    borderRadius: 24,
    padding: 8,
    preferredPlacement: 'below',
  },
  'main-quick-actions': {
    step: 'main-quick-actions',
    phase: 'main',
    title: 'Быстрые действия',
    body: 'Здесь можно добавить пополнение, сделать перевод, открыть историю операций или изменить счёт',
    primaryLabel: 'Далее',
    sfSymbol: 'bolt.fill',
    ionicon: 'flash-outline',
    borderRadius: 24,
    padding: 6,
    preferredPlacement: 'below',
  },
  'main-operations': {
    step: 'main-operations',
    phase: 'main',
    title: 'Последние операции',
    body: 'Удерживайте операцию или блок, чтобы закрепить, дублировать, скрыть или настроить главный экран',
    primaryLabel: 'Далее',
    sfSymbol: 'list.bullet.rectangle.portrait.fill',
    ionicon: 'receipt-outline',
    borderRadius: 24,
    padding: 4,
    preferredPlacement: 'above',
  },
  'main-create-operation': {
    step: 'main-create-operation',
    phase: 'main',
    title: 'Создайте первую операцию',
    body: 'Нажмите «Пополнить» или кнопку ниже — мы подскажем, как заполнить первую запись',
    primaryLabel: 'Создать операцию',
    sfSymbol: 'plus.circle.fill',
    ionicon: 'add-circle-outline',
    borderRadius: 28,
    padding: 6,
    preferredPlacement: 'below',
  },
  'tx-type': {
    step: 'tx-type',
    phase: 'transaction',
    title: 'Выберите тип операции',
    body: 'Переключайтесь между расходом, доходом и переводом между своими счетами',
    primaryLabel: 'Далее',
    sfSymbol: 'arrow.left.arrow.right',
    ionicon: 'swap-horizontal-outline',
    borderRadius: 12,
    padding: 6,
    preferredPlacement: 'below',
  },
  'tx-amount': {
    step: 'tx-amount',
    phase: 'transaction',
    title: 'Укажите сумму и счёт',
    body: 'Нажмите на сумму, чтобы открыть калькулятор, или на счёт снизу для выбора другого счёта',
    primaryLabel: 'Далее',
    sfSymbol: 'banknote.fill',
    ionicon: 'cash-outline',
    borderRadius: 24,
    padding: 4,
    preferredPlacement: 'below',
  },
  'tx-details': {
    step: 'tx-details',
    phase: 'transaction',
    title: 'Выберите категорию и детали',
    body: 'Назначьте категорию, дату, метки или комментарий — они помогут в отчётах',
    primaryLabel: 'Далее',
    sfSymbol: 'tag.fill',
    ionicon: 'pricetag-outline',
    borderRadius: 24,
    padding: 4,
    preferredPlacement: 'above',
  },
  'tx-actions': {
    step: 'tx-actions',
    phase: 'transaction',
    title: 'Действия с операцией',
    body: 'Прикрепляйте фото чека, закрепляйте важные записи, а сохранённые операции можно дублировать или удалить',
    primaryLabel: 'Далее',
    sfSymbol: 'square.grid.2x2.fill',
    ionicon: 'grid-outline',
    borderRadius: 24,
    padding: 2,
    preferredPlacement: 'above',
  },
  'tx-save': {
    step: 'tx-save',
    phase: 'transaction',
    title: 'Сохраните операцию',
    body: 'Как только введёте сумму, кнопка станет активной — нажмите её для сохранения первой записи',
    primaryLabel: 'Понятно',
    sfSymbol: 'checkmark.circle.fill',
    ionicon: 'checkmark-circle-outline',
    borderRadius: 28,
    padding: 6,
    preferredPlacement: 'above',
  },
};

const ALL_ORDERED_STEPS: readonly FirstOperationTourStep[] = [
  'main-balance',
  'main-quick-actions',
  'main-operations',
  'main-create-operation',
  'tx-type',
  'tx-amount',
  'tx-details',
  'tx-actions',
  'tx-save',
];

export function getOrderedTourSteps(
  hasOperationsBlock: boolean,
): FirstOperationTourStep[] {
  if (hasOperationsBlock) {
    return [...ALL_ORDERED_STEPS];
  }
  return ALL_ORDERED_STEPS.filter(step => step !== 'main-operations');
}

export function getNextTourStep(
  current: FirstOperationTourStep,
  hasOperationsBlock: boolean,
): FirstOperationTourStep | null {
  const steps = getOrderedTourSteps(hasOperationsBlock);
  const idx = steps.indexOf(current);
  if (idx === -1 || idx >= steps.length - 1) return null;
  return steps[idx + 1];
}

export function getTourStepProgress(
  step: FirstOperationTourStep,
  hasOperationsBlock: boolean,
): { current: number; total: number } {
  const steps = getOrderedTourSteps(hasOperationsBlock);
  const idx = steps.indexOf(step);
  return {
    current: idx === -1 ? 1 : idx + 1,
    total: steps.length,
  };
}

export interface TooltipLayoutOptions {
  preferredPlacement?: 'above' | 'below';
  topInset?: number;
  bottomInset?: number;
  horizontalPadding?: number;
  estimatedHeight?: number;
  gap?: number;
}

export interface TooltipLayoutResult {
  placement: 'above' | 'below';
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  arrowLeft: number;
}

export function computeTooltipLayout(
  rect: SpotlightRect,
  container: { width: number; height: number },
  options: TooltipLayoutOptions = {},
): TooltipLayoutResult {
  const horizontalPadding = options.horizontalPadding ?? 16;
  const topInset = options.topInset ?? 12;
  const bottomInset = options.bottomInset ?? 16;
  const estimatedHeight = options.estimatedHeight ?? 172;
  const gap = options.gap ?? 14;
  const preferred = options.preferredPlacement ?? 'below';

  const maxCardWidth = Math.max(240, container.width - horizontalPadding * 2);
  const width = Math.min(360, maxCardWidth);
  const targetCenterX = rect.x + rect.width / 2;
  const rawLeft = targetCenterX - width / 2;
  const left = Math.max(
    horizontalPadding,
    Math.min(rawLeft, container.width - horizontalPadding - width),
  );

  const arrowMargin = 26;
  const arrowLeft = Math.max(
    arrowMargin,
    Math.min(targetCenterX - left, width - arrowMargin),
  );

  const spaceBelow = container.height - bottomInset - (rect.y + rect.height);
  const spaceAbove = rect.y - topInset;

  let placement: 'above' | 'below' = preferred;
  if (preferred === 'below' && spaceBelow < estimatedHeight + gap && spaceAbove > spaceBelow) {
    placement = 'above';
  } else if (preferred === 'above' && spaceAbove < estimatedHeight + gap && spaceBelow > spaceAbove) {
    placement = 'below';
  }

  if (placement === 'above') {
    const rawBottom = container.height - rect.y + gap;
    const maxBottom = Math.max(bottomInset, container.height - topInset - estimatedHeight);
    return {
      placement: 'above',
      bottom: Math.max(bottomInset, Math.min(rawBottom, maxBottom)),
      left,
      width,
      arrowLeft,
    };
  }

  const rawTop = rect.y + rect.height + gap;
  const maxTop = Math.max(topInset, container.height - bottomInset - estimatedHeight);
  return {
    placement: 'below',
    top: Math.max(topInset, Math.min(rawTop, maxTop)),
    left,
    width,
    arrowLeft,
  };
}

