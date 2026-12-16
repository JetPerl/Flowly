import type { AccountResponse } from '@/types/account';

export interface OperationsFilterSessionPayload {
  accounts: AccountResponse[];
  selectedAccountIds: number[] | null;
  onApply: (nextAccountIds: number[] | null) => void;
}

let currentSession: OperationsFilterSessionPayload | null = null;

export function setOperationsFilterSession(
  payload: OperationsFilterSessionPayload,
): void {
  currentSession = payload;
}

export function getOperationsFilterSession(): OperationsFilterSessionPayload | null {
  return currentSession;
}

export function clearOperationsFilterSession(): void {
  currentSession = null;
}

