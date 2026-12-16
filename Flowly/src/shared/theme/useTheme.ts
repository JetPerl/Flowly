import { useMemo } from 'react';
import {
  DARK_THEME_COLORS,
  LIGHT_THEME_COLORS,
  MODAL_PALETTE_DARK,
  MODAL_PALETTE_LIGHT,
  PAGE_PALETTE_DARK,
  PAGE_PALETTE_LIGHT,
  RADII,
  SPACING,
  TYPOGRAPHY,
  type ModalPalette,
  type PagePalette,
  type ThemeColors,
  type ThemeRadii,
  type ThemeSpacing,
  type ThemeTypography,
} from './tokens';
import { useResolvedColorScheme } from './ThemePreferenceContext';

export interface AppTheme {
  isDark: boolean;
  colors: ThemeColors;
  pagePalette: PagePalette;
  modalPalette: ModalPalette;
  spacing: ThemeSpacing;
  radii: ThemeRadii;
  typography: ThemeTypography;
}

export function getThemeColors(colorScheme: 'dark' | 'light' | null | undefined): ThemeColors {
  return colorScheme === 'dark' ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
}

export function getPagePalette(colorScheme: 'dark' | 'light' | null | undefined): PagePalette {
  return colorScheme === 'dark' ? PAGE_PALETTE_DARK : PAGE_PALETTE_LIGHT;
}

export function getModalPalette(colorScheme: 'dark' | 'light' | null | undefined): ModalPalette {
  return colorScheme === 'dark' ? MODAL_PALETTE_DARK : MODAL_PALETTE_LIGHT;
}

export function useThemeColors(): ThemeColors {
  const colorScheme = useResolvedColorScheme();
  return getThemeColors(colorScheme);
}

export function usePagePalette(): PagePalette {
  const colorScheme = useResolvedColorScheme();
  return getPagePalette(colorScheme);
}

export function useModalPalette(): ModalPalette {
  const colorScheme = useResolvedColorScheme();
  return getModalPalette(colorScheme);
}

export function useTheme(): AppTheme {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const modalPalette = useModalPalette();
  return useMemo<AppTheme>(
    () => ({
      isDark: colors.isDark,
      colors,
      pagePalette,
      modalPalette,
      spacing: SPACING,
      radii: RADII,
      typography: TYPOGRAPHY,
    }),
    [colors, modalPalette, pagePalette],
  );
}

