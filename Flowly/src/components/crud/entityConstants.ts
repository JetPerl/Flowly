import type Ionicons from '@expo/vector-icons/Ionicons';
import type { CategoryIconName } from '../../icons/categoryIcons';
import type { AccountType, CategoryDto } from '../../types';

export const CRUD_EVENTS = {
  ACCOUNTS_CHANGED: 'accounts:changed',
  CATEGORIES_CHANGED: 'categories:changed',
  TAGS_CHANGED: 'tags:changed',
} as const;

export const MAX_CATEGORY_DEPTH = 5;

export const ENTITY_NAME_REGEX =
  /^(?! )(?!.* {2})(?!.* $)[A-Za-zА-Яа-яЁё0-9 .,/()№:-]+$/;

export function validateEntityName(
  rawValue: string,
  label: string,
  minLength: number,
  maxLength = 50,
): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return `${label}: поле обязательно для заполнения`;
  }
  if (trimmed.length < minLength) {
    return `${label}: минимум ${minLength} симв.`;
  }
  if (trimmed.length > maxLength) {
    return `${label}: максимум ${maxLength} симв.`;
  }
  if (!ENTITY_NAME_REGEX.test(trimmed)) {
    return `${label}: допустимы буквы, цифры, пробелы и знаки . , / ( ) № : -`;
  }
  return null;
}

export const ENTITY_COLORS: readonly string[] = [
  '#22252A',
  '#8E959E',
  '#C4BCA6',
  '#CFA783',
  '#FBC76F',
  '#F5DA34',
  '#F5961C',
  '#9A6D48',
  '#BA4A42',
  '#EB5528',
  '#DC0D35',
  '#EC628F',
  '#DC0C82',
  '#AF67B5',
  '#8B0A7A',
  '#7D32AD',
  '#9A5DF0',
  '#3848E5',
  '#115DA6',
  '#1392DF',
  '#22B6DB',
  '#1AB78D',
  '#2E9F4E',
  '#22B52A',
  '#9AD634',
  '#C6C96E',
];

export const DEFAULT_CATEGORY_COLOR = '';

const CATEGORY_COLOR_LABELS: Record<string, string> = {
  '#22252A': 'Графитовый',
  '#8E959E': 'Серый',
  '#C4BCA6': 'Песочный',
  '#CFA783': 'Бежевый',
  '#FBC76F': 'Медовый',
  '#F5DA34': 'Жёлтый',
  '#F5961C': 'Оранжевый',
  '#9A6D48': 'Коричневый',
  '#BA4A42': 'Терракотовый',
  '#EB5528': 'Коралловый',
  '#DC0D35': 'Красный',
  '#EC628F': 'Розовый',
  '#DC0C82': 'Малиновый',
  '#AF67B5': 'Сиреневый',
  '#8B0A7A': 'Сливовый',
  '#7D32AD': 'Фиолетовый',
  '#9A5DF0': 'Лавандовый',
  '#3848E5': 'Индиго',
  '#115DA6': 'Тёмно-синий',
  '#1392DF': 'Голубой',
  '#22B6DB': 'Бирюзовый',
  '#1AB78D': 'Изумрудный',
  '#2E9F4E': 'Зелёный',
  '#22B52A': 'Ярко-зелёный',
  '#9AD634': 'Салатовый',
  '#C6C96E': 'Оливковый',
};

export function normalizeCategoryColor(value?: string | null): string {
  if (typeof value !== 'string') return DEFAULT_CATEGORY_COLOR;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed)
    ? trimmed.toUpperCase()
    : DEFAULT_CATEGORY_COLOR;
}

export function getCategoryColorLabel(value?: string | null): string {
  const normalized = normalizeCategoryColor(value);
  if (!normalized) return 'Стандартный';
  return CATEGORY_COLOR_LABELS[normalized] ?? normalized;
}

export const ACCOUNT_TYPE_OPTIONS: ReadonlyArray<{
  value: AccountType;
  label: string;
  defaultIcon: CategoryIconName;
}> = [
  { value: 'CARD', label: 'Карта', defaultIcon: 'card' },
  { value: 'REGULAR', label: 'Обычный', defaultIcon: 'wallet' },
  { value: 'CASH', label: 'Наличные', defaultIcon: 'wallet' },
  { value: 'SAVINGS', label: 'Накопления', defaultIcon: 'target' },
  { value: 'CRYPTO', label: 'Крипто', defaultIcon: 'crypto' },
  { value: 'INVESTMENT', label: 'Инвестиции', defaultIcon: 'target' },
];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  CARD: 'Карта',
  REGULAR: 'Обычный',
  CASH: 'Наличные',
  SAVINGS: 'Накопления',
  CRYPTO: 'Крипто',
  INVESTMENT: 'Инвестиции',
};

export const ACCOUNT_ICON_OPTIONS: ReadonlyArray<{
  name: CategoryIconName;
  label: string;
}> = [
  { name: 'wallet', label: 'Кошелёк' },
  { name: 'card', label: 'Карта' },
  { name: 'target', label: 'Цель' },
  { name: 'crypto', label: 'Крипто' },
];

export const ACCOUNT_ICON_GROUPS: ReadonlyArray<{
  id: string;
  title: string;
  icons: readonly CategoryIconName[];
}> = [
  {
    id: 'accounts-core',
    title: 'Счета и финансы',
    icons: [
      'wallet',
      'card',
      'target',
      'crypto',
      'salary',
      'rental-income',
      'sale',
      'percent-discounts',
      'state',
      'return',
      'trend-up',
      'trend-down',
      'crown',
      'scan-code',
      'bullseye',
    ],
  },
  {
    id: 'accounts-extra',
    title: 'Цели и покупки',
    icons: [
      'home-1',
      'car',
      'trips',
      'present',
      'shop',
      'health',
      'sport',
      'books',
      'electronics',
      'hotel',
      'trophy',
      'computer',
      'shopping-bag',
      'alt-gift',
      'air-balloon',
    ],
  },
];

export type AppearanceEntity = 'account' | 'category' | 'tag';

export interface IconPackDefinition {
  id: string;
  title: string;
  icons: readonly string[];
  previewColors: readonly string[];
}

export interface IconPackSection {
  id: string;
  title: string;
  packs: readonly IconPackDefinition[];
}

const WARM_PREVIEW_RAMP: readonly string[] = [
  '#F5CA38',
  '#F4C337',
  '#F3BC36',
  '#F2B436',
  '#F1AB36',
  '#F0A138',
  '#EE973B',
  '#EC8D41',
  '#EA8349',
  '#E77852',
];

const CITRUS_PREVIEW_RAMP: readonly string[] = [
  '#E99E3D',
  '#E89738',
  '#E69034',
  '#E28A32',
  '#DC8B33',
  '#CE933A',
  '#BC9C42',
  '#A5A44A',
  '#8EAA52',
  '#77AF5B',
];

const COOL_PREVIEW_RAMP: readonly string[] = [
  '#5D42A6',
  '#544BA8',
  '#4A54AA',
  '#405CAC',
  '#3765AD',
  '#356EAD',
  '#3C76AC',
  '#477FA9',
  '#5386A4',
  '#618C9F',
];

const FRESH_PREVIEW_RAMP: readonly string[] = [
  '#5BB543',
  '#74BC3E',
  '#8DC33A',
  '#A5C838',
  '#BDCC37',
  '#D4CF38',
  '#E7D13B',
  '#EBD23F',
  '#D7CE44',
  '#C2C849',
];

const EARTH_PREVIEW_RAMP: readonly string[] = [
  '#9E785D',
  '#A2785E',
  '#A67761',
  '#AA7666',
  '#AE756C',
  '#B27574',
  '#B6747D',
  '#B87487',
  '#B77692',
  '#B4789C',
];

const ROSE_PREVIEW_RAMP: readonly string[] = [
  '#D94E5A',
  '#DC5463',
  '#DE5B6D',
  '#DF6277',
  '#DE6982',
  '#DB708D',
  '#D57898',
  '#CD80A2',
  '#C387AB',
  '#B78FB3',
];

export const CATEGORY_ICON_PACK_SECTIONS: readonly IconPackSection[] = [
  {
    id: 'main',
    title: 'Основные',
    packs: [
      {
        id: 'cat-basic',
        title: 'Базовый',
        icons: [
          'food',
          'car',
          'home-1',
          'eating-out',
          'health',
          'shop',
          'clothes-shoes',
          'entertainment',
          'trips',
          'salary',
          'coffee',
          'taxi',
          'utility-payments',
          'internet',
          'sport',
          'children',
          'pets',
          'present',
          'beauty-care',
          'electronics',
          'books',
          'music',
          'games',
          'other-1',
          'shopping-bag',
          'shopping-basket',
          'computer',
          'lightning',
          'pulse',
          'trophy',
        ],
        previewColors: WARM_PREVIEW_RAMP,
      },
      {
        id: 'cat-food',
        title: 'Еда и напитки',
        icons: [
          'food',
          'nutrition',
          'eating-out',
          'restaurants',
          'coffee',
          'fast-food',
          'meat',
          'dairy-products',
          'fruits-berries',
          'sweets',
          'alcohol',
          'clubs-bars',
          'avocado',
          'beer',
          'cake',
          'fish',
          'ice-cream',
          'rice',
          'soup',
          'squid',
          'tea-bag',
          'wine-bottle',
        ],
        previewColors: CITRUS_PREVIEW_RAMP,
      },
    ],
  },
  {
    id: 'thematic',
    title: 'Тематические',
    packs: [
      {
        id: 'cat-home-shopping',
        title: 'Дом и покупки',
        icons: [
          'home-1',
          'rent-1',
          'rent-2',
          'utility-payments',
          'housing-maintenance',
          'repair',
          'furniture',
          'household-appliances',
          'household-goods',
          'household-chemicals',
          'dishes',
          'shop',
          'clothes-shoes',
          'cloth',
          'shoe',
          'underwear',
          'accessories',
          'electronics',
          'technique',
          'manufactured-goods',
          'boxes',
          'computer',
          'hanger',
          'lightning',
          'scan-code',
          'shopping-bag',
          'shopping-basket',
        ],
        previewColors: COOL_PREVIEW_RAMP,
      },
      {
        id: 'cat-transport',
        title: 'Транспорт и авто',
        icons: [
          'transport',
          'car',
          'fuel',
          'taxi',
          'public-transport',
          'car-sharing',
          'parking',
          'toll-roads',
          'car-wash',
          'repair-car-service',
          'car-insurance',
          'car-accessories',
          'auto-chemical-goods',
          'transport-rental',
          'fines',
        ],
        previewColors: FRESH_PREVIEW_RAMP,
      },
      {
        id: 'cat-life-leisure',
        title: 'Семья, здоровье и досуг',
        icons: [
          'health',
          'medical-services',
          'medicines',
          'sport',
          'beauty-care',
          'beauty-salons',
          'hairdressers',
          'cosmetics',
          'perfumery',
          'children',
          'child-clothing',
          'child-eat',
          'child-health',
          'child-products',
          'child-toys',
          'child-club',
          'pets',
          'animal-food',
          'animal-health',
          'animal-services',
          'pet-products',
          'entertainment',
          'active-leisure',
          'cinema-theaters',
          'museums',
          'games',
          'gambling',
          'music',
          'books',
          'hobbies-interests',
          'trips',
          'hotel',
          'tickets',
          'tourist-expenses',
          'souvenir',
          'internet',
          'communication-services',
          'services-subscriptions',
          'subscription-fee',
          'pulse',
          'aquarium',
          'bird-cage',
          'jelly-fish',
          'air-balloon',
          'zeppelin',
          'bullseye',
          'trophy',
          'sim-card',
        ],
        previewColors: EARTH_PREVIEW_RAMP,
      },
      {
        id: 'cat-income-other',
        title: 'Доходы и прочее',
        icons: [
          'salary',
          'part-time-job',
          'rental-income',
          'sale',
          'return',
          'percent-discounts',
          'present',
          'charity',
          'alimony',
          'state',
          'force-majeure',
          'other-1',
          'other-2',
          'uncategorized',
          'unconsidered-spending',
          'alt-gift',
          'christmas-tree',
          'crown',
          'trend-up',
          'trend-down',
        ],
        previewColors: ROSE_PREVIEW_RAMP,
      },
    ],
  },
];

export const ACCOUNT_ICON_PACK_SECTIONS: readonly IconPackSection[] = [
  {
    id: 'accounts',
    title: 'Счета',
    packs: [
      {
        id: 'acc-finance',
        title: 'Счета и финансы',
        icons: ACCOUNT_ICON_GROUPS[0].icons,
        previewColors: WARM_PREVIEW_RAMP,
      },
      {
        id: 'acc-goals',
        title: 'Цели и покупки',
        icons: ACCOUNT_ICON_GROUPS[1].icons,
        previewColors: COOL_PREVIEW_RAMP,
      },
    ],
  },
];

export const TAG_ICON_PACK_SECTIONS: readonly IconPackSection[] = [
  {
    id: 'tags',
    title: 'Метки',
    packs: [
      {
        id: 'tag-basic',
        title: 'Базовый',
        icons: [
          'tag',
          'plane',
          'briefcase',
          'home',
          'car',
          'cart',
          'cafe',
          'gift',
          'heart',
          'star',
        ],
        previewColors: WARM_PREVIEW_RAMP,
      },
      {
        id: 'tag-extra',
        title: 'События и досуг',
        icons: [
          'fitness',
          'medkit',
          'paw',
          'school',
          'game-controller',
          'musical-notes',
          'flame',
          'bookmark',
          'flag',
          'cash',
        ],
        previewColors: COOL_PREVIEW_RAMP,
      },
    ],
  },
];

export function getIconPackSections(
  entity: AppearanceEntity,
): readonly IconPackSection[] {
  if (entity === 'account') return ACCOUNT_ICON_PACK_SECTIONS;
  if (entity === 'tag') return TAG_ICON_PACK_SECTIONS;
  return CATEGORY_ICON_PACK_SECTIONS;
}

export function findIconPackById(
  entity: AppearanceEntity,
  packId: string,
): IconPackDefinition | null {
  const sections = getIconPackSections(entity);
  for (const section of sections) {
    const match = section.packs.find(p => p.id === packId);
    if (match) return match;
  }
  return null;
}

export const CURRENCY_OPTIONS: readonly string[] = [
  'BYN',
  'RUB',
  'USD',
  'EUR',
  'PLN',
  'KZT',
  'UAH',
  'GBP',
  'CHF',
  'CNY',
  'JPY',
  'CAD',
  'AUD',
];

export const CATEGORY_ICON_GROUPS: ReadonlyArray<{
  id: string;
  title: string;
  icons: readonly CategoryIconName[];
}> = [
  {
    id: 'food',
    title: 'Еда и напитки',
    icons: [
      'food',
      'nutrition',
      'eating-out',
      'restaurants',
      'coffee',
      'fast-food',
      'meat',
      'dairy-products',
      'fruits-berries',
      'sweets',
      'alcohol',
      'clubs-bars',
      'avocado',
      'beer',
      'cake',
      'fish',
      'ice-cream',
      'rice',
      'soup',
      'squid',
      'tea-bag',
      'wine-bottle',
    ],
  },
  {
    id: 'home-shopping',
    title: 'Дом и покупки',
    icons: [
      'home-1',
      'rent-1',
      'rent-2',
      'utility-payments',
      'housing-maintenance',
      'repair',
      'furniture',
      'household-appliances',
      'household-goods',
      'household-chemicals',
      'dishes',
      'shop',
      'clothes-shoes',
      'cloth',
      'shoe',
      'underwear',
      'accessories',
      'electronics',
      'technique',
      'manufactured-goods',
      'boxes',
      'computer',
      'hanger',
      'lightning',
      'scan-code',
      'shopping-bag',
      'shopping-basket',
    ],
  },
  {
    id: 'transport',
    title: 'Транспорт и авто',
    icons: [
      'transport',
      'car',
      'fuel',
      'taxi',
      'public-transport',
      'car-sharing',
      'parking',
      'toll-roads',
      'car-wash',
      'repair-car-service',
      'car-insurance',
      'car-accessories',
      'auto-chemical-goods',
      'transport-rental',
      'fines',
    ],
  },
  {
    id: 'health-life',
    title: 'Здоровье, уход и семья',
    icons: [
      'health',
      'medical-services',
      'medicines',
      'sport',
      'beauty-care',
      'beauty-salons',
      'hairdressers',
      'cosmetics',
      'perfumery',
      'children',
      'child-clothing',
      'child-eat',
      'child-health',
      'child-products',
      'child-toys',
      'child-club',
      'pets',
      'animal-food',
      'animal-health',
      'animal-services',
      'pet-products',
      'pulse',
      'aquarium',
      'bird-cage',
      'jelly-fish',
    ],
  },
  {
    id: 'leisure-services',
    title: 'Досуг, путешествия и связь',
    icons: [
      'entertainment',
      'active-leisure',
      'cinema-theaters',
      'museums',
      'games',
      'gambling',
      'music',
      'books',
      'hobbies-interests',
      'trips',
      'hotel',
      'tickets',
      'tourist-expenses',
      'souvenir',
      'internet',
      'communication-services',
      'services-subscriptions',
      'subscription-fee',
      'air-balloon',
      'zeppelin',
      'bullseye',
      'trophy',
      'sim-card',
    ],
  },
  {
    id: 'income-other',
    title: 'Доходы и прочее',
    icons: [
      'salary',
      'part-time-job',
      'rental-income',
      'sale',
      'return',
      'percent-discounts',
      'present',
      'charity',
      'alimony',
      'state',
      'force-majeure',
      'other-1',
      'other-2',
      'uncategorized',
      'unconsidered-spending',
      'alt-gift',
      'christmas-tree',
      'crown',
      'trend-up',
      'trend-down',
    ],
  },
];

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconName[] =
  CATEGORY_ICON_GROUPS.flatMap(group => group.icons);

export type IoniconsGlyphName = keyof typeof Ionicons.glyphMap;

export const TAG_ICON_OPTIONS: ReadonlyArray<{
  id: string;
  glyph: IoniconsGlyphName;
  label: string;
}> = [
  { id: 'tag', glyph: 'pricetag-outline', label: 'Метка' },
  { id: 'plane', glyph: 'airplane-outline', label: 'Путешествие' },
  { id: 'briefcase', glyph: 'briefcase-outline', label: 'Работа' },
  { id: 'home', glyph: 'home-outline', label: 'Дом' },
  { id: 'car', glyph: 'car-outline', label: 'Авто' },
  { id: 'cart', glyph: 'cart-outline', label: 'Покупки' },
  { id: 'cafe', glyph: 'cafe-outline', label: 'Кафе' },
  { id: 'gift', glyph: 'gift-outline', label: 'Подарки' },
  { id: 'heart', glyph: 'heart-outline', label: 'Личное' },
  { id: 'star', glyph: 'star-outline', label: 'Важное' },
  { id: 'fitness', glyph: 'fitness-outline', label: 'Спорт' },
  { id: 'medkit', glyph: 'medkit-outline', label: 'Здоровье' },
  { id: 'paw', glyph: 'paw-outline', label: 'Питомцы' },
  { id: 'school', glyph: 'school-outline', label: 'Учёба' },
  { id: 'game-controller', glyph: 'game-controller-outline', label: 'Игры' },
  { id: 'musical-notes', glyph: 'musical-notes-outline', label: 'Музыка' },
  { id: 'flame', glyph: 'flame-outline', label: 'Срочно' },
  { id: 'bookmark', glyph: 'bookmark-outline', label: 'Закладка' },
  { id: 'flag', glyph: 'flag-outline', label: 'Цель' },
  { id: 'cash', glyph: 'cash-outline', label: 'Финансы' },
];

const TAG_ICON_GLYPH_MAP: Record<string, IoniconsGlyphName> = Object.fromEntries(
  TAG_ICON_OPTIONS.map((item) => [item.id, item.glyph]),
) as Record<string, IoniconsGlyphName>;

export function resolveTagIconGlyph(icon?: string | null): IoniconsGlyphName {
  if (!icon) return 'pricetag-outline';
  const key = icon.trim().toLowerCase().replace(/_/g, '-');
  if (TAG_ICON_GLYPH_MAP[key]) {
    return TAG_ICON_GLYPH_MAP[key];
  }
  const aliases: Record<string, IoniconsGlyphName> = {
    airplane: 'airplane-outline',
    travel: 'airplane-outline',
    work: 'briefcase-outline',
    shopping: 'cart-outline',
    food: 'restaurant-outline',
    restaurant: 'restaurant-outline',
    health: 'medkit-outline',
    family: 'people-outline',
    education: 'school-outline',
    sport: 'fitness-outline',
    hobby: 'color-palette-outline',
  };
  return aliases[key] || 'pricetag-outline';
}

export interface FlattenedCategoryNode {
  category: CategoryDto;
  depth: number;
  parentName: string | null;
  hasChildren: boolean;
}

/**
 * Computes the maximum subtree height (1 for leaf) for a node in a category tree.
 */
export function getCategorySubtreeHeight(node: CategoryDto): number {
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length === 0) return 1;
  let maxChild = 0;
  for (const child of children) {
    const h = getCategorySubtreeHeight(child);
    if (h > maxChild) maxChild = h;
  }
  return 1 + maxChild;
}

/**
 * Finds a category node by ID inside a category tree.
 */
export function findCategoryInTree(
  nodes: CategoryDto[],
  targetId: number,
): CategoryDto | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const found = findCategoryInTree(node.children, targetId);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Flattens a category tree into visible rows while respecting collapsed parent IDs
 * or search filtering (when searching, matching descendants auto-expand their ancestors).
 */
export function flattenCategoryTree(
  nodes: CategoryDto[],
  options: {
    collapsedIds?: ReadonlySet<number>;
    searchQuery?: string;
    excludeSubtreeId?: number | null;
    maxAllowedDepth?: number;
  } = {},
): FlattenedCategoryNode[] {
  const {
    collapsedIds,
    searchQuery = '',
    excludeSubtreeId = null,
    maxAllowedDepth = MAX_CATEGORY_DEPTH,
  } = options;
  const q = searchQuery.trim().toLowerCase();
  const result: FlattenedCategoryNode[] = [];

  const filterTree = (items: CategoryDto[]): CategoryDto[] => {
    if (!q) return items;
    const filtered: CategoryDto[] = [];
    for (const item of items) {
      const selfMatches = item.name.toLowerCase().includes(q);
      const matchedChildren = filterTree(item.children ?? []);
      if (selfMatches || matchedChildren.length > 0) {
        filtered.push({
          ...item,
          children: selfMatches && matchedChildren.length === 0 ? item.children ?? [] : matchedChildren,
        });
      }
    }
    return filtered;
  };

  const source = q ? filterTree(nodes) : nodes;

  const visit = (
    items: CategoryDto[],
    depth: number,
    parentName: string | null,
  ) => {
    if (depth >= maxAllowedDepth) return;
    for (const item of items) {
      if (excludeSubtreeId !== null && item.id === excludeSubtreeId) {
        continue;
      }
      const children = Array.isArray(item.children) ? item.children : [];
      const eligibleChildren =
        excludeSubtreeId !== null
          ? children.filter(c => c.id !== excludeSubtreeId)
          : children;
      const hasChildren = eligibleChildren.length > 0 && depth + 1 < maxAllowedDepth;
      result.push({
        category: item,
        depth,
        parentName,
        hasChildren,
      });
      const isCollapsed = !q && Boolean(collapsedIds?.has(item.id));
      if (hasChildren && !isCollapsed) {
        visit(eligibleChildren, depth + 1, item.name);
      }
    }
  };

  visit(source, 0, null);
  return result;
}
