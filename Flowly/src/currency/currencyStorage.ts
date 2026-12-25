import AsyncStorage from '@react-native-async-storage/async-storage';

export const CURRENCY_FAVORITES_STORAGE_KEY = 'flowly:currencyFavorites';

export async function clearCurrencyFavorites(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CURRENCY_FAVORITES_STORAGE_KEY);
  } catch (err) {
    console.warn('Не удалось очистить избранные валюты', err);
  }
}

