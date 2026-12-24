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
    /** Уникальный ключ палитры (имя пресета или нормализованный #RRGGBB) для плавных переходов */
    paletteKey: string;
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

const PRESET_DEFINITIONS: Record<FlowlyBackdropPreset, PresetModeTokens> = {
    /** Зелёный: изумруд + лагунный тил + мята + аквамарин */
    emerald: {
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

    /** Лазурный: сапфир + электрический циан + индиго/барвинок + ледяной блик */
    azure: {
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

    /** Персиковый: коралл + медовый абрикос + розовая сакура + тёплый перламутр */
    peach: {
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

    /** Аметистовый: королевский фиолетовый + орхидея/маджента + кобальт + опаловая лаванда */
    amethyst: {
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
};

/** Индивидуальные многослойные градиенты для всех 26 цветов ENTITY_COLORS (единые для светлой и тёмной тем) */
export const HEX_BACKDROP_DEFINITIONS: Record<string, PresetModeTokens> = {
    /** Чёрный / обсидиан */
    '#22252A': {
        gradientColors: [
            'rgba(18, 20, 24, 0.98)',
            'rgba(16, 18, 22, 0.88)',
            'rgba(14, 15, 19, 0.56)',
            'rgba(12, 13, 16, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(96, 102, 114, 0.32)',
            'rgba(64, 68, 78, 0.12)',
            'rgba(64, 68, 78, 0)',
        ],
        glowSecondaryColors: [
            'rgba(68, 72, 82, 0.28)',
            'rgba(44, 48, 56, 0.10)',
            'rgba(44, 48, 56, 0)',
        ],
        glowAccentColors: [
            'rgba(148, 154, 166, 0.16)',
            'rgba(96, 102, 112, 0.05)',
            'rgba(96, 102, 112, 0)',
        ],
        primary: 'rgba(140, 146, 158, 1)',
    },

    /** Титановый сланец */
    '#8E959E': {
        gradientColors: [
            'rgba(72, 80, 92, 0.98)',
            'rgba(52, 58, 68, 0.86)',
            'rgba(32, 37, 44, 0.54)',
            'rgba(18, 22, 26, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(166, 182, 204, 0.44)',
            'rgba(128, 142, 162, 0.16)',
            'rgba(128, 142, 162, 0)',
        ],
        glowSecondaryColors: [
            'rgba(118, 140, 168, 0.38)',
            'rgba(86, 102, 124, 0.14)',
            'rgba(86, 102, 124, 0)',
        ],
        glowAccentColors: [
            'rgba(214, 224, 238, 0.24)',
            'rgba(162, 176, 194, 0.08)',
            'rgba(162, 176, 194, 0)',
        ],
        primary: 'rgba(186, 196, 210, 1)',
    },

    /** Тёплый камень / тауп */
    '#C4BCA6': {
        gradientColors: [
            'rgba(96, 86, 68, 0.98)',
            'rgba(70, 62, 50, 0.86)',
            'rgba(44, 38, 30, 0.54)',
            'rgba(24, 21, 18, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(218, 206, 176, 0.44)',
            'rgba(178, 164, 134, 0.16)',
            'rgba(178, 164, 134, 0)',
        ],
        glowSecondaryColors: [
            'rgba(172, 148, 118, 0.38)',
            'rgba(130, 112, 88, 0.14)',
            'rgba(130, 112, 88, 0)',
        ],
        glowAccentColors: [
            'rgba(238, 228, 202, 0.24)',
            'rgba(196, 182, 152, 0.08)',
            'rgba(196, 182, 152, 0)',
        ],
        primary: 'rgba(214, 204, 178, 1)',
    },

    /** Карамель / латте */
    '#CFA783': {
        gradientColors: [
            'rgba(118, 80, 50, 0.98)',
            'rgba(86, 58, 36, 0.86)',
            'rgba(52, 36, 24, 0.54)',
            'rgba(28, 20, 15, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(234, 186, 136, 0.48)',
            'rgba(196, 146, 100, 0.18)',
            'rgba(196, 146, 100, 0)',
        ],
        glowSecondaryColors: [
            'rgba(198, 128, 92, 0.42)',
            'rgba(150, 96, 66, 0.14)',
            'rgba(150, 96, 66, 0)',
        ],
        glowAccentColors: [
            'rgba(248, 214, 176, 0.26)',
            'rgba(216, 172, 128, 0.08)',
            'rgba(216, 172, 128, 0)',
        ],
        primary: 'rgba(222, 178, 138, 1)',
    },

    /** Медовое золото */
    '#FBC76F': {
        gradientColors: [
            'rgba(138, 92, 22, 0.98)',
            'rgba(102, 66, 18, 0.86)',
            'rgba(60, 40, 14, 0.54)',
            'rgba(30, 21, 11, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(255, 214, 108, 0.54)',
            'rgba(236, 172, 66, 0.20)',
            'rgba(236, 172, 66, 0)',
        ],
        glowSecondaryColors: [
            'rgba(238, 148, 54, 0.44)',
            'rgba(186, 110, 38, 0.15)',
            'rgba(186, 110, 38, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 234, 166, 0.28)',
            'rgba(242, 198, 104, 0.09)',
            'rgba(242, 198, 104, 0)',
        ],
        primary: 'rgba(252, 206, 116, 1)',
    },

    /** Глубокий шафран / солнечное золото */
    '#F5DA34': {
        gradientColors: [
            'rgba(126, 102, 14, 0.98)',
            'rgba(92, 74, 14, 0.86)',
            'rgba(54, 44, 12, 0.54)',
            'rgba(26, 22, 10, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(252, 228, 72, 0.52)',
            'rgba(222, 188, 36, 0.19)',
            'rgba(222, 188, 36, 0)',
        ],
        glowSecondaryColors: [
            'rgba(232, 172, 34, 0.44)',
            'rgba(178, 132, 24, 0.15)',
            'rgba(178, 132, 24, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 244, 148, 0.26)',
            'rgba(232, 208, 76, 0.09)',
            'rgba(232, 208, 76, 0)',
        ],
        primary: 'rgba(248, 222, 68, 1)',
    },

    /** Мандарин / янтарь */
    '#F5961C': {
        gradientColors: [
            'rgba(146, 74, 16, 0.98)',
            'rgba(108, 52, 16, 0.86)',
            'rgba(62, 32, 14, 0.54)',
            'rgba(30, 18, 11, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(255, 176, 62, 0.56)',
            'rgba(238, 132, 32, 0.20)',
            'rgba(238, 132, 32, 0)',
        ],
        glowSecondaryColors: [
            'rgba(246, 108, 42, 0.46)',
            'rgba(192, 78, 28, 0.15)',
            'rgba(192, 78, 28, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 214, 126, 0.28)',
            'rgba(246, 168, 72, 0.09)',
            'rgba(246, 168, 72, 0)',
        ],
        primary: 'rgba(252, 162, 54, 1)',
    },

    /** Эспрессо / бронза */
    '#9A6D48': {
        gradientColors: [
            'rgba(96, 62, 38, 0.98)',
            'rgba(70, 44, 28, 0.86)',
            'rgba(44, 28, 20, 0.54)',
            'rgba(24, 17, 13, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(204, 146, 98, 0.48)',
            'rgba(162, 110, 72, 0.18)',
            'rgba(162, 110, 72, 0)',
        ],
        glowSecondaryColors: [
            'rgba(168, 102, 74, 0.40)',
            'rgba(124, 72, 52, 0.14)',
            'rgba(124, 72, 52, 0)',
        ],
        glowAccentColors: [
            'rgba(228, 184, 142, 0.24)',
            'rgba(184, 134, 94, 0.08)',
            'rgba(184, 134, 94, 0)',
        ],
        primary: 'rgba(198, 144, 102, 1)',
    },

    /** Терракота */
    '#BA4A42': {
        gradientColors: [
            'rgba(126, 42, 38, 0.98)',
            'rgba(92, 32, 32, 0.86)',
            'rgba(54, 22, 24, 0.54)',
            'rgba(28, 15, 17, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(236, 116, 102, 0.50)',
            'rgba(196, 82, 72, 0.18)',
            'rgba(196, 82, 72, 0)',
        ],
        glowSecondaryColors: [
            'rgba(208, 92, 116, 0.42)',
            'rgba(156, 64, 84, 0.14)',
            'rgba(156, 64, 84, 0)',
        ],
        glowAccentColors: [
            'rgba(248, 168, 148, 0.26)',
            'rgba(218, 122, 108, 0.09)',
            'rgba(218, 122, 108, 0)',
        ],
        primary: 'rgba(226, 112, 102, 1)',
    },

    /** Коралл / вермилион (совпадает с палитрой peach) */
    '#EB5528': PRESET_DEFINITIONS.peach,

    /** Рубин / кармин */
    '#DC0D35': {
        gradientColors: [
            'rgba(142, 18, 44, 0.98)',
            'rgba(104, 16, 38, 0.86)',
            'rgba(60, 14, 28, 0.54)',
            'rgba(30, 12, 18, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(255, 76, 108, 0.54)',
            'rgba(218, 38, 74, 0.19)',
            'rgba(218, 38, 74, 0)',
        ],
        glowSecondaryColors: [
            'rgba(246, 72, 142, 0.44)',
            'rgba(188, 42, 104, 0.15)',
            'rgba(188, 42, 104, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 146, 166, 0.28)',
            'rgba(232, 86, 118, 0.09)',
            'rgba(232, 86, 118, 0)',
        ],
        primary: 'rgba(248, 74, 106, 1)',
    },

    /** Ягодная роза */
    '#EC628F': {
        gradientColors: [
            'rgba(138, 42, 78, 0.98)',
            'rgba(102, 30, 62, 0.86)',
            'rgba(58, 20, 42, 0.54)',
            'rgba(28, 14, 24, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(255, 128, 172, 0.52)',
            'rgba(228, 86, 138, 0.19)',
            'rgba(228, 86, 138, 0)',
        ],
        glowSecondaryColors: [
            'rgba(216, 98, 206, 0.44)',
            'rgba(166, 66, 160, 0.15)',
            'rgba(166, 66, 160, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 186, 212, 0.28)',
            'rgba(242, 136, 176, 0.09)',
            'rgba(242, 136, 176, 0)',
        ],
        primary: 'rgba(246, 122, 166, 1)',
    },

    /** Фуксия / маджента */
    '#DC0C82': {
        gradientColors: [
            'rgba(134, 16, 84, 0.98)',
            'rgba(98, 14, 66, 0.86)',
            'rgba(56, 12, 44, 0.54)',
            'rgba(28, 11, 24, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(255, 72, 176, 0.54)',
            'rgba(214, 34, 140, 0.19)',
            'rgba(214, 34, 140, 0)',
        ],
        glowSecondaryColors: [
            'rgba(198, 72, 246, 0.46)',
            'rgba(148, 42, 192, 0.15)',
            'rgba(148, 42, 192, 0)',
        ],
        glowAccentColors: [
            'rgba(255, 144, 212, 0.28)',
            'rgba(232, 86, 176, 0.09)',
            'rgba(232, 86, 176, 0)',
        ],
        primary: 'rgba(246, 72, 170, 1)',
    },

    /** Орхидея / маув */
    '#AF67B5': {
        gradientColors: [
            'rgba(104, 50, 114, 0.98)',
            'rgba(76, 36, 88, 0.86)',
            'rgba(46, 24, 56, 0.54)',
            'rgba(24, 16, 30, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(218, 144, 228, 0.50)',
            'rgba(176, 102, 188, 0.18)',
            'rgba(176, 102, 188, 0)',
        ],
        glowSecondaryColors: [
            'rgba(166, 112, 232, 0.44)',
            'rgba(124, 78, 182, 0.15)',
            'rgba(124, 78, 182, 0)',
        ],
        glowAccentColors: [
            'rgba(236, 190, 242, 0.26)',
            'rgba(198, 142, 208, 0.09)',
            'rgba(198, 142, 208, 0)',
        ],
        primary: 'rgba(206, 138, 214, 1)',
    },

    /** Глубокая слива / баклажан */
    '#8B0A7A': {
        gradientColors: [
            'rgba(98, 18, 90, 0.98)',
            'rgba(72, 14, 70, 0.86)',
            'rgba(44, 12, 46, 0.54)',
            'rgba(22, 11, 24, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(222, 74, 204, 0.50)',
            'rgba(172, 42, 158, 0.18)',
            'rgba(172, 42, 158, 0)',
        ],
        glowSecondaryColors: [
            'rgba(148, 66, 224, 0.44)',
            'rgba(108, 42, 172, 0.15)',
            'rgba(108, 42, 172, 0)',
        ],
        glowAccentColors: [
            'rgba(238, 144, 226, 0.26)',
            'rgba(196, 92, 184, 0.09)',
            'rgba(196, 92, 184, 0)',
        ],
        primary: 'rgba(206, 76, 188, 1)',
    },

    /** Королевский пурпур */
    '#7D32AD': {
        gradientColors: [
            'rgba(86, 36, 126, 0.98)',
            'rgba(62, 26, 96, 0.86)',
            'rgba(38, 18, 62, 0.54)',
            'rgba(20, 14, 34, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(196, 112, 252, 0.52)',
            'rgba(148, 74, 212, 0.19)',
            'rgba(148, 74, 212, 0)',
        ],
        glowSecondaryColors: [
            'rgba(126, 98, 252, 0.46)',
            'rgba(88, 66, 204, 0.15)',
            'rgba(88, 66, 204, 0)',
        ],
        glowAccentColors: [
            'rgba(214, 168, 255, 0.28)',
            'rgba(170, 118, 232, 0.09)',
            'rgba(170, 118, 232, 0)',
        ],
        primary: 'rgba(184, 108, 238, 1)',
    },

    /** Аметист (совпадает с палитрой amethyst) */
    '#9A5DF0': PRESET_DEFINITIONS.amethyst,

    /** Кобальт / индиго */
    '#3848E5': {
        gradientColors: [
            'rgba(38, 48, 152, 0.98)',
            'rgba(28, 36, 118, 0.86)',
            'rgba(18, 24, 78, 0.54)',
            'rgba(13, 16, 42, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(112, 128, 255, 0.56)',
            'rgba(74, 90, 232, 0.20)',
            'rgba(74, 90, 232, 0)',
        ],
        glowSecondaryColors: [
            'rgba(142, 92, 255, 0.46)',
            'rgba(98, 62, 212, 0.15)',
            'rgba(98, 62, 212, 0)',
        ],
        glowAccentColors: [
            'rgba(162, 184, 255, 0.30)',
            'rgba(112, 134, 246, 0.10)',
            'rgba(112, 134, 246, 0)',
        ],
        primary: 'rgba(114, 128, 255, 1)',
    },

    /** Глубокий океан */
    '#115DA6': {
        gradientColors: [
            'rgba(14, 62, 114, 0.98)',
            'rgba(12, 46, 88, 0.86)',
            'rgba(11, 30, 58, 0.54)',
            'rgba(11, 18, 32, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(52, 162, 244, 0.52)',
            'rgba(32, 116, 196, 0.19)',
            'rgba(32, 116, 196, 0)',
        ],
        glowSecondaryColors: [
            'rgba(46, 122, 222, 0.44)',
            'rgba(28, 86, 172, 0.15)',
            'rgba(28, 86, 172, 0)',
        ],
        glowAccentColors: [
            'rgba(122, 208, 255, 0.28)',
            'rgba(72, 158, 228, 0.09)',
            'rgba(72, 158, 228, 0)',
        ],
        primary: 'rgba(62, 152, 232, 1)',
    },

    /** Лазурь (совпадает с палитрой azure) */
    '#1392DF': PRESET_DEFINITIONS.azure,

    /** Бирюза / циан */
    '#22B6DB': {
        gradientColors: [
            'rgba(14, 86, 112, 0.98)',
            'rgba(14, 64, 86, 0.86)',
            'rgba(12, 42, 58, 0.54)',
            'rgba(11, 24, 34, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(58, 224, 252, 0.52)',
            'rgba(32, 178, 214, 0.19)',
            'rgba(32, 178, 214, 0)',
        ],
        glowSecondaryColors: [
            'rgba(38, 196, 196, 0.44)',
            'rgba(24, 142, 152, 0.15)',
            'rgba(24, 142, 152, 0)',
        ],
        glowAccentColors: [
            'rgba(142, 244, 255, 0.28)',
            'rgba(82, 214, 232, 0.09)',
            'rgba(82, 214, 232, 0)',
        ],
        primary: 'rgba(64, 208, 238, 1)',
    },

    /** Изумруд (совпадает с палитрой emerald) */
    '#1AB78D': PRESET_DEFINITIONS.emerald,

    /** Лесной зелёный */
    '#2E9F4E': {
        gradientColors: [
            'rgba(22, 86, 44, 0.98)',
            'rgba(18, 64, 34, 0.86)',
            'rgba(14, 42, 24, 0.54)',
            'rgba(12, 24, 16, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(78, 222, 122, 0.50)',
            'rgba(48, 174, 88, 0.18)',
            'rgba(48, 174, 88, 0)',
        ],
        glowSecondaryColors: [
            'rgba(52, 194, 142, 0.42)',
            'rgba(34, 142, 102, 0.14)',
            'rgba(34, 142, 102, 0)',
        ],
        glowAccentColors: [
            'rgba(154, 242, 176, 0.26)',
            'rgba(96, 208, 128, 0.09)',
            'rgba(96, 208, 128, 0)',
        ],
        primary: 'rgba(74, 208, 114, 1)',
    },

    /** Клеверный зелёный */
    '#22B52A': {
        gradientColors: [
            'rgba(22, 94, 28, 0.98)',
            'rgba(18, 70, 22, 0.86)',
            'rgba(14, 46, 18, 0.54)',
            'rgba(12, 26, 14, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(86, 236, 94, 0.50)',
            'rgba(52, 186, 62, 0.18)',
            'rgba(52, 186, 62, 0)',
        ],
        glowSecondaryColors: [
            'rgba(116, 218, 56, 0.42)',
            'rgba(82, 162, 38, 0.14)',
            'rgba(82, 162, 38, 0)',
        ],
        glowAccentColors: [
            'rgba(166, 252, 164, 0.26)',
            'rgba(108, 218, 108, 0.09)',
            'rgba(108, 218, 108, 0)',
        ],
        primary: 'rgba(78, 218, 86, 1)',
    },

    /** Глубокий лайм / киви */
    '#9AD634': {
        gradientColors: [
            'rgba(68, 100, 18, 0.98)',
            'rgba(50, 74, 16, 0.86)',
            'rgba(32, 46, 14, 0.54)',
            'rgba(18, 24, 12, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(182, 242, 74, 0.50)',
            'rgba(142, 198, 46, 0.18)',
            'rgba(142, 198, 46, 0)',
        ],
        glowSecondaryColors: [
            'rgba(122, 224, 72, 0.42)',
            'rgba(88, 168, 48, 0.14)',
            'rgba(88, 168, 48, 0)',
        ],
        glowAccentColors: [
            'rgba(218, 252, 146, 0.26)',
            'rgba(174, 222, 92, 0.09)',
            'rgba(174, 222, 92, 0)',
        ],
        primary: 'rgba(174, 232, 74, 1)',
    },

    /** Олива / шалфей */
    '#C6C96E': {
        gradientColors: [
            'rgba(88, 92, 36, 0.98)',
            'rgba(64, 68, 28, 0.86)',
            'rgba(40, 42, 20, 0.54)',
            'rgba(22, 24, 14, 0.22)',
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [
            'rgba(214, 222, 122, 0.46)',
            'rgba(174, 182, 88, 0.17)',
            'rgba(174, 182, 88, 0)',
        ],
        glowSecondaryColors: [
            'rgba(166, 204, 98, 0.40)',
            'rgba(126, 158, 68, 0.14)',
            'rgba(126, 158, 68, 0)',
        ],
        glowAccentColors: [
            'rgba(236, 242, 174, 0.24)',
            'rgba(196, 202, 126, 0.08)',
            'rgba(196, 202, 126, 0)',
        ],
        primary: 'rgba(208, 214, 118, 1)',
    },
};

const isPresetName = (value: string): value is FlowlyBackdropPreset =>
    value === 'emerald' ||
    value === 'azure' ||
    value === 'peach' ||
    value === 'amethyst';

function normalizeHex6(hex?: string | null): string | null {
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
    return `#${full.toUpperCase()}`;
}

function hexToRgb(hex6: string): [number, number, number] {
    return [
        parseInt(hex6.slice(1, 3), 16),
        parseInt(hex6.slice(3, 5), 16),
        parseInt(hex6.slice(5, 7), 16),
    ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    const delta = max - min;

    if (delta === 0) return [0, 0, l];
    const s = delta / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h = Math.round(h * 60);
    return [h < 0 ? h + 360 : h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    const hue = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = l - c / 2;
    let rn = 0;
    let gn = 0;
    let bn = 0;

    if (hue < 60) [rn, gn, bn] = [c, x, 0];
    else if (hue < 120) [rn, gn, bn] = [x, c, 0];
    else if (hue < 180) [rn, gn, bn] = [0, c, x];
    else if (hue < 240) [rn, gn, bn] = [0, x, c];
    else if (hue < 300) [rn, gn, bn] = [x, 0, c];
    else [rn, gn, bn] = [c, 0, x];

    return [
        Math.round((rn + m) * 255),
        Math.round((gn + m) * 255),
        Math.round((bn + m) * 255),
    ];
}

function rgba(rgb: [number, number, number], a: number): string {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
}

function parseRgbaRgb(color: string): [number, number, number] {
    const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return [10, 82, 74];
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function mixRgb(
    a: [number, number, number],
    b: [number, number, number],
    t: number,
): [number, number, number] {
    return [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
    ];
}

/**
 * Адаптирует нижние стопы тёмного градиента под светлый фон (#F5F7FA):
 * верхний стоп и все 3 световых пятна остаются 1-в-1 с тёмной темой, а нижний
 * хвост растворяется через собственный чистый акцентный цвет вместо чёрного.
 */
function adaptTokensForLightSurface(tokens: PresetModeTokens): PresetModeTokens {
    const stop0 = parseRgbaRgb(tokens.gradientColors[0]);
    const accent = parseRgbaRgb(tokens.primary);

    return {
        ...tokens,
        gradientColors: [
            tokens.gradientColors[0],
            rgba(mixRgb(stop0, accent, 0.25), 0.90),
            rgba(mixRgb(stop0, accent, 0.62), 0.56),
            rgba(accent, 0.20),
            'rgba(245, 247, 250, 0)',
        ],
    };
}

/** Динамический fallback-генератор для произвольных валидных HEX-цветов вне ENTITY_COLORS */
function buildFallbackHexTokens(hex6: string): PresetModeTokens {
    const [r, g, b] = hexToRgb(hex6);
    const [h, rawS] = rgbToHsl(r, g, b);
    const s = Math.min(0.86, Math.max(rawS, rawS < 0.08 ? rawS : 0.45));

    const g0 = hslToRgb(h, s * 0.9, 0.24);
    const g1 = hslToRgb(h, s * 0.8, 0.17);
    const g2 = hslToRgb(h, s * 0.68, 0.11);
    const g3 = hslToRgb(h, s * 0.5, 0.07);
    const p1 = hslToRgb(h + 18, Math.min(0.95, s * 1.1), 0.62);
    const p2 = hslToRgb(h - 24, Math.min(0.9, s), 0.56);
    const p3 = hslToRgb(h + 6, Math.min(0.95, s * 0.9), 0.78);
    const primary = hslToRgb(h, Math.min(0.95, s * 1.05), 0.66);

    return {
        gradientColors: [
            rgba(g0, 0.98),
            rgba(g1, 0.86),
            rgba(g2, 0.54),
            rgba(g3, 0.22),
            'rgba(11, 14, 17, 0)',
        ],
        glowPrimaryColors: [rgba(p1, 0.52), rgba(p1, 0.18), rgba(p1, 0)],
        glowSecondaryColors: [rgba(p2, 0.44), rgba(p2, 0.15), rgba(p2, 0)],
        glowAccentColors: [rgba(p3, 0.26), rgba(p3, 0.09), rgba(p3, 0)],
        primary: rgba(primary, 1),
    };
}

/** Извлекает Hue (0–360) из HEX (#RRGGBB или #RGB). Для серых/невалидных возвращает null */
export function hexToHue(hex?: string | null): number | null {
    const full = normalizeHex6(hex);
    if (!full) return null;

    const [r, g, b] = hexToRgb(full);
    const [h, s] = rgbToHsl(r, g, b);
    if (s < 0.08) return null;
    return h;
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
    const normalizedHex = normalizeHex6(accentOrPreset);

    let baseTokens: PresetModeTokens;
    let paletteKey: string;

    if (normalizedHex) {
        paletteKey = normalizedHex;
        baseTokens = HEX_BACKDROP_DEFINITIONS[normalizedHex] ?? buildFallbackHexTokens(normalizedHex);
    } else {
        paletteKey = preset;
        baseTokens = PRESET_DEFINITIONS[preset];
    }

    const tokens = isDark ? baseTokens : adaptTokensForLightSurface(baseTokens);

    const theme = isDark ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
    const pagePalette = isDark ? PAGE_PALETTE_DARK : PAGE_PALETTE_LIGHT;

    return {
        preset,
        paletteKey,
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
