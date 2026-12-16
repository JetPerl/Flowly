import { create } from 'zustand';

export interface PickedAccount {
  id: number;
  name: string;
  currency?: string | null;
  icon?: string | null;
  color?: string | null;
  balance?: number | null;
}

export interface PickedCategory {
  id: number;
  name: string;
  icon?: string | null;
  color?: string | null;
  parentName?: string | null;
}

export interface PickedAppearance {
  icon?: string;
  color?: string;
}

export interface PickedParentCategory {
  id: number;
  name: string;
  icon?: string | null;
  color?: string | null;
}

type AccountCallback = (account: PickedAccount) => void;
type CategoryCallback = (category: PickedCategory) => void;
type AppearanceCallback = (appearance: PickedAppearance) => void;
type CurrencyCallback = (currencyCode: string) => void;
type ParentCategoryCallback = (parent: PickedParentCategory | null) => void;

export interface PickerSessionState {
  accountCallbacks: Record<string, AccountCallback>;
  categoryCallbacks: Record<string, CategoryCallback>;
  appearanceCallbacks: Record<string, AppearanceCallback>;
  currencyCallbacks: Record<string, CurrencyCallback>;
  parentCategoryCallbacks: Record<string, ParentCategoryCallback>;

  registerAccountPicker: (onSelect: AccountCallback) => string;
  resolveAccountPicker: (sessionId: string, account: PickedAccount) => boolean;
  cancelAccountPicker: (sessionId: string) => void;

  registerCategoryPicker: (onSelect: CategoryCallback) => string;
  resolveCategoryPicker: (sessionId: string, category: PickedCategory) => boolean;
  cancelCategoryPicker: (sessionId: string) => void;

  registerAppearancePicker: (onSelect: AppearanceCallback) => string;
  resolveAppearancePicker: (sessionId: string, appearance: PickedAppearance) => boolean;
  cancelAppearancePicker: (sessionId: string) => void;

  registerCurrencyPicker: (onSelect: CurrencyCallback) => string;
  resolveCurrencyPicker: (sessionId: string, currencyCode: string) => boolean;
  cancelCurrencyPicker: (sessionId: string) => void;

  registerParentCategoryPicker: (onSelect: ParentCategoryCallback) => string;
  resolveParentCategoryPicker: (
    sessionId: string,
    parent: PickedParentCategory | null,
  ) => boolean;
  cancelParentCategoryPicker: (sessionId: string) => void;

  clearAll: () => void;
}

let sessionSeq = 0;

function nextSessionId(
  prefix: 'acc' | 'cat' | 'apr' | 'cur' | 'pcat',
): string {
  sessionSeq += 1;
  return `${prefix}-${Date.now()}-${sessionSeq}`;
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

export const usePickerSessionStore = create<PickerSessionState>((set, get) => ({
  accountCallbacks: {},
  categoryCallbacks: {},
  appearanceCallbacks: {},
  currencyCallbacks: {},
  parentCategoryCallbacks: {},

  registerAccountPicker: onSelect => {
    const id = nextSessionId('acc');
    set(state => ({
      accountCallbacks: { ...state.accountCallbacks, [id]: onSelect },
    }));
    return id;
  },

  resolveAccountPicker: (sessionId, account) => {
    const cb = get().accountCallbacks[sessionId];
    if (!cb) return false;
    set(state => ({
      accountCallbacks: omitKey(state.accountCallbacks, sessionId),
    }));
    cb(account);
    return true;
  },

  cancelAccountPicker: sessionId => {
    if (!get().accountCallbacks[sessionId]) return;
    set(state => ({
      accountCallbacks: omitKey(state.accountCallbacks, sessionId),
    }));
  },

  registerCategoryPicker: onSelect => {
    const id = nextSessionId('cat');
    set(state => ({
      categoryCallbacks: { ...state.categoryCallbacks, [id]: onSelect },
    }));
    return id;
  },

  resolveCategoryPicker: (sessionId, category) => {
    const cb = get().categoryCallbacks[sessionId];
    if (!cb) return false;
    set(state => ({
      categoryCallbacks: omitKey(state.categoryCallbacks, sessionId),
    }));
    cb(category);
    return true;
  },

  cancelCategoryPicker: sessionId => {
    if (!get().categoryCallbacks[sessionId]) return;
    set(state => ({
      categoryCallbacks: omitKey(state.categoryCallbacks, sessionId),
    }));
  },

  registerAppearancePicker: onSelect => {
    const id = nextSessionId('apr');
    set(state => ({
      appearanceCallbacks: { ...state.appearanceCallbacks, [id]: onSelect },
    }));
    return id;
  },

  resolveAppearancePicker: (sessionId, appearance) => {
    const cb = get().appearanceCallbacks[sessionId];
    if (!cb) return false;
    set(state => ({
      appearanceCallbacks: omitKey(state.appearanceCallbacks, sessionId),
    }));
    cb(appearance);
    return true;
  },

  cancelAppearancePicker: sessionId => {
    if (!get().appearanceCallbacks[sessionId]) return;
    set(state => ({
      appearanceCallbacks: omitKey(state.appearanceCallbacks, sessionId),
    }));
  },

  registerCurrencyPicker: onSelect => {
    const id = nextSessionId('cur');
    set(state => ({
      currencyCallbacks: { ...state.currencyCallbacks, [id]: onSelect },
    }));
    return id;
  },

  resolveCurrencyPicker: (sessionId, currencyCode) => {
    const cb = get().currencyCallbacks[sessionId];
    if (!cb) return false;
    set(state => ({
      currencyCallbacks: omitKey(state.currencyCallbacks, sessionId),
    }));
    cb(currencyCode);
    return true;
  },

  cancelCurrencyPicker: sessionId => {
    if (!get().currencyCallbacks[sessionId]) return;
    set(state => ({
      currencyCallbacks: omitKey(state.currencyCallbacks, sessionId),
    }));
  },

  registerParentCategoryPicker: onSelect => {
    const id = nextSessionId('pcat');
    set(state => ({
      parentCategoryCallbacks: { ...state.parentCategoryCallbacks, [id]: onSelect },
    }));
    return id;
  },

  resolveParentCategoryPicker: (sessionId, parent) => {
    const cb = get().parentCategoryCallbacks[sessionId];
    if (!cb) return false;
    set(state => ({
      parentCategoryCallbacks: omitKey(state.parentCategoryCallbacks, sessionId),
    }));
    cb(parent);
    return true;
  },

  cancelParentCategoryPicker: sessionId => {
    if (!get().parentCategoryCallbacks[sessionId]) return;
    set(state => ({
      parentCategoryCallbacks: omitKey(state.parentCategoryCallbacks, sessionId),
    }));
  },

  clearAll: () =>
    set({
      accountCallbacks: {},
      categoryCallbacks: {},
      appearanceCallbacks: {},
      currencyCallbacks: {},
      parentCategoryCallbacks: {},
    }),
}));
