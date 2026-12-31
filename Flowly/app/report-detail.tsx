import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ReportDetailScreen, type ReportMetric } from '@/features/reports';

function resolveMetric(raw?: string | string[]): ReportMetric {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (
    val === 'income' ||
    val === 'cashflow' ||
    val === 'balance' ||
    val === 'currencies'
  ) {
    return val;
  }
  return 'expense';
}

export default function RootReportDetailRoute() {
  const params = useLocalSearchParams<{ metric?: string }>();
  return (
    <ReportDetailScreen
      metric={resolveMetric(params.metric)}
      periodPathname="/report-period"
    />
  );
}

