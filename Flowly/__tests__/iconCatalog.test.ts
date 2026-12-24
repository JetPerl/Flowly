jest.mock('react-native', () => ({
  Image: { resolveAssetSource: () => null },
  Platform: { OS: 'ios', select: (obj: Record<string, unknown>) => obj.ios },
}));
jest.mock('react-native-svg', () => ({
  SvgUri: () => null,
}));

declare const __dirname: string;
declare function require(id: string): any;

const fs = require('fs') as {
  existsSync(filePath: string): boolean;
  readFileSync(filePath: string, encoding: string): string;
};
const path = require('path') as {
  join(...segments: string[]): string;
  resolve(...segments: string[]): string;
};
import {
  ACCOUNT_ICON_PACK_SECTIONS,
  CATEGORY_ICON_OPTIONS,
  CATEGORY_ICON_PACK_SECTIONS,
} from '@/components/crud/entityConstants';
import { categoryIcons } from '@/icons/categoryIcons';

const NEW_ICON_KEYS = [
  'air-balloon',
  'alt-gift',
  'aquarium',
  'avocado',
  'beer',
  'bird-cage',
  'boxes',
  'bullseye',
  'cake',
  'christmas-tree',
  'computer',
  'crown',
  'fish',
  'hanger',
  'ice-cream',
  'jelly-fish',
  'lightning',
  'pulse',
  'rice',
  'scan-code',
  'shopping-bag',
  'shopping-basket',
  'sim-card',
  'soup',
  'squid',
  'tea-bag',
  'trend-down',
  'trend-up',
  'trophy',
  'wine-bottle',
  'zeppelin',
] as const;

const LOGO_FILES = [
  'black-logo.svg',
  'white-logo.svg',
  'black-logo-no-bg.svg',
  'black-logo-transparent.svg',
  'white-logo-no-bg.svg',
  'white-logo-transparent.svg',
] as const;

describe('icon catalog and logos', () => {
  const categoriesDir = path.resolve(__dirname, '../assets/icons/categories');
  const logoDir = path.resolve(__dirname, '../assets/logo');

  it('registers all 31 new icons in categoryIcons and normalizes stroke to currentColor', () => {
    for (const key of NEW_ICON_KEYS) {
      expect(categoryIcons).toHaveProperty(key);
      const svgPath = path.join(categoriesDir, `${key}.svg`);
      expect(fs.existsSync(svgPath)).toBe(true);
      const content = fs.readFileSync(svgPath, 'utf8');
      expect(content).toContain('stroke="currentColor"');
      expect(content).not.toContain('stroke="black"');
    }

    // Account card icon and new sim-card icon coexist cleanly
    expect(categoryIcons).toHaveProperty('card');
    expect(categoryIcons).toHaveProperty('sim-card');
    expect(categoryIcons).toHaveProperty('fruits-berries');
    expect(
      fs.existsSync(path.resolve(__dirname, '../assets/icons/accounts/card.svg')),
    ).toBe(true);
  });

  it('includes all 31 new icons in CATEGORY_ICON_OPTIONS with no duplicates in groups or packs', () => {
    const uniqueOptions = new Set(CATEGORY_ICON_OPTIONS);
    expect(uniqueOptions.size).toBe(CATEGORY_ICON_OPTIONS.length);
    expect(uniqueOptions.has('fruits-berries')).toBe(true);

    for (const key of NEW_ICON_KEYS) {
      expect(uniqueOptions.has(key)).toBe(true);
    }

    for (const sections of [CATEGORY_ICON_PACK_SECTIONS, ACCOUNT_ICON_PACK_SECTIONS]) {
      for (const section of sections) {
        for (const pack of section.packs) {
          expect(new Set(pack.icons).size).toBe(pack.icons.length);
        }
      }
    }
  });

  it('contains all 6 logo SVGs in assets/logo', () => {
    for (const file of LOGO_FILES) {
      const filePath = path.join(logoDir, file);
      expect(fs.existsSync(filePath)).toBe(true);
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).toContain('<svg');
    }
  });
});
