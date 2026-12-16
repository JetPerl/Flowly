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
import { buildFlowlyPalette, resolveBackdropPreset } from '@/theme/backdropPalette';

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
});

