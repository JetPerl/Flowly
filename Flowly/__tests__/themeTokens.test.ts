import {
  APP_FONT_FAMILY,
  DARK_THEME_COLORS,
  LIGHT_THEME_COLORS,
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  MODAL_TYPOGRAPHY,
  PAGE_PALETTE_DARK,
  PAGE_PALETTE_LIGHT,
} from '@/shared/theme/tokens';
import { getModalPalette, getPagePalette } from '@/shared/theme/useTheme';
import {
  parseThemePreference,
  resolveColorScheme,
} from '@/shared/theme/ThemePreferenceContext';
import { ENTITY_COLORS } from '@/components/crud/entityConstants';
import {
  buildFlowlyPalette,
  HEX_BACKDROP_DEFINITIONS,
  resolveBackdropPreset,
} from '@/theme/backdropPalette';

function parseRgbaLuminance(color: string): number {
  const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) {
    throw new Error(`Invalid rgba color: ${color}`);
  }
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(Number(match[1]));
  const g = toLinear(Number(match[2]));
  const b = toLinear(Number(match[3]));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('shared/theme unification', () => {
  it('keeps backdropPalette surfaces untouched while aligning text with unified page palette', () => {
    const darkPalette = buildFlowlyPalette('emerald', 'dark');
    expect(darkPalette.isDark).toBe(true);
    expect(darkPalette.baseSurface).toBe(DARK_THEME_COLORS.baseSurface);
    expect(darkPalette.cardSurface).toBe(DARK_THEME_COLORS.cardSurface);
    expect(darkPalette.cardBorder).toBe(DARK_THEME_COLORS.cardBorder);
    expect(darkPalette.textMain).toBe(PAGE_PALETTE_DARK.textPrimary);
    expect(darkPalette.textSecondary).toBe(PAGE_PALETTE_DARK.textSecondary);
    expect(darkPalette.heroTextMain).toBe(DARK_THEME_COLORS.heroTextMain);
    expect(darkPalette.heroTextSecondary).toBe(DARK_THEME_COLORS.heroTextSecondary);

    const lightPalette = buildFlowlyPalette('azure', 'light');
    expect(lightPalette.isDark).toBe(false);
    expect(lightPalette.baseSurface).toBe(LIGHT_THEME_COLORS.baseSurface);
    expect(lightPalette.cardSurface).toBe(LIGHT_THEME_COLORS.cardSurface);
    expect(lightPalette.cardBorder).toBe(LIGHT_THEME_COLORS.cardBorder);
    expect(lightPalette.textMain).toBe(PAGE_PALETTE_LIGHT.textPrimary);
    expect(lightPalette.textSecondary).toBe(PAGE_PALETTE_LIGHT.textSecondary);
    expect(lightPalette.heroTextMain).toBe(LIGHT_THEME_COLORS.heroTextMain);
    expect(lightPalette.heroTextSecondary).toBe(LIGHT_THEME_COLORS.heroTextSecondary);
  });

  it('exposes the unified non-modal page palette based on the Operations screen', () => {
    const dark = getPagePalette('dark');
    expect(dark).toEqual(PAGE_PALETTE_DARK);
    expect(dark.background).toBe('#000000');
    expect(dark.block).toBe('#161618');
    expect(dark.textPrimary).toBe('#F8FAFC');
    expect(dark.textSecondary).toBe('#A3A3A5');

    const light = getPagePalette('light');
    expect(light).toEqual(PAGE_PALETTE_LIGHT);
    expect(light.background).toBe('#F5F6FA');
    expect(light.block).toBe('#FFFFFF');
    expect(light.textPrimary).toBe('#212121');
    expect(light.textSecondary).toBe('#A3A3A5');

    expect(APP_FONT_FAMILY === 'System' || APP_FONT_FAMILY === undefined).toBe(true);
  });

  it('exposes the unified modal palette based on the Transaction modal', () => {
    const dark = getModalPalette('dark');
    expect(dark).toEqual(MODAL_PALETTE_DARK);
    expect(dark.background).toBe('#1C1C1E');
    expect(dark.block).toBe('#242426');
    expect(dark.textPrimary).toBe('#F8FAFC');
    expect(dark.textSecondary).toBe('#A3A3A5');

    const light = getModalPalette('light');
    expect(light).toEqual(MODAL_PALETTE_LIGHT);
    expect(light.background).toBe('#F7F7F7');
    expect(light.block).toBe('#FFFFFF');
    expect(light.textPrimary).toBe('#212121');
    expect(light.textSecondary).toBe('#757575');

    expect(MODAL_TYPOGRAPHY.headerTitle.fontSize).toBe(17);
    expect(MODAL_TYPOGRAPHY.headerTitle.fontWeight).toBe('600');
  });

  it('parses and resolves light, dark, and system theme preferences', () => {
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('invalid')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');

    expect(resolveColorScheme('dark', 'light')).toBe('dark');
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
    expect(resolveColorScheme('system', null)).toBe('light');
  });

  it('provides all semantic color tokens in both light and dark modes', () => {
    for (const palette of [LIGHT_THEME_COLORS, DARK_THEME_COLORS]) {
      expect(palette.primary).toBeTruthy();
      expect(palette.danger).toBeTruthy();
      expect(palette.warning).toBeTruthy();
      expect(palette.success).toBeTruthy();
      expect(palette.textMuted).toBeTruthy();
      expect(palette.inputSurface).toBeTruthy();
      expect(palette.pillSurface).toBeTruthy();
      expect(palette.disabledSurface).toBeTruthy();
      expect(palette.disabledText).toBeTruthy();
    }
    expect(MODAL_TYPOGRAPHY.rowTitle.fontSize).toBe(16);
    expect(MODAL_TYPOGRAPHY.secondary.fontSize).toBe(14);
  });

  it('resolves backdrop presets from hex colors and preset names', () => {
    expect(resolveBackdropPreset('amethyst')).toBe('amethyst');
    expect(resolveBackdropPreset('#2BAF8C')).toBe('emerald');
    expect(resolveBackdropPreset('#3B82F6')).toBe('azure');
    expect(resolveBackdropPreset('#F97316')).toBe('peach');
    expect(resolveBackdropPreset(null)).toBe('emerald');
  });

  it('defines distinct dark and light gradients with accessible light-mode contrast for all ENTITY_COLORS', () => {
    const lightKeys = new Set<string>();
    const darkKeys = new Set<string>();
    const lightTopStops = new Set<string>();
    const darkTopStops = new Set<string>();

    expect(ENTITY_COLORS.length).toBe(26);

    for (const hex of ENTITY_COLORS) {
      const normalized = hex.toUpperCase();
      expect(HEX_BACKDROP_DEFINITIONS[normalized]).toBeDefined();

      const light = buildFlowlyPalette(hex, 'light');
      const dark = buildFlowlyPalette(hex, 'dark');

      expect(light.paletteKey).toBe(normalized);
      expect(dark.paletteKey).toBe(normalized);

      expect(light.gradientColors).toHaveLength(5);
      expect(light.glowPrimaryColors).toHaveLength(3);
      expect(light.glowSecondaryColors).toHaveLength(3);
      expect(light.glowAccentColors).toHaveLength(3);
      expect(light.primary).toBeTruthy();

      expect(dark.gradientColors).toHaveLength(5);
      expect(dark.glowPrimaryColors).toHaveLength(3);
      expect(dark.glowSecondaryColors).toHaveLength(3);
      expect(dark.glowAccentColors).toHaveLength(3);
      expect(dark.primary).toBeTruthy();

      expect(light.gradientColors[0]).toBe(dark.gradientColors[0]);
      expect(light.gradientColors[4]).toBe('rgba(245, 247, 250, 0)');
      expect(light.glowPrimaryColors).toEqual(dark.glowPrimaryColors);
      expect(light.glowSecondaryColors).toEqual(dark.glowSecondaryColors);
      expect(light.glowAccentColors).toEqual(dark.glowAccentColors);

      // Lower stops dissolve through the pure hue instead of fading toward near-black
      expect(parseRgbaLuminance(light.gradientColors[2])).toBeGreaterThan(
        parseRgbaLuminance(dark.gradientColors[2]),
      );
      expect(parseRgbaLuminance(light.gradientColors[3])).toBeGreaterThan(
        parseRgbaLuminance(dark.gradientColors[3]),
      );

      expect(parseRgbaLuminance(light.gradientColors[0])).toBeLessThanOrEqual(0.32);
      expect(parseRgbaLuminance(light.gradientColors[1])).toBeLessThanOrEqual(0.32);

      lightKeys.add(light.paletteKey);
      darkKeys.add(dark.paletteKey);
      lightTopStops.add(light.gradientColors[0]);
      darkTopStops.add(dark.gradientColors[0]);
    }

    for (const preset of ['emerald', 'azure', 'peach', 'amethyst'] as const) {
      const light = buildFlowlyPalette(preset, 'light');
      const dark = buildFlowlyPalette(preset, 'dark');
      expect(light.gradientColors[0]).toBe(dark.gradientColors[0]);
      expect(light.gradientColors[4]).toBe('rgba(245, 247, 250, 0)');
      expect(light.glowPrimaryColors).toEqual(dark.glowPrimaryColors);
      expect(light.glowSecondaryColors).toEqual(dark.glowSecondaryColors);
      expect(light.glowAccentColors).toEqual(dark.glowAccentColors);
      expect(parseRgbaLuminance(light.gradientColors[2])).toBeGreaterThan(
        parseRgbaLuminance(dark.gradientColors[2]),
      );
      expect(parseRgbaLuminance(light.gradientColors[3])).toBeGreaterThan(
        parseRgbaLuminance(dark.gradientColors[3]),
      );
    }

    expect(lightKeys.size).toBe(ENTITY_COLORS.length);
    expect(darkKeys.size).toBe(ENTITY_COLORS.length);
    expect(lightTopStops.size).toBe(ENTITY_COLORS.length);
    expect(darkTopStops.size).toBe(ENTITY_COLORS.length);

    // Custom HEX outside ENTITY_COLORS falls back dynamically with its own paletteKey
    const custom = buildFlowlyPalette('#4A7C59', 'light');
    expect(custom.paletteKey).toBe('#4A7C59');
    expect(custom.gradientColors).toHaveLength(5);
  });
});

