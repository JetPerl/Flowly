import React, { useCallback, useEffect, useMemo } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import CurrencyListScreen from '@/CurrencyListScreen';
import { useConverterStore } from '@/features/converter';
import { usePickerSessionStore } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function RootCurrencyPickerModal() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const modalPalette = useModalPalette();

  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const selectedCurrency =
    typeof params.selected === 'string' && params.selected.trim()
      ? params.selected.trim().toUpperCase()
      : 'BYN';
  const returnTo =
    typeof params.returnTo === 'string' ? params.returnTo : undefined;

  const converterCurrencies = useConverterStore(s => s.currencies);
  const resolveCurrencyPicker = usePickerSessionStore(
    s => s.resolveCurrencyPicker,
  );
  const cancelCurrencyPicker = usePickerSessionStore(
    s => s.cancelCurrencyPicker,
  );

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelCurrencyPicker(sessionId);
    };
  }, [cancelCurrencyPicker, sessionId]);

  const handleClose = useCallback(() => {
    if (returnTo === '/converter') {
      router.dismissTo('/converter');
      return;
    }
    router.back();
  }, [returnTo, router]);

  const handleSelectCurrency = useCallback(
    (code: string) => {
      if (sessionId) {
        resolveCurrencyPicker(sessionId, code.toUpperCase());
      }
      handleClose();
    },
    [handleClose, resolveCurrencyPicker, sessionId],
  );

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: handleClose,
      }),
    [handleClose, modalPalette.textPrimary],
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Валюта',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          ...headerButtons,
        }}
      />
      <CurrencyListScreen
        selectedCurrency={selectedCurrency}
        excludeCurrencies={
          returnTo === '/converter' ? converterCurrencies : undefined
        }
        onSelectCurrency={handleSelectCurrency}
        variant="modal"
      />
    </>
  );
}
