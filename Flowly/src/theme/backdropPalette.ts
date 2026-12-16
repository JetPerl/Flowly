import {
    DARK_THEME_COLORS,
    LIGHT_THEME_COLORS,
    PAGE_PALETTE_DARK,
    PAGE_PALETTE_LIGHT,
} from '@/shared/theme/tokens';

export type FlowlyBackdropPreset = 'emerald' | 'azure' | 'peach' | 'amethyst';

export const FLOWLY_PRESET_ORDER: readonly FlowlyBackdropPreset[] = [
    'emerald',
    'azure',
    'peach',
    'amethyst',
];

export interface FlowlyThemePalette {
    preset: FlowlyBackdropPreset;
    isDark: boolean;
    /** Нейтральный фон экрана (в него уходит градиент при скролле вниз) */
    baseSurface: string;
    /** Поверхность карточек (historyCard, графики и т.д.) */
    cardSurface: string;
    /** Граница карточек */
    cardBorder: string;
    /** Полупрозрачная «стеклянная» подложка поверх градиента */
    glassSurface: string;
    glassBorder: string;
    /** 5 стопов диагонального градиента Skia (до прозрачного baseSurface) */
    gradientColors: [string, string, string, string, string];
    /** Верхнее правое свечение (яркий соседний оттенок) */
    glowPrimaryColors: [string, string, string];
    /** Верхнее левое свечение (контрастный глубинный оттенок) */
    glowSecondaryColors: [string, string, string];
    /** Центрально-боковой перламутровый блик для эффекта перелива */
    glowAccentColors: [string, string, string];
    /** Основной и вторичный текст */
    textMain: string;
    textSecondary: string;
    /** Текст поверх верхней цветной шапки */
    heroTextMain: string;
    heroTextSecondary: string;
    /** Акцентный цвет (кнопки, иконки, FAB) */
    primary: string;
}

const DEFAULT_PRESET: FlowlyBackdropPreset = 'emerald';

type PresetModeTokens = Pick<
    FlowlyThemePalette,
    | 'gradientColors'
    | 'glowPrimaryColors'
    | 'glowSecondaryColors'
    | 'glowAccentColors'
    | 'primary'
>;

type PresetDefinition = {
    dark: PresetModeTokens;
    light: PresetModeTokens;
};

const PRESET_DEFINITIONS: Record<FlowlyBackdropPreset, PresetDefinition> = {
    /** Зелёный: изумруд + лагунный тил + мята + аквамарин */
    emerald: {
        dark: {
            gradientColors: [
                'rgba(10, 82, 74, 0.98)',
                'rgba(12, 60, 62, 0.85)',
                'rgba(12, 38, 44, 0.52)',
                'rgba(11, 22, 26, 0.20)',
                'rgba(11, 14, 17, 0)',
            ],
            glowPrimaryColors: [
                'rgba(46, 232, 178, 0.50)',
                'rgba(24, 182, 146, 0.18)',
                'rgba(24, 182, 146, 0)',
            ],
            glowSecondaryColors: [
                'rgba(16, 172, 212, 0.44)',
                'rgba(14, 118, 152, 0.15)',
                'rgba(14, 118, 152, 0)',
            ],
            glowAccentColors: [
                'rgba(132, 245, 176, 0.28)',
                'rgba(68, 218, 162, 0.09)',
                'rgba(68, 218, 162, 0)',
            ],
            primary: 'rgba(46, 212, 166, 1)',
        },
        light: {
            gradientColors: [
                'rgba(18, 128, 112, 0.90)',
                'rgba(34, 162, 144, 0.78)',
                'rgba(74, 192, 174, 0.50)',
                'rgba(162, 226, 216, 0.16)',
                'rgba(245, 247, 250, 0)',
            ],
            glowPrimaryColors: [
                'rgba(54, 208, 218, 0.44)',
                'rgba(72, 202, 196, 0.15)',
                'rgba(72, 202, 196, 0)',
            ],
            glowSecondaryColors: [
                'rgba(42, 172, 142, 0.38)',
                'rgba(60, 184, 156, 0.14)',
                'rgba(60, 184, 156, 0)',
            ],
            glowAccentColors: [
                'rgba(110, 224, 204, 0.32)',
                'rgba(110, 224, 204, 0.10)',
                'rgba(110, 224, 204, 0)',
            ],
            primary: 'rgba(28, 156, 124, 1)',
        },
    },

    /** Лазурный: сапфир + электрический циан + индиго/барвинок + ледяной блик */
    azure: {
        dark: {
            gradientColors: [
                'rgba(18, 72, 152, 0.98)',
                'rgba(20, 52, 118, 0.85)',
                'rgba(18, 34, 78, 0.52)',
                'rgba(13, 21, 42, 0.20)',
                'rgba(11, 14, 17, 0)',
            ],
            glowPrimaryColors: [
                'rgba(52, 198, 255, 0.56)',
                'rgba(34, 144, 236, 0.20)',
                'rgba(34, 144, 236, 0)',
            ],
            glowSecondaryColors: [
                'rgba(112, 96, 255, 0.46)',
                'rgba(78, 72, 224, 0.15)',
                'rgba(78, 72, 224, 0)',
            ],
            glowAccentColors: [
                'rgba(116, 238, 252, 0.30)',
                'rgba(62, 196, 246, 0.10)',
                'rgba(62, 196, 246, 0)',
            ],
            primary: 'rgba(64, 162, 255, 1)',
        },
        light: {
            gradientColors: [
                'rgba(30, 102, 198, 0.90)',
                'rgba(52, 138, 230, 0.78)',
                'rgba(98, 176, 246, 0.48)',
                'rgba(176, 216, 252, 0.16)',
                'rgba(245, 247, 250, 0)',
            ],
            glowPrimaryColors: [
                'rgba(58, 202, 246, 0.44)',
                'rgba(78, 194, 242, 0.15)',
                'rgba(78, 194, 242, 0)',
            ],
            glowSecondaryColors: [
                'rgba(102, 110, 238, 0.38)',
                'rgba(122, 132, 244, 0.14)',
                'rgba(122, 132, 244, 0)',
            ],
            glowAccentColors: [
                'rgba(122, 214, 252, 0.30)',
                'rgba(122, 214, 252, 0.10)',
                'rgba(122, 214, 252, 0)',
            ],
            primary: 'rgba(28, 122, 232, 1)',
        },
    },

    /** Персиковый: коралл + медовый абрикос + розовая сакура + тёплый перламутр */
    peach: {
        dark: {
            gradientColors: [
                'rgba(148, 58, 48, 0.98)',
                'rgba(108, 40, 48, 0.85)',
                'rgba(64, 26, 38, 0.52)',
                'rgba(30, 17, 24, 0.20)',
                'rgba(11, 14, 17, 0)',
            ],
            glowPrimaryColors: [
                'rgba(255, 168, 96, 0.56)',
                'rgba(246, 122, 82, 0.20)',
                'rgba(246, 122, 82, 0)',
            ],
            glowSecondaryColors: [
                'rgba(246, 98, 152, 0.46)',
                'rgba(196, 66, 118, 0.15)',
                'rgba(196, 66, 118, 0)',
            ],
            glowAccentColors: [
                'rgba(255, 212, 142, 0.30)',
                'rgba(255, 174, 112, 0.10)',
                'rgba(255, 174, 112, 0)',
            ],
            primary: 'rgba(255, 138, 94, 1)',
        },
        light: {
            gradientColors: [
                'rgba(202, 86, 62, 0.90)',
                'rgba(228, 118, 88, 0.78)',
                'rgba(244, 162, 132, 0.48)',
                'rgba(252, 214, 198, 0.16)',
                'rgba(245, 247, 250, 0)',
            ],
            glowPrimaryColors: [
                'rgba(252, 174, 98, 0.44)',
                'rgba(248, 168, 112, 0.15)',
                'rgba(248, 168, 112, 0)',
            ],
            glowSecondaryColors: [
                'rgba(238, 108, 148, 0.38)',
                'rgba(240, 136, 168, 0.14)',
                'rgba(240, 136, 168, 0)',
            ],
            glowAccentColors: [
                'rgba(252, 196, 148, 0.30)',
                'rgba(252, 196, 148, 0.10)',
                'rgba(252, 196, 148, 0)',
            ],
            primary: 'rgba(226, 104, 64, 1)',
        },
    },

    /** Аметистовый: королевский фиолетовый + орхидея/маджента + кобальт + опаловая лаванда */
    amethyst: {
        dark: {
            gradientColors: [
                'rgba(92, 42, 148, 0.98)',
                'rgba(66, 32, 114, 0.85)',
                'rgba(40, 23, 74, 0.52)',
                'rgba(21, 16, 38, 0.20)',
                'rgba(11, 14, 17, 0)',
            ],
            glowPrimaryColors: [
                'rgba(224, 98, 246, 0.52)',
                'rgba(174, 74, 226, 0.18)',
                'rgba(174, 74, 226, 0)',
            ],
            glowSecondaryColors: [
                'rgba(86, 118, 255, 0.50)',
                'rgba(62, 86, 216, 0.16)',
                'rgba(62, 86, 216, 0)',
            ],
            glowAccentColors: [
                'rgba(164, 196, 255, 0.28)',
                'rgba(148, 116, 252, 0.10)',
                'rgba(148, 116, 252, 0)',
            ],
            primary: 'rgba(172, 120, 255, 1)',
        },
        light: {
            gradientColors: [
                'rgba(108, 66, 196, 0.90)',
                'rgba(136, 98, 224, 0.78)',
                'rgba(172, 142, 242, 0.48)',
                'rgba(218, 204, 250, 0.16)',
                'rgba(245, 247, 250, 0)',
            ],
            glowPrimaryColors: [
                'rgba(218, 114, 238, 0.42)',
                'rgba(214, 138, 238, 0.15)',
                'rgba(214, 138, 238, 0)',
            ],
            glowSecondaryColors: [
                'rgba(98, 136, 244, 0.40)',
                'rgba(132, 162, 248, 0.14)',
                'rgba(132, 162, 248, 0)',
            ],
            glowAccentColors: [
                'rgba(186, 172, 250, 0.30)',
                'rgba(186, 172, 250, 0.10)',
                'rgba(186, 172, 250, 0)',
            ],
            primary: 'rgba(122, 76, 248, 1)',
        },
    },
};

const isPresetName = (value: string): value is FlowlyBackdropPreset =>
    value === 'emerald' ||
    value === 'azure' ||
    value === 'peach' ||
    value === 'amethyst';

/** Извлекает Hue (0–360) из HEX (#RRGGBB или #RGB). Для серых/невалидных возвращает null */
export function hexToHue(hex?: string | null): number | null {
    if (!hex || typeof hex !== 'string') return null;
    const cleaned = hex.trim().replace('#', '');
    const full =
        cleaned.length === 3
            ? cleaned
                .split('')
                .map((ch) => ch + ch)
                .join('')
            : cleaned;

    if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;

    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;

    const lightness = (max + min) / 2;
    const saturation =
        delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));

    if (delta === 0 || saturation < 0.08) return null;

    let h = 0;
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;

    h = Math.round(h * 60);
    return h < 0 ? h + 360 : h;
}

/** Определяет один из 4 многогранных пресетов по имени или HEX-цвету счёта */
export function resolveBackdropPreset(
    accentOrPreset?: string | null,
): FlowlyBackdropPreset {
    if (!accentOrPreset || typeof accentOrPreset !== 'string') {
        return DEFAULT_PRESET;
    }

    const normalized = accentOrPreset.trim().toLowerCase();
    if (isPresetName(normalized)) return normalized;

    const hue = hexToHue(normalized);
    if (hue === null) return DEFAULT_PRESET;

    if (hue < 72 || hue >= 325) return 'peach';
    if (hue < 186) return 'emerald';
    if (hue < 248) return 'azure';
    return 'amethyst';
}

export function buildFlowlyPalette(
    accentOrPreset: string | null | undefined,
    colorScheme: 'dark' | 'light' | null | undefined,
): FlowlyThemePalette {
    const isDark = colorScheme === 'dark';
    const preset = resolveBackdropPreset(accentOrPreset);
    const tokens = PRESET_DEFINITIONS[preset][isDark ? 'dark' : 'light'];
    const theme = isDark ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
    const pagePalette = isDark ? PAGE_PALETTE_DARK : PAGE_PALETTE_LIGHT;

    return {
        preset,
        isDark,
        // Main screen keeps its own backdrop/card surfaces while sharing unified text colors
        baseSurface: theme.baseSurface,
        cardSurface: theme.cardSurface,
        cardBorder: theme.cardBorder,
        glassSurface: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(255, 255, 255, 0.72)',
        glassBorder: theme.glassBorder,
        textMain: pagePalette.textPrimary,
        textSecondary: pagePalette.textSecondary,
        heroTextMain: theme.heroTextMain,
        heroTextSecondary: theme.heroTextSecondary,
        ...tokens,
    };
}