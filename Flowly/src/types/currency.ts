export interface CurrencyCatalogItem {
  code: string;
  name: string;
  symbol: string;
  decimalDigits: number;
  countryCode: string | null;
  flagEmoji: string | null;
  sortOrder: number;
  rateToByn: number | null;
  hasRate: boolean;
}

export interface CurrencyListResponse {
  currencies: string[];
}

