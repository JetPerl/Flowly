import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ConverterRateChartScreen } from '@/features/converter/ConverterRateChartScreen';

function pickParam(raw?: string | string[]): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

export default function ConverterChartRoute() {
  const params = useLocalSearchParams<{ from?: string; to?: string }>();
  return (
    <ConverterRateChartScreen
      initialFrom={pickParam(params.from)}
      initialTo={pickParam(params.to)}
    />
  );
}

