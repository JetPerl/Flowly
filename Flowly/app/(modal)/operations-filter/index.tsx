import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import {
  OperationsFilterContent,
  clearOperationsFilterSession,
  getOperationsFilterSession,
} from '@/features/operations';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function OperationsFilterScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  const [session] = useState(() => getOperationsFilterSession());
  const accounts = useMemo(() => session?.accounts ?? [], [session]);
  const allAccountIds = useMemo(
    () => accounts.map(acc => acc.id),
    [accounts],
  );

  const [draftIds, setDraftIds] = useState<Set<number>>(() => {
    if (session?.selectedAccountIds && session.selectedAccountIds.length > 0) {
      return new Set(session.selectedAccountIds);
    }
    return new Set(allAccountIds);
  });

  useEffect(() => {
    return () => {
      clearOperationsFilterSession();
    };
  }, []);

  const handleToggleAccount = useCallback((id: number) => {
    setDraftIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const areAllSelected =
    allAccountIds.length > 0 && draftIds.size >= allAccountIds.length;

  const handleToggleAllOrReset = useCallback(() => {
    if (areAllSelected) {
      setDraftIds(
        allAccountIds.length > 0 ? new Set([allAccountIds[0]]) : new Set(),
      );
    } else {
      setDraftIds(new Set(allAccountIds));
    }
  }, [allAccountIds, areAllSelected]);

  const handleApply = useCallback(() => {
    if (session?.onApply) {
      if (draftIds.size === 0 || draftIds.size >= allAccountIds.length) {
        session.onApply(null);
      } else {
        session.onApply(Array.from(draftIds));
      }
    }
    router.back();
  }, [allAccountIds.length, draftIds, router, session]);

  const accentBlue = colors.isDark ? '#60A5FA' : '#2563EB';

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
        onReset: handleToggleAllOrReset,
        resetLabel: areAllSelected ? 'Сбросить' : 'Выбрать все',
        resetTintColor: accentBlue,
      }),
    [accentBlue, areAllSelected, colors.textMain, handleToggleAllOrReset, router],
  );

  return (
    <>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Фильтры',
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          contentStyle: { backgroundColor: modalPalette.background },
          ...headerButtons,
        }}
      />
      <OperationsFilterContent
        accounts={accounts}
        draftIds={draftIds}
        onToggleAccount={handleToggleAccount}
        onApply={handleApply}
        useAutomaticContentInset
      />
    </>
  );
}

