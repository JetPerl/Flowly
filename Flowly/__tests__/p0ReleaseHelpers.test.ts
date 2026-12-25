import {
  buildSearchCacheKey,
  formatAddressLabel,
  formatPlacemarkAddress,
  parseNominatimItems,
} from '../src/location/geocodingHelpers';
import {
  getAppVersionLabel,
  LEGAL_DOCUMENTS,
  resolveLegalDocument,
  splitDocumentIntoPages,
} from '../src/shared/legal/legalDocuments';

describe('geocodingHelpers', () => {
  it('formats full address labels cleanly', () => {
    expect(formatAddressLabel('Кафе', 'Минск, Беларусь')).toBe(
      'Кафе, Минск, Беларусь',
    );
    expect(formatAddressLabel('Кафе')).toBe('Кафе');
  });

  it('parses valid nominatim items and filters invalid coordinates', () => {
    const parsed = parseNominatimItems(
      [
        {
          name: 'Кофейня',
          display_name: 'Кофейня, проспект Независимости, Минск',
          lat: '53.9023',
          lon: '27.5619',
        },
        {
          name: 'Без координат',
          lat: 'not-a-number',
          lon: '27.5',
        },
      ],
      'Fallback',
    );

    expect(parsed).toEqual([
      {
        title: 'Кофейня',
        subtitle: 'проспект Независимости, Минск',
        lat: 53.9023,
        lng: 27.5619,
      },
    ]);
  });

  it('returns empty array for non-array nominatim responses', () => {
    expect(parseNominatimItems(null, 'Fallback')).toEqual([]);
    expect(parseNominatimItems({}, 'Fallback')).toEqual([]);
  });

  it('formats native placemarks with deduplicated subtitle parts', () => {
    const formatted = formatPlacemarkAddress({
      street: 'ул. Ленина',
      streetNumber: '10',
      city: 'Минск',
      region: 'Минск',
      country: 'Беларусь',
    });

    expect(formatted).toEqual({
      title: 'ул. Ленина, 10',
      subtitle: 'Минск, Беларусь',
      fullLabel: 'ул. Ленина, 10, Минск, Беларусь',
    });
    expect(formatPlacemarkAddress({})).toBeNull();
  });

  it('normalizes search cache keys with region buckets', () => {
    expect(
      buildSearchCacheKey('  Кафе   Минск ', {
        latitude: 53.9023,
        longitude: 27.5619,
      }),
    ).toBe('кафе минск|53.9,27.6');
    expect(buildSearchCacheKey('  Test ')).toBe('test');
  });
});

describe('legalDocuments', () => {
  it('contains rich blocks, tables, summary bullets, and reference PDF filenames for both privacy and terms', () => {
    expect(LEGAL_DOCUMENTS.privacy.fileName).toBe(
      'Политика конфиденциальности.pdf',
    );
    expect(LEGAL_DOCUMENTS.terms.fileName).toBe('Условия использования.pdf');

    for (const key of ['privacy', 'terms'] as const) {
      const doc = LEGAL_DOCUMENTS[key];
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.fileName.endsWith('.pdf')).toBe(true);
      expect(doc.fallbackFileName.endsWith('.pdf')).toBe(true);
      expect(doc.assetFileName.endsWith('.pdf')).toBe(true);
      expect(doc.effectiveDate.length).toBeGreaterThan(0);
      expect(doc.summaryHeading.length).toBeGreaterThan(0);
      expect(doc.summaryBullets.length).toBeGreaterThanOrEqual(5);
      for (const bullet of doc.summaryBullets) {
        expect(bullet.label.length).toBeGreaterThan(0);
        expect(bullet.text.length).toBeGreaterThan(0);
      }
      expect(doc.sections.length).toBe(12);
      const tableCount = doc.sections.reduce(
        (acc, section) =>
          acc + section.blocks.filter(b => b.type === 'table').length,
        0,
      );
      expect(tableCount).toBeGreaterThanOrEqual(2);
      for (const section of doc.sections) {
        expect(section.heading.length).toBeGreaterThan(0);
        expect(section.blocks.length).toBeGreaterThan(0);
      }

      const pages = splitDocumentIntoPages(doc);
      expect(pages.length).toBeGreaterThanOrEqual(4);
      expect(pages[0].includeHeader).toBe(true);
      expect(pages.slice(1).every(p => !p.includeHeader)).toBe(true);
    }
  });

  it('resolves known doc types and defaults to privacy', () => {
    expect(resolveLegalDocument('terms').type).toBe('terms');
    expect(resolveLegalDocument(['terms']).type).toBe('terms');
    expect(resolveLegalDocument('privacy').type).toBe('privacy');
    expect(resolveLegalDocument('unknown').type).toBe('privacy');
    expect(resolveLegalDocument(undefined).type).toBe('privacy');
  });

  it('formats app version labels accurately', () => {
    expect(getAppVersionLabel('1.2.3', '45')).toBe('Версия 1.2.3 (45)');
    expect(getAppVersionLabel('1.2.3', '1.2.3')).toBe('Версия 1.2.3');
    expect(getAppVersionLabel('1.2.3', null)).toBe('Версия 1.2.3');
    expect(getAppVersionLabel(undefined, undefined)).toBe('Версия 1.0.0');
  });
});

