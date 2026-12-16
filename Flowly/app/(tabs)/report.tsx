import React from 'react';
import { usePagePalette } from '@/shared/theme';
import { EmptyState, ScreenContainer } from '@/shared/ui';

export default function ReportScreen() {
  const pagePalette = usePagePalette();

  return (
    <ScreenContainer backgroundColor={pagePalette.background}>
      <EmptyState
        icon="pie-chart-outline"
        title="Отчёты скоро появятся"
        subtitle="Здесь будет аналитика доходов и расходов по категориям и счетам."
      />
    </ScreenContainer>
  );
}
