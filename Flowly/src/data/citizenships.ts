export interface CitizenshipOption {
  /** ISO 3166-1 alpha-2 country code (uppercase). */
  code: string;
  /** Official full Russian state name. */
  name: string;
  /** Short common Russian name displayed as subtitle and indexed by search. */
  subtitle: string;
  /** Additional search aliases (English name, abbreviations, alternate spellings). */
  aliases?: readonly string[];
}

/** Matches backend `UserUpdateRequest.country` `@Size(max = 100)`. */
export const MAX_CITIZENSHIPS_LENGTH = 100;

/**
 * Normalizes a string for case- and `ё`/`е`-insensitive lookup and search.
 */
function normalizeSearchToken(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е');
}

/**
 * Converts an ISO 3166-1 alpha-2 code (e.g. `'BY'`) to its flag emoji (`'🇧🇾'`).
 * Returns a neutral flag on invalid input.
 */
export function isoCodeToFlagEmoji(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) {
    return '🏳️';
  }
  const first = 0x1f1e6 + normalized.charCodeAt(0) - 65;
  const second = 0x1f1e6 + normalized.charCodeAt(1) - 65;
  return String.fromCodePoint(first, second);
}

const RAW_CITIZENSHIPS: readonly CitizenshipOption[] = [
  { code: 'AU', name: 'Австралийский Союз', subtitle: 'Австралия', aliases: ['Australia'] },
  { code: 'AT', name: 'Австрийская Республика', subtitle: 'Австрия', aliases: ['Austria'] },
  { code: 'AZ', name: 'Азербайджанская Республика', subtitle: 'Азербайджан', aliases: ['Azerbaijan'] },
  { code: 'AL', name: 'Республика Албания', subtitle: 'Албания', aliases: ['Albania'] },
  { code: 'DZ', name: 'Алжирская Народная Демократическая Республика', subtitle: 'Алжир', aliases: ['Algeria', 'АНДР'] },
  { code: 'AI', name: 'Ангилья', subtitle: 'Ангилья', aliases: ['Anguilla'] },
  { code: 'AO', name: 'Республика Ангола', subtitle: 'Ангола', aliases: ['Angola'] },
  { code: 'AD', name: 'Княжество Андорра', subtitle: 'Андорра', aliases: ['Andorra'] },
  { code: 'AG', name: 'Антигуа и Барбуда', subtitle: 'Антигуа и Барбуда', aliases: ['Antigua and Barbuda'] },
  { code: 'AR', name: 'Аргентинская Республика', subtitle: 'Аргентина', aliases: ['Argentina'] },
  { code: 'AM', name: 'Республика Армения', subtitle: 'Армения', aliases: ['Armenia'] },
  { code: 'AW', name: 'Аруба', subtitle: 'Аруба', aliases: ['Aruba'] },
  { code: 'AF', name: 'Исламский Эмират Афганистан', subtitle: 'Афганистан', aliases: ['Afghanistan', 'Исламская Республика Афганистан'] },
  { code: 'BS', name: 'Содружество Багамских Островов', subtitle: 'Багамы', aliases: ['Bahamas', 'Багамские острова'] },
  { code: 'BD', name: 'Народная Республика Бангладеш', subtitle: 'Бангладеш', aliases: ['Bangladesh'] },
  { code: 'BB', name: 'Барбадос', subtitle: 'Барбадос', aliases: ['Barbados'] },
  { code: 'BH', name: 'Королевство Бахрейн', subtitle: 'Бахрейн', aliases: ['Bahrain'] },
  {
    code: 'BY',
    name: 'Республика Беларусь',
    subtitle: 'Беларусь',
    aliases: ['Belarus', 'РБ', 'Белоруссия', 'Republic of Belarus'],
  },
  { code: 'BZ', name: 'Белиз', subtitle: 'Белиз', aliases: ['Belize'] },
  { code: 'BE', name: 'Королевство Бельгия', subtitle: 'Бельгия', aliases: ['Belgium'] },
  { code: 'BJ', name: 'Республика Бенин', subtitle: 'Бенин', aliases: ['Benin'] },
  { code: 'BM', name: 'Бермудские Острова', subtitle: 'Бермуды', aliases: ['Bermuda'] },
  { code: 'BG', name: 'Республика Болгария', subtitle: 'Болгария', aliases: ['Bulgaria'] },
  { code: 'BO', name: 'Многонациональное Государство Боливия', subtitle: 'Боливия', aliases: ['Bolivia'] },
  { code: 'BA', name: 'Босния и Герцеговина', subtitle: 'Босния и Герцеговина', aliases: ['Bosnia and Herzegovina', 'БиГ'] },
  { code: 'BW', name: 'Республика Ботсвана', subtitle: 'Ботсвана', aliases: ['Botswana'] },
  { code: 'BR', name: 'Федеративная Республика Бразилия', subtitle: 'Бразилия', aliases: ['Brazil'] },
  { code: 'BN', name: 'Бруней-Даруссалам', subtitle: 'Бруней', aliases: ['Brunei', 'Государство Бруней-Даруссалам'] },
  { code: 'BF', name: 'Буркина-Фасо', subtitle: 'Буркина-Фасо', aliases: ['Burkina Faso'] },
  { code: 'BI', name: 'Республика Бурунди', subtitle: 'Бурунди', aliases: ['Burundi'] },
  { code: 'BT', name: 'Королевство Бутан', subtitle: 'Бутан', aliases: ['Bhutan'] },
  { code: 'VU', name: 'Республика Вануату', subtitle: 'Вануату', aliases: ['Vanuatu'] },
  { code: 'VA', name: 'Государство-город Ватикан', subtitle: 'Ватикан', aliases: ['Vatican City', 'Святой Престол'] },
  {
    code: 'GB',
    name: 'Соединённое Королевство Великобритании и Северной Ирландии',
    subtitle: 'Великобритания',
    aliases: ['United Kingdom', 'UK', 'Англия', 'Британия', 'Соединенное Королевство'],
  },
  { code: 'HU', name: 'Венгрия', subtitle: 'Венгрия', aliases: ['Hungary', 'Венгерская Республика'] },
  { code: 'VE', name: 'Боливарианская Республика Венесуэла', subtitle: 'Венесуэла', aliases: ['Venezuela'] },
  { code: 'TL', name: 'Демократическая Республика Восточный Тимор', subtitle: 'Восточный Тимор', aliases: ['Timor-Leste', 'Тимор-Лешти'] },
  { code: 'VN', name: 'Социалистическая Республика Вьетнам', subtitle: 'Вьетнам', aliases: ['Vietnam', 'СРВ'] },
  { code: 'GA', name: 'Габонская Республика', subtitle: 'Габон', aliases: ['Gabon'] },
  { code: 'HT', name: 'Республика Гаити', subtitle: 'Гаити', aliases: ['Haiti'] },
  { code: 'GY', name: 'Кооперативная Республика Гайана', subtitle: 'Гайана', aliases: ['Guyana'] },
  { code: 'GM', name: 'Республика Гамбия', subtitle: 'Гамбия', aliases: ['Gambia'] },
  { code: 'GH', name: 'Республика Гана', subtitle: 'Гана', aliases: ['Ghana'] },
  { code: 'GT', name: 'Республика Гватемала', subtitle: 'Гватемала', aliases: ['Guatemala'] },
  { code: 'GN', name: 'Гвинейская Республика', subtitle: 'Гвинея', aliases: ['Guinea'] },
  { code: 'GW', name: 'Республика Гвинея-Бисау', subtitle: 'Гвинея-Бисау', aliases: ['Guinea-Bissau'] },
  {
    code: 'DE',
    name: 'Федеративная Республика Германия',
    subtitle: 'Германия',
    aliases: ['Germany', 'ФРГ', 'Deutschland'],
  },
  { code: 'HN', name: 'Республика Гондурас', subtitle: 'Гондурас', aliases: ['Honduras'] },
  { code: 'HK', name: 'Специальный административный район Гонконг', subtitle: 'Гонконг', aliases: ['Hong Kong', 'Сянган'] },
  { code: 'GD', name: 'Гренада', subtitle: 'Гренада', aliases: ['Grenada'] },
  { code: 'GL', name: 'Гренландия', subtitle: 'Гренландия', aliases: ['Greenland'] },
  { code: 'GR', name: 'Греческая Республика', subtitle: 'Греция', aliases: ['Greece'] },
  { code: 'GE', name: 'Грузия', subtitle: 'Грузия', aliases: ['Georgia', 'Сакартвело'] },
  { code: 'DK', name: 'Королевство Дания', subtitle: 'Дания', aliases: ['Denmark'] },
  { code: 'CD', name: 'Демократическая Республика Конго', subtitle: 'ДР Конго', aliases: ['DR Congo', 'ДРК', 'Конго'] },
  { code: 'DJ', name: 'Республика Джибути', subtitle: 'Джибути', aliases: ['Djibouti'] },
  { code: 'DM', name: 'Содружество Доминики', subtitle: 'Доминика', aliases: ['Dominica'] },
  { code: 'DO', name: 'Доминиканская Республика', subtitle: 'Доминикана', aliases: ['Dominican Republic'] },
  { code: 'EG', name: 'Арабская Республика Египет', subtitle: 'Египет', aliases: ['Egypt', 'АРЕ'] },
  { code: 'ZM', name: 'Республика Замбия', subtitle: 'Замбия', aliases: ['Zambia'] },
  { code: 'ZW', name: 'Республика Зимбабве', subtitle: 'Зимбабве', aliases: ['Zimbabwe'] },
  { code: 'IL', name: 'Государство Израиль', subtitle: 'Израиль', aliases: ['Israel'] },
  { code: 'IN', name: 'Республика Индия', subtitle: 'Индия', aliases: ['India'] },
  { code: 'ID', name: 'Республика Индонезия', subtitle: 'Индонезия', aliases: ['Indonesia'] },
  { code: 'JO', name: 'Иорданское Хашимитское Королевство', subtitle: 'Иордания', aliases: ['Jordan'] },
  { code: 'IQ', name: 'Республика Ирак', subtitle: 'Ирак', aliases: ['Iraq'] },
  { code: 'IR', name: 'Исламская Республика Иран', subtitle: 'Иран', aliases: ['Iran'] },
  { code: 'IE', name: 'Ирландия', subtitle: 'Ирландия', aliases: ['Ireland', 'Республика Ирландия'] },
  { code: 'IS', name: 'Исландия', subtitle: 'Исландия', aliases: ['Iceland', 'Республика Исландия'] },
  { code: 'ES', name: 'Королевство Испания', subtitle: 'Испания', aliases: ['Spain'] },
  { code: 'IT', name: 'Итальянская Республика', subtitle: 'Италия', aliases: ['Italy'] },
  { code: 'YE', name: 'Йеменская Республика', subtitle: 'Йемен', aliases: ['Yemen'] },
  { code: 'CV', name: 'Республика Кабо-Верде', subtitle: 'Кабо-Верде', aliases: ['Cabo Verde'] },
  { code: 'KZ', name: 'Республика Казахстан', subtitle: 'Казахстан', aliases: ['Kazakhstan', 'РК'] },
  { code: 'KH', name: 'Королевство Камбоджа', subtitle: 'Камбоджа', aliases: ['Cambodia'] },
  { code: 'CM', name: 'Республика Камерун', subtitle: 'Камерун', aliases: ['Cameroon'] },
  { code: 'CA', name: 'Канада', subtitle: 'Канада', aliases: ['Canada'] },
  { code: 'QA', name: 'Государство Катар', subtitle: 'Катар', aliases: ['Qatar'] },
  { code: 'KE', name: 'Республика Кения', subtitle: 'Кения', aliases: ['Kenya'] },
  { code: 'CY', name: 'Республика Кипр', subtitle: 'Кипр', aliases: ['Cyprus'] },
  { code: 'KG', name: 'Кыргызская Республика', subtitle: 'Киргизия', aliases: ['Kyrgyzstan', 'Кыргызстан'] },
  { code: 'KI', name: 'Республика Кирибати', subtitle: 'Кирибати', aliases: ['Kiribati'] },
  { code: 'CN', name: 'Китайская Народная Республика', subtitle: 'Китай', aliases: ['China', 'КНР'] },
  { code: 'CO', name: 'Республика Колумбия', subtitle: 'Колумбия', aliases: ['Colombia'] },
  { code: 'KM', name: 'Союз Коморских Островов', subtitle: 'Коморы', aliases: ['Comoros'] },
  { code: 'CR', name: 'Республика Коста-Рика', subtitle: 'Коста-Рика', aliases: ['Costa Rica'] },
  { code: 'CI', name: 'Республика Кот-д’Ивуар', subtitle: 'Кот-д’Ивуар', aliases: ["Côte d'Ivoire", 'Берег Слоновой Кости'] },
  { code: 'CU', name: 'Республика Куба', subtitle: 'Куба', aliases: ['Cuba'] },
  { code: 'KW', name: 'Государство Кувейт', subtitle: 'Кувейт', aliases: ['Kuwait'] },
  { code: 'LA', name: 'Лаосская Народно-Демократическая Республика', subtitle: 'Лаос', aliases: ['Laos', 'ЛНДР'] },
  { code: 'LV', name: 'Латвийская Республика', subtitle: 'Латвия', aliases: ['Latvia'] },
  { code: 'LS', name: 'Королевство Лесото', subtitle: 'Лесото', aliases: ['Lesotho'] },
  { code: 'LR', name: 'Республика Либерия', subtitle: 'Либерия', aliases: ['Liberia'] },
  { code: 'LB', name: 'Ливанская Республика', subtitle: 'Ливан', aliases: ['Lebanon'] },
  { code: 'LY', name: 'Государство Ливия', subtitle: 'Ливия', aliases: ['Libya'] },
  { code: 'LT', name: 'Литовская Республика', subtitle: 'Литва', aliases: ['Lithuania'] },
  { code: 'LI', name: 'Княжество Лихтенштейн', subtitle: 'Лихтенштейн', aliases: ['Liechtenstein'] },
  { code: 'LU', name: 'Великое Герцогство Люксембург', subtitle: 'Люксембург', aliases: ['Luxembourg'] },
  { code: 'MU', name: 'Республика Маврикий', subtitle: 'Маврикий', aliases: ['Mauritius'] },
  { code: 'MR', name: 'Исламская Республика Мавритания', subtitle: 'Мавритания', aliases: ['Mauritania'] },
  { code: 'MG', name: 'Республика Мадагаскар', subtitle: 'Мадагаскар', aliases: ['Madagascar'] },
  { code: 'MO', name: 'Специальный административный район Макао', subtitle: 'Макао', aliases: ['Macao', 'Аомынь'] },
  { code: 'MW', name: 'Республика Малави', subtitle: 'Малави', aliases: ['Malawi'] },
  { code: 'MY', name: 'Малайзия', subtitle: 'Малайзия', aliases: ['Malaysia'] },
  { code: 'ML', name: 'Республика Мали', subtitle: 'Мали', aliases: ['Mali'] },
  { code: 'MV', name: 'Мальдивская Республика', subtitle: 'Мальдивы', aliases: ['Maldives'] },
  { code: 'MT', name: 'Республика Мальта', subtitle: 'Мальта', aliases: ['Malta'] },
  { code: 'MA', name: 'Королевство Марокко', subtitle: 'Марокко', aliases: ['Morocco'] },
  { code: 'MH', name: 'Республика Маршалловы Острова', subtitle: 'Маршалловы Острова', aliases: ['Marshall Islands'] },
  { code: 'MX', name: 'Мексиканские Соединённые Штаты', subtitle: 'Мексика', aliases: ['Mexico'] },
  { code: 'MZ', name: 'Республика Мозамбик', subtitle: 'Мозамбик', aliases: ['Mozambique'] },
  { code: 'MD', name: 'Республика Молдова', subtitle: 'Молдова', aliases: ['Moldova', 'Молдавия'] },
  { code: 'MC', name: 'Княжество Монако', subtitle: 'Монако', aliases: ['Monaco'] },
  { code: 'MN', name: 'Монголия', subtitle: 'Монголия', aliases: ['Mongolia'] },
  { code: 'MM', name: 'Республика Союз Мьянма', subtitle: 'Мьянма', aliases: ['Myanmar', 'Бирма'] },
  { code: 'NA', name: 'Республика Намибия', subtitle: 'Намибия', aliases: ['Namibia'] },
  { code: 'NR', name: 'Республика Науру', subtitle: 'Науру', aliases: ['Nauru'] },
  { code: 'NP', name: 'Федеративная Демократическая Республика Непал', subtitle: 'Непал', aliases: ['Nepal'] },
  { code: 'NE', name: 'Республика Нигер', subtitle: 'Нигер', aliases: ['Niger'] },
  { code: 'NG', name: 'Федеративная Республика Нигерия', subtitle: 'Нигерия', aliases: ['Nigeria'] },
  { code: 'NL', name: 'Королевство Нидерландов', subtitle: 'Нидерланды', aliases: ['Netherlands', 'Голландия'] },
  { code: 'NI', name: 'Республика Никарагуа', subtitle: 'Никарагуа', aliases: ['Nicaragua'] },
  { code: 'NZ', name: 'Новая Зеландия', subtitle: 'Новая Зеландия', aliases: ['New Zealand'] },
  { code: 'NO', name: 'Королевство Норвегия', subtitle: 'Норвегия', aliases: ['Norway'] },
  {
    code: 'AE',
    name: 'Объединённые Арабские Эмираты',
    subtitle: 'ОАЭ',
    aliases: ['United Arab Emirates', 'UAE', 'Эмираты'],
  },
  { code: 'OM', name: 'Султанат Оман', subtitle: 'Оман', aliases: ['Oman'] },
  { code: 'PK', name: 'Исламская Республика Пакистан', subtitle: 'Пакистан', aliases: ['Pakistan'] },
  { code: 'PW', name: 'Республика Палау', subtitle: 'Палау', aliases: ['Palau'] },
  { code: 'PS', name: 'Государство Палестина', subtitle: 'Палестина', aliases: ['Palestine'] },
  { code: 'PA', name: 'Республика Панама', subtitle: 'Панама', aliases: ['Panama'] },
  { code: 'PG', name: 'Независимое Государство Папуа — Новая Гвинея', subtitle: 'Папуа — Новая Гвинея', aliases: ['Papua New Guinea'] },
  { code: 'PY', name: 'Республика Парагвай', subtitle: 'Парагвай', aliases: ['Paraguay'] },
  { code: 'PE', name: 'Республика Перу', subtitle: 'Перу', aliases: ['Peru'] },
  { code: 'PL', name: 'Республика Польша', subtitle: 'Польша', aliases: ['Poland', 'Polska'] },
  { code: 'PT', name: 'Португальская Республика', subtitle: 'Португалия', aliases: ['Portugal'] },
  { code: 'PR', name: 'Содружество Пуэрто-Рико', subtitle: 'Пуэрто-Рико', aliases: ['Puerto Rico'] },
  { code: 'CG', name: 'Республика Конго', subtitle: 'Республика Конго', aliases: ['Republic of the Congo'] },
  {
    code: 'RU',
    name: 'Российская Федерация',
    subtitle: 'Россия',
    aliases: ['Russia', 'РФ', 'Russian Federation'],
  },
  { code: 'RW', name: 'Республика Руанда', subtitle: 'Руанда', aliases: ['Rwanda'] },
  { code: 'RO', name: 'Румыния', subtitle: 'Румыния', aliases: ['Romania'] },
  { code: 'SV', name: 'Республика Эль-Сальвадор', subtitle: 'Сальвадор', aliases: ['El Salvador'] },
  { code: 'WS', name: 'Независимое Государство Самоа', subtitle: 'Самоа', aliases: ['Samoa'] },
  { code: 'SM', name: 'Республика Сан-Марино', subtitle: 'Сан-Марино', aliases: ['San Marino'] },
  { code: 'ST', name: 'Демократическая Республика Сан-Томе и Принсипи', subtitle: 'Сан-Томе и Принсипи', aliases: ['São Tomé and Príncipe'] },
  { code: 'SA', name: 'Королевство Саудовская Аравия', subtitle: 'Саудовская Аравия', aliases: ['Saudi Arabia', 'КСА'] },
  { code: 'MK', name: 'Республика Северная Македония', subtitle: 'Северная Македония', aliases: ['North Macedonia', 'Македония'] },
  { code: 'SC', name: 'Республика Сейшельские Острова', subtitle: 'Сейшелы', aliases: ['Seychelles'] },
  { code: 'SN', name: 'Республика Сенегал', subtitle: 'Сенегал', aliases: ['Senegal'] },
  { code: 'VC', name: 'Сент-Винсент и Гренадины', subtitle: 'Сент-Винсент и Гренадины', aliases: ['Saint Vincent and the Grenadines'] },
  { code: 'KN', name: 'Федерация Сент-Китс и Невис', subtitle: 'Сент-Китс и Невис', aliases: ['Saint Kitts and Nevis'] },
  { code: 'LC', name: 'Сент-Люсия', subtitle: 'Сент-Люсия', aliases: ['Saint Lucia'] },
  { code: 'RS', name: 'Республика Сербия', subtitle: 'Сербия', aliases: ['Serbia'] },
  { code: 'SG', name: 'Республика Сингапур', subtitle: 'Сингапур', aliases: ['Singapore'] },
  { code: 'SY', name: 'Сирийская Арабская Республика', subtitle: 'Сирия', aliases: ['Syria', 'САР'] },
  { code: 'SK', name: 'Словацкая Республика', subtitle: 'Словакия', aliases: ['Slovakia'] },
  { code: 'SI', name: 'Республика Словения', subtitle: 'Словения', aliases: ['Slovenia'] },
  {
    code: 'US',
    name: 'Соединённые Штаты Америки',
    subtitle: 'США',
    aliases: ['United States', 'USA', 'Америка', 'Соединенные Штаты'],
  },
  { code: 'SB', name: 'Соломоновы Острова', subtitle: 'Соломоновы Острова', aliases: ['Solomon Islands'] },
  { code: 'SO', name: 'Федеративная Республика Сомали', subtitle: 'Сомали', aliases: ['Somalia'] },
  { code: 'SD', name: 'Республика Судан', subtitle: 'Судан', aliases: ['Sudan'] },
  { code: 'SR', name: 'Республика Суринам', subtitle: 'Суринам', aliases: ['Suriname'] },
  { code: 'SL', name: 'Республика Сьерра-Леоне', subtitle: 'Сьерра-Леоне', aliases: ['Sierra Leone'] },
  { code: 'TJ', name: 'Республика Таджикистан', subtitle: 'Таджикистан', aliases: ['Tajikistan'] },
  { code: 'TH', name: 'Королевство Таиланд', subtitle: 'Таиланд', aliases: ['Thailand', 'Тайланд'] },
  { code: 'TW', name: 'Тайвань', subtitle: 'Тайвань', aliases: ['Taiwan'] },
  { code: 'TZ', name: 'Объединённая Республика Танзания', subtitle: 'Танзания', aliases: ['Tanzania'] },
  { code: 'TG', name: 'Тоголезская Республика', subtitle: 'Того', aliases: ['Togo'] },
  { code: 'TO', name: 'Королевство Тонга', subtitle: 'Тонга', aliases: ['Tonga'] },
  { code: 'TT', name: 'Республика Тринидад и Тобаго', subtitle: 'Тринидад и Тобаго', aliases: ['Trinidad and Tobago'] },
  { code: 'TV', name: 'Тувалу', subtitle: 'Тувалу', aliases: ['Tuvalu'] },
  { code: 'TN', name: 'Тунисская Республика', subtitle: 'Тунис', aliases: ['Tunisia'] },
  { code: 'TM', name: 'Туркменистан', subtitle: 'Туркменистан', aliases: ['Turkmenistan', 'Туркмения'] },
  { code: 'TR', name: 'Турецкая Республика', subtitle: 'Турция', aliases: ['Turkey', 'Türkiye'] },
  { code: 'UG', name: 'Республика Уганда', subtitle: 'Уганда', aliases: ['Uganda'] },
  { code: 'UZ', name: 'Республика Узбекистан', subtitle: 'Узбекистан', aliases: ['Uzbekistan'] },
  { code: 'UA', name: 'Украина', subtitle: 'Украина', aliases: ['Ukraine'] },
  { code: 'UY', name: 'Восточная Республика Уругвай', subtitle: 'Уругвай', aliases: ['Uruguay'] },
  { code: 'FM', name: 'Федеративные Штаты Микронезии', subtitle: 'Микронезия', aliases: ['Micronesia'] },
  { code: 'FJ', name: 'Республика Фиджи', subtitle: 'Фиджи', aliases: ['Fiji'] },
  { code: 'PH', name: 'Республика Филиппины', subtitle: 'Филиппины', aliases: ['Philippines'] },
  { code: 'FI', name: 'Финляндская Республика', subtitle: 'Финляндия', aliases: ['Finland'] },
  { code: 'FR', name: 'Французская Республика', subtitle: 'Франция', aliases: ['France'] },
  { code: 'HR', name: 'Республика Хорватия', subtitle: 'Хорватия', aliases: ['Croatia'] },
  { code: 'CF', name: 'Центральноафриканская Республика', subtitle: 'ЦАР', aliases: ['Central African Republic'] },
  { code: 'TD', name: 'Республика Чад', subtitle: 'Чад', aliases: ['Chad'] },
  { code: 'ME', name: 'Черногория', subtitle: 'Черногория', aliases: ['Montenegro'] },
  { code: 'CZ', name: 'Чешская Республика', subtitle: 'Чехия', aliases: ['Czechia'] },
  { code: 'CL', name: 'Республика Чили', subtitle: 'Чили', aliases: ['Chile'] },
  { code: 'CH', name: 'Швейцарская Конфедерация', subtitle: 'Швейцария', aliases: ['Switzerland'] },
  { code: 'SE', name: 'Королевство Швеция', subtitle: 'Швеция', aliases: ['Sweden'] },
  { code: 'LK', name: 'Демократическая Социалистическая Республика Шри-Ланка', subtitle: 'Шри-Ланка', aliases: ['Sri Lanka'] },
  { code: 'EC', name: 'Республика Эквадор', subtitle: 'Эквадор', aliases: ['Ecuador'] },
  { code: 'GQ', name: 'Республика Экваториальная Гвинея', subtitle: 'Экваториальная Гвинея', aliases: ['Equatorial Guinea'] },
  { code: 'ER', name: 'Государство Эритрея', subtitle: 'Эритрея', aliases: ['Eritrea'] },
  { code: 'SZ', name: 'Королевство Эсватини', subtitle: 'Эсватини', aliases: ['Eswatini', 'Свазиленд'] },
  { code: 'EE', name: 'Эстонская Республика', subtitle: 'Эстония', aliases: ['Estonia'] },
  { code: 'ET', name: 'Федеративная Демократическая Республика Эфиопия', subtitle: 'Эфиопия', aliases: ['Ethiopia'] },
  { code: 'ZA', name: 'Южно-Африканская Республика', subtitle: 'ЮАР', aliases: ['South Africa'] },
  { code: 'KR', name: 'Республика Корея', subtitle: 'Южная Корея', aliases: ['South Korea', 'Корея'] },
  { code: 'SS', name: 'Республика Южный Судан', subtitle: 'Южный Судан', aliases: ['South Sudan'] },
  { code: 'JM', name: 'Ямайка', subtitle: 'Ямайка', aliases: ['Jamaica'] },
  { code: 'JP', name: 'Япония', subtitle: 'Япония', aliases: ['Japan'] },
  { code: 'KP', name: 'Корейская Народно-Демократическая Республика', subtitle: 'Северная Корея', aliases: ['North Korea', 'КНДР', 'DPRK'] },
  { code: 'XK', name: 'Республика Косово', subtitle: 'Косово', aliases: ['Kosovo'] },
  { code: 'AX', name: 'Аландские острова', subtitle: 'Аландские острова', aliases: ['Aland', 'Åland Islands'] },
  { code: 'AS', name: 'Американское Самоа', subtitle: 'Американское Самоа', aliases: ['American Samoa'] },
  { code: 'BQ', name: 'Бонайре, Синт-Эстатиус и Саба', subtitle: 'Бонайре', aliases: ['Bonaire', 'Caribbean Netherlands', 'Карибские Нидерланды'] },
  { code: 'VG', name: 'Британские Виргинские острова', subtitle: 'Британские Виргинские острова', aliases: ['British Virgin Islands', 'BVI'] },
  { code: 'VI', name: 'Виргинские острова США', subtitle: 'Виргинские острова США', aliases: ['US Virgin Islands', 'USVI'] },
  { code: 'GG', name: 'Бейливик Гернси', subtitle: 'Гернси', aliases: ['Guernsey', 'Bailiwick of Guernsey'] },
  { code: 'GI', name: 'Гибралтар', subtitle: 'Гибралтар', aliases: ['Gibraltar'] },
  { code: 'GU', name: 'Гуам', subtitle: 'Гуам', aliases: ['Guam'] },
  { code: 'JE', name: 'Бейливик Джерси', subtitle: 'Джерси', aliases: ['Jersey', 'Bailiwick of Jersey'] },
  { code: 'KY', name: 'Каймановы острова', subtitle: 'Каймановы острова', aliases: ['Cayman Islands'] },
  { code: 'CC', name: 'Кокосовые (Килинг) острова', subtitle: 'Кокосовые острова', aliases: ['Cocos Islands', 'Keeling Islands'] },
  { code: 'CW', name: 'Кюрасао', subtitle: 'Кюрасао', aliases: ['Curacao', 'Curaçao'] },
  { code: 'MS', name: 'Монтсеррат', subtitle: 'Монтсеррат', aliases: ['Montserrat'] },
  { code: 'NU', name: 'Ниуэ', subtitle: 'Ниуэ', aliases: ['Niue'] },
  { code: 'NC', name: 'Новая Каледония', subtitle: 'Новая Каледония', aliases: ['New Caledonia'] },
  { code: 'IM', name: 'Остров Мэн', subtitle: 'Остров Мэн', aliases: ['Isle of Man'] },
  { code: 'NF', name: 'Остров Норфолк', subtitle: 'Остров Норфолк', aliases: ['Norfolk Island'] },
  { code: 'CX', name: 'Остров Рождества', subtitle: 'Остров Рождества', aliases: ['Christmas Island'] },
  { code: 'CK', name: 'Острова Кука', subtitle: 'Острова Кука', aliases: ['Cook Islands'] },
  { code: 'PN', name: 'Острова Питкэрн', subtitle: 'Питкэрн', aliases: ['Pitcairn Islands'] },
  { code: 'TC', name: 'Острова Теркс и Кайкос', subtitle: 'Теркс и Кайкос', aliases: ['Turks and Caicos Islands'] },
  { code: 'MP', name: 'Содружество Северных Марианских Островов', subtitle: 'Северные Марианские острова', aliases: ['Northern Mariana Islands'] },
  { code: 'SX', name: 'Синт-Мартен', subtitle: 'Синт-Мартен', aliases: ['Sint Maarten', 'Saint Martin'] },
  { code: 'TK', name: 'Токелау', subtitle: 'Токелау', aliases: ['Tokelau'] },
  { code: 'WF', name: 'Территория островов Уоллис и Футуна', subtitle: 'Уоллис и Футуна', aliases: ['Wallis and Futuna'] },
  { code: 'FO', name: 'Фарерские острова', subtitle: 'Фарерские острова', aliases: ['Faroe Islands'] },
  { code: 'FK', name: 'Фолклендские (Мальвинские) острова', subtitle: 'Фолклендские острова', aliases: ['Falkland Islands', 'Мальвинские острова'] },
  { code: 'PF', name: 'Французская Полинезия', subtitle: 'Французская Полинезия', aliases: ['French Polynesia', 'Таити'] },
];

export const CITIZENSHIPS: readonly CitizenshipOption[] = [...RAW_CITIZENSHIPS].sort(
  (a, b) => a.name.localeCompare(b.name, 'ru'),
);

export const CITIZENSHIP_BY_CODE: Readonly<Record<string, CitizenshipOption>> =
  CITIZENSHIPS.reduce<Record<string, CitizenshipOption>>((acc, item) => {
    acc[item.code] = item;
    return acc;
  }, {});

const LOOKUP_BY_TOKEN = new Map<string, string>();
for (const item of CITIZENSHIPS) {
  LOOKUP_BY_TOKEN.set(normalizeSearchToken(item.code), item.code);
  LOOKUP_BY_TOKEN.set(normalizeSearchToken(item.name), item.code);
  LOOKUP_BY_TOKEN.set(normalizeSearchToken(item.subtitle), item.code);
  if (item.aliases) {
    for (const alias of item.aliases) {
      LOOKUP_BY_TOKEN.set(normalizeSearchToken(alias), item.code);
    }
  }
}

/**
 * Parses a comma-separated string of citizenship names, ISO codes, or aliases
 * into a deduplicated array of ISO 3166-1 alpha-2 codes in original order.
 */
export function parseCitizenshipsString(value: string | null | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(',')) {
    const token = normalizeSearchToken(part);
    if (!token) continue;
    const matchedCode = LOOKUP_BY_TOKEN.get(token);
    if (matchedCode && !seen.has(matchedCode)) {
      seen.add(matchedCode);
      result.push(matchedCode);
    }
  }
  return result;
}

/**
 * Formats ISO 3166-1 alpha-2 codes into a deduplicated comma-separated
 * string of official Russian state names.
 */
export function formatCitizenshipsCodes(codes: Iterable<string>): string {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of codes) {
    const normalized = raw.trim().toUpperCase();
    if (seen.has(normalized)) continue;
    const option = CITIZENSHIP_BY_CODE[normalized];
    if (option) {
      seen.add(normalized);
      names.push(option.name);
    }
  }
  return names.join(', ');
}

/**
 * Filters the citizenship catalog by official Russian name, short subtitle,
 * ISO code, or aliases (with `ё`/`е` normalization).
 */
export function filterCitizenships(query: string): readonly CitizenshipOption[] {
  const normalized = normalizeSearchToken(query);
  if (!normalized) return CITIZENSHIPS;
  return CITIZENSHIPS.filter(item => {
    if (normalizeSearchToken(item.name).includes(normalized)) return true;
    if (normalizeSearchToken(item.subtitle).includes(normalized)) return true;
    if (normalizeSearchToken(item.code).includes(normalized)) return true;
    if (
      item.aliases?.some(alias =>
        normalizeSearchToken(alias).includes(normalized),
      )
    ) {
      return true;
    }
    return false;
  });
}
