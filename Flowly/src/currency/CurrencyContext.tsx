import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/auth/AuthContext';

type MainCurrencyContext = {
  mainCurrency: string;
  setMainCurrency: (code: string) => void;
};

const Context = createContext<MainCurrencyContext | undefined>(undefined);
const DEFAULT_MAIN_CURRENCY = 'BYN';

export const MainCurrencyProvider = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated, updateBaseCurrency } = useAuth();
  const [optimisticCurrency, setOptimisticCurrency] = useState<string | null>(null);

  const serverCurrency = user?.baseCurrency?.trim().toUpperCase() || null;

  useEffect(() => {
    if (!isAuthenticated) {
      setOptimisticCurrency(null);
      return;
    }
    if (serverCurrency && optimisticCurrency === serverCurrency) {
      setOptimisticCurrency(null);
    }
  }, [isAuthenticated, optimisticCurrency, serverCurrency]);

  const setMainCurrency = useCallback(
    (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) return;

      setOptimisticCurrency(normalized);

      if (!isAuthenticated) return;

      updateBaseCurrency(normalized)
        .then(() => {
          setOptimisticCurrency(null);
        })
        .catch(err => {
          console.warn('Не удалось обновить основную валюту', err);
          setOptimisticCurrency(null);
        });
    },
    [isAuthenticated, updateBaseCurrency],
  );

  const mainCurrency = optimisticCurrency || serverCurrency || DEFAULT_MAIN_CURRENCY;

  const value = useMemo(
    () => ({
      mainCurrency,
      setMainCurrency,
    }),
    [mainCurrency, setMainCurrency],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
};

export const useMainCurrency = (): MainCurrencyContext => {
  const ctx = useContext(Context);
  if (!ctx) {
    throw new Error('useMainCurrency must be used within MainCurrencyProvider');
  }
  return ctx;
};
