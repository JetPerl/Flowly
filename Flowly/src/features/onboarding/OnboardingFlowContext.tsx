import React, {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { useAuth } from '@/auth/AuthContext';
import { useMainCurrency } from '@/currency/CurrencyContext';

export interface OnboardingFlowContextValue {
  fullName: string;
  setFullName: (value: string) => void;
  savedNameRef: MutableRefObject<string>;
  selectedCurrency: string;
  setSelectedCurrency: (code: string) => void;
  createdAccountInSession: boolean;
  setCreatedAccountInSession: (created: boolean) => void;
  submitting: boolean;
  setSubmitting: (submitting: boolean) => void;
}

const OnboardingFlowContext = createContext<
  OnboardingFlowContextValue | undefined
>(undefined);

export function OnboardingFlowProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { mainCurrency } = useMainCurrency();

  const [fullName, setFullName] = useState(() => user?.fullName?.trim() || '');
  const savedNameRef = useRef(user?.fullName?.trim() || '');
  const [selectedCurrency, setSelectedCurrency] = useState(() =>
    (user?.baseCurrency || mainCurrency || 'BYN').trim().toUpperCase(),
  );
  const [createdAccountInSession, setCreatedAccountInSession] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const value = useMemo<OnboardingFlowContextValue>(
    () => ({
      fullName,
      setFullName,
      savedNameRef,
      selectedCurrency,
      setSelectedCurrency,
      createdAccountInSession,
      setCreatedAccountInSession,
      submitting,
      setSubmitting,
    }),
    [createdAccountInSession, fullName, selectedCurrency, submitting],
  );

  return (
    <OnboardingFlowContext.Provider value={value}>
      {children}
    </OnboardingFlowContext.Provider>
  );
}

export function useOnboardingFlow(): OnboardingFlowContextValue {
  const ctx = useContext(OnboardingFlowContext);
  if (!ctx) {
    throw new Error(
      'useOnboardingFlow must be used within OnboardingFlowProvider',
    );
  }
  return ctx;
}

