export type LocationSearchResult = {
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
};

export interface PlacemarkLike {
  name?: string | null;
  street?: string | null;
  streetNumber?: string | null;
  city?: string | null;
  subregion?: string | null;
  region?: string | null;
  country?: string | null;
}

export interface FormattedAddress {
  title: string;
  subtitle: string;
  fullLabel: string;
}

export const formatAddressLabel = (title: string, subtitle?: string): string =>
  subtitle ? `${title}, ${subtitle}` : title;

export const parseNominatimItems = (
  data: unknown,
  fallbackTitle: string,
): LocationSearchResult[] => {
  if (!Array.isArray(data)) return [];
  const results: LocationSearchResult[] = [];
  for (const raw of data) {
    const item = raw as Record<string, unknown> | null;
    if (!item) continue;
    const latNum = Number(item.lat);
    const lngNum = Number(item.lon);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) continue;
    const display = typeof item.display_name === 'string' ? item.display_name : '';
    const [firstLine, ...rest] = display
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const nameStr = typeof item.name === 'string' ? item.name.trim() : '';
    const title = nameStr || firstLine || fallbackTitle;
    const subtitle = rest.join(', ');
    results.push({
      title,
      subtitle,
      lat: latNum,
      lng: lngNum,
    });
  }
  return results;
};

export const formatPlacemarkAddress = (
  placemark: PlacemarkLike | null | undefined,
): FormattedAddress | null => {
  if (!placemark) return null;
  const street = placemark.street?.trim() || '';
  const streetNumber = placemark.streetNumber?.trim() || '';
  const streetLine = [street, streetNumber].filter(Boolean).join(', ');
  const name = placemark.name?.trim() || '';
  const city = placemark.city?.trim() || placemark.subregion?.trim() || '';
  const region = placemark.region?.trim() || '';
  const country = placemark.country?.trim() || '';

  const title = streetLine || name || city || region || country;
  if (!title) return null;

  const subtitleParts = [
    city && city !== title ? city : '',
    region && region !== title && region !== city ? region : '',
    country && country !== title ? country : '',
  ].filter(Boolean);
  const subtitle = subtitleParts.join(', ');

  return {
    title,
    subtitle,
    fullLabel: formatAddressLabel(title, subtitle),
  };
};

export const buildSearchCacheKey = (
  query: string,
  region?: { latitude: number; longitude: number },
): string => {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!region) return normalized;
  const latBucket = region.latitude.toFixed(1);
  const lngBucket = region.longitude.toFixed(1);
  return `${normalized}|${latBucket},${lngBucket}`;
};

