import { Platform } from 'react-native';

export const APP_FONT_FAMILY = Platform?.select?.({
  ios: 'System',
  default: undefined,
});

/**
 * Standard outer horizontal inset for screen blocks/cards so their edges
 * align precisely with the start/end of native header buttons
 * (20pt on iOS 26 Liquid Glass nav bars, 16dp on Android).
 */
export const SCREEN_HORIZONTAL_PADDING =
  Platform?.select?.({
    ios: 20,
    default: 16,
  }) ?? 16;

export interface PagePalette {
  isDark: boolean;
  background: string;
  block: string;
  blockElevated: string;
  blockBorder: string;
  textPrimary: string;
  textSecondary: string;
}

/**
 * Unified palette for non-modal screens modeled on the Operations screen.
 * Modals maintain their own separate palette; Main screen keeps its own
 * hero/card backgrounds while sharing text colors and SF Pro typography.
 */
export const PAGE_PALETTE_LIGHT: PagePalette = {
  isDark: false,
  background: '#F5F6FA',
  block: '#FFFFFF',
  blockElevated: '#FFFFFF',
  blockBorder: 'rgba(15, 23, 42, 0.06)',
  textPrimary: '#212121',
  textSecondary: '#5F5B69',
};

export const PAGE_PALETTE_DARK: PagePalette = {
  isDark: true,
  background: '#000000',
  block: '#161618',
  blockElevated: '#1E1E20',
  blockBorder: 'rgba(255, 255, 255, 0.08)',
  textPrimary: '#F8FAFC',
  textSecondary: '#A3A3A5',
};

export interface ModalPalette {
  isDark: boolean;
  background: string;
  block: string;
  blockElevated: string;
  blockBorder: string;
  selectedRow: string;
  textPrimary: string;
  textSecondary: string;
}

/**
 * Unified palette for modal screens modeled on the Operations (Transaction) modal.
 * Non-modal pages keep their own separate PAGE_PALETTE.
 */
export const MODAL_PALETTE_LIGHT: ModalPalette = {
  isDark: false,
  background: '#F7F7F7',
  block: '#FFFFFF',
  blockElevated: '#EBEAF0',
  blockBorder: 'rgba(15, 23, 42, 0.06)',
  selectedRow: '#F6F7FC',
  textPrimary: '#212121',
  textSecondary: '#757575',
};

export const MODAL_PALETTE_DARK: ModalPalette = {
  isDark: true,
  background: '#1C1C1E',
  block: '#242426',
  blockElevated: '#2C2C2E',
  blockBorder: 'rgba(255, 255, 255, 0.08)',
  selectedRow: 'rgba(255, 255, 255, 0.09)',
  textPrimary: '#F8FAFC',
  textSecondary: '#A3A3A5',
};

export interface ThemeColors {
  isDark: boolean;
  // Surfaces
  baseSurface: string;
  cardSurface: string;
  elevatedSurface: string;
  glassSurface: string;
  glassBorder: string;
  inputSurface: string;
  pillSurface: string;
  disabledSurface: string;
  overlay: string;
  // Borders & Dividers
  border: string;
  cardBorder: string;
  divider: string;
  chartGrid: string;
  // Icons
  iconSurface: string;
  iconPrimary: string;
  quickActionIcon: string;
  sliderDot: string;
  // Typography
  textMain: string;
  textSecondary: string;
  textMuted: string;
  disabledText: string;
  heroTextMain: string;
  heroTextSecondary: string;
  actionLink: string;
  onPrimary: string;
  // Semantic accents
  primary: string;
  primarySoft: string;
  income: string;
  expense: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
}

export const LIGHT_THEME_COLORS: ThemeColors = {
  isDark: false,
  baseSurface: '#F5F7FA',
  cardSurface: '#FFFFFF',
  elevatedSurface: '#FFFFFF',
  glassSurface: 'rgba(255, 255, 255, 0.85)',
  glassBorder: 'rgba(15, 23, 42, 0.08)',
  inputSurface: '#F3F5F8',
  pillSurface: '#F6F6F8',
  disabledSurface: '#F0F1F3',
  overlay: 'rgba(15, 23, 42, 0.45)',
  border: '#E5E7EB',
  cardBorder: 'rgba(15, 23, 42, 0.06)',
  divider: '#ECEFF1',
  chartGrid: '#EEF0F4',
  iconSurface: '#F3F4F6',
  iconPrimary: '#212121',
  quickActionIcon: '#0F172A',
  sliderDot: '#0F172A',
  textMain: '#212121',
  textSecondary: '#757575',
  textMuted: '#9CA3AF',
  disabledText: '#C3C5CD',
  heroTextMain: '#0F172A',
  heroTextSecondary: 'rgba(15, 23, 42, 0.66)',
  actionLink: '#0F172A',
  onPrimary: '#FFFFFF',
  primary: '#2BAF8C',
  primarySoft: 'rgba(43, 175, 140, 0.12)',
  income: '#2BAF8C',
  expense: '#212121',
  success: '#2BAF8C',
  successSoft: 'rgba(43, 175, 140, 0.12)',
  warning: '#B45309',
  warningSoft: 'rgba(245, 158, 11, 0.12)',
  danger: '#E53935',
  dangerSoft: 'rgba(229, 57, 53, 0.10)',
};

export const DARK_THEME_COLORS: ThemeColors = {
  isDark: true,
  baseSurface: '#0B0E11',
  cardSurface: '#151A20',
  elevatedSurface: '#1E252E',
  glassSurface: 'rgba(255, 255, 255, 0.12)',
  glassBorder: 'rgba(255, 255, 255, 0.14)',
  inputSurface: 'rgba(255, 255, 255, 0.06)',
  pillSurface: '#151A20',
  disabledSurface: '#1E252E',
  overlay: 'rgba(0, 0, 0, 0.65)',
  border: 'rgba(255, 255, 255, 0.10)',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  divider: 'rgba(255, 255, 255, 0.08)',
  chartGrid: 'rgba(255, 255, 255, 0.08)',
  iconSurface: 'rgba(255, 255, 255, 0.09)',
  iconPrimary: '#E2E8F0',
  quickActionIcon: '#FFFFFF',
  sliderDot: '#FFFFFF',
  textMain: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  disabledText: '#475569',
  heroTextMain: '#FFFFFF',
  heroTextSecondary: 'rgba(255, 255, 255, 0.76)',
  actionLink: '#FFFFFF',
  onPrimary: '#0B0E11',
  primary: '#34D399',
  primarySoft: 'rgba(52, 211, 153, 0.16)',
  income: '#34D399',
  expense: '#F8FAFC',
  success: '#34D399',
  successSoft: 'rgba(43, 175, 140, 0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.16)',
};

export const HERO_CONTROL_SURFACE = {
  foreground: '#FFFFFF',
  inactiveDot: 'rgba(255, 255, 255, 0.45)',
  backgroundDark: 'rgba(255, 255, 255, 0.22)',
  backgroundLight: 'rgba(255, 255, 255, 0.26)',
} as const;

export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const RADII = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    fontWeight: '700' as const,
    lineHeight: 28,
    letterSpacing: -0.35,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 22,
    letterSpacing: -0.43,
  },
  body: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 20,
    letterSpacing: -0.23,
  },
  bodyMedium: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 20,
    letterSpacing: -0.23,
  },
  caption: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '400' as const,
    lineHeight: 18,
    letterSpacing: -0.08,
  },
  micro: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '500' as const,
    lineHeight: 14,
  },
} as const;

export const MODAL_TYPOGRAPHY = {
  /** Native modal navigation bar title (SF Pro Semibold 17) */
  headerTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600' as const,
  },
  /** Primary item title, form row label, input value (SF Pro Regular 16/22) */
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400' as const,
    letterSpacing: -0.31,
  },
  /** Emphasized primary title / code / switch title (SF Pro Medium 16/22) */
  rowTitleMedium: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500' as const,
    letterSpacing: -0.31,
  },
  /** Numeric amount aligned with main screen operations (SF Pro Regular 16/22 tabular) */
  amount: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400' as const,
    letterSpacing: -0.31,
    fontVariant: ['tabular-nums' as const],
  },
  /** Secondary subtitle, section header, helper text, empty state (SF Pro Regular 14/19) */
  secondary: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400' as const,
    letterSpacing: -0.15,
  },
  /** Secondary emphasized label (chips, error text, retry button) (SF Pro Medium 14/19) */
  secondaryMedium: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500' as const,
    letterSpacing: -0.15,
  },
} as const;

export type ThemeSpacing = typeof SPACING;
export type ThemeRadii = typeof RADII;
export type ThemeTypography = typeof TYPOGRAPHY;
export type ModalTypography = typeof MODAL_TYPOGRAPHY;

