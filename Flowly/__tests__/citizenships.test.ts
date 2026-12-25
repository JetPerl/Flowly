import {
  CITIZENSHIPS,
  CITIZENSHIP_BY_CODE,
  filterCitizenships,
  formatCitizenshipsCodes,
  isoCodeToFlagEmoji,
  parseCitizenshipsString,
} from '../src/data/citizenships';

describe('citizenships catalog helpers', () => {
  it('contains unique ISO 3166-1 alpha-2 codes and official Russian names', () => {
    const codes = CITIZENSHIPS.map(c => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z]{2}$/);
    }
    expect(CITIZENSHIPS.length).toBeGreaterThanOrEqual(190);
    expect(CITIZENSHIP_BY_CODE.BY.name).toBe('Республика Беларусь');
    expect(CITIZENSHIP_BY_CODE.RU.name).toBe('Российская Федерация');
    expect(CITIZENSHIP_BY_CODE.US.name).toBe('Соединённые Штаты Америки');
    expect(CITIZENSHIP_BY_CODE.AE.name).toBe('Объединённые Арабские Эмираты');
  });

  it('converts ISO codes to regional indicator flag emojis', () => {
    expect(isoCodeToFlagEmoji('BY')).toBe('🇧🇾');
    expect(isoCodeToFlagEmoji('ad')).toBe('🇦🇩');
    expect(isoCodeToFlagEmoji('AE')).toBe('🇦🇪');
    expect(isoCodeToFlagEmoji('invalid')).toBe('🏳️');
  });

  it('parses official and short names with deduplication and formats official names', () => {
    expect(parseCitizenshipsString('Республика Беларусь')).toEqual(['BY']);
    expect(parseCitizenshipsString('Беларусь, Россия')).toEqual(['BY', 'RU']);
    expect(parseCitizenshipsString('беларусь, ОАЭ, Belarus, США')).toEqual([
      'BY',
      'AE',
      'US',
    ]);
    expect(formatCitizenshipsCodes(['BY', 'AE', 'BY', 'XX'])).toBe(
      `${CITIZENSHIP_BY_CODE.BY.name}, ${CITIZENSHIP_BY_CODE.AE.name}`,
    );
    expect(parseCitizenshipsString('')).toEqual([]);
    expect(parseCitizenshipsString(null)).toEqual([]);
  });

  it('filters by official name, short subtitle, ISO code, aliases, and ё/е normalization', () => {
    expect(filterCitizenships('')).toHaveLength(CITIZENSHIPS.length);
    expect(filterCitizenships('андор').map(c => c.code)).toContain('AD');
    expect(filterCitizenships('armenia').map(c => c.code)).toContain('AM');
    expect(filterCitizenships('оаэ').map(c => c.code)).toEqual(['AE']);
    expect(filterCitizenships('сша').map(c => c.code)).toContain('US');
    expect(filterCitizenships('объединенные').map(c => c.code)).toEqual(['AE']);
    expect(filterCitizenships('соединенные').map(c => c.code)).toContain('US');
    expect(filterCitizenships('by').map(c => c.code)).toContain('BY');
  });
});
