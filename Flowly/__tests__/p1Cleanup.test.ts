jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearCurrencyFavorites,
  CURRENCY_FAVORITES_STORAGE_KEY,
} from '../src/currency/currencyStorage';
import {
  CONVERTER_STORAGE_KEY,
  useConverterStore,
} from '../src/features/converter/converterStore';

describe('P1 logout cleanup helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useConverterStore.setState({
      currencies: ['BYN', 'USD', 'EUR'],
      hydrated: true,
      lastAddedCurrency: 'EUR',
    });
  });

  it('resets converter store state and removes persisted currencies', async () => {
    await useConverterStore.getState().reset();

    expect(useConverterStore.getState()).toMatchObject({
      currencies: [],
      hydrated: false,
      lastAddedCurrency: null,
    });
    expect(AsyncStorage.removeItem).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(CONVERTER_STORAGE_KEY);
  });

  it('removes persisted currency favorites from AsyncStorage', async () => {
    await clearCurrencyFavorites();

    expect(AsyncStorage.removeItem).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      CURRENCY_FAVORITES_STORAGE_KEY,
    );
  });
});
