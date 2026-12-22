import re

ISO_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")

# Full active ISO-4217 currency registry for strict validation
ISO_4217_CURRENCIES: frozenset[str] = frozenset(
    {
        "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN",
        "BAM", "BBD", "BDT", "BGN", "BHD", "BIF", "BMD", "BND", "BOB", "BRL",
        "BSD", "BTN", "BWP", "BYN", "BZD", "CAD", "CDF", "CHF", "CLP", "CNY",
        "COP", "CRC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP",
        "ERN", "ETB", "EUR", "FJD", "FKP", "GBP", "GEL", "GHS", "GIP", "GMD",
        "GNF", "GTQ", "GYD", "HKD", "HNL", "HRK", "HTG", "HUF", "IDR", "ILS",
        "INR", "IQD", "IRR", "ISK", "JMD", "JOD", "JPY", "KES", "KGS", "KHR",
        "KMF", "KPW", "KRW", "KWD", "KYD", "KZT", "LAK", "LBP", "LKR", "LRD",
        "LSL", "LYD", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MRU",
        "MUR", "MVR", "MWK", "MXN", "MYR", "MZN", "NAD", "NGN", "NIO", "NOK",
        "NPR", "NZD", "OMR", "PAB", "PEN", "PGK", "PHP", "PKR", "PLN", "PYG",
        "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR", "SDG", "SEK",
        "SGD", "SHP", "SLE", "SOS", "SRD", "SSP", "STN", "SYP", "SZL", "THB",
        "TJS", "TMT", "TND", "TOP", "TRY", "TTD", "TWD", "TZS", "UAH", "UGX",
        "USD", "UYU", "UZS", "VES", "VND", "VUV", "WST", "XAF", "XCD", "XOF",
        "XPF", "YER", "ZAR", "ZMW", "ZWL",
    }
)

# High-frequency currencies used for inline free-text extraction (avoids false positives on English words like ALL/TOP/CUP/PEN)
SUPPORTED_CURRENCIES: frozenset[str] = frozenset(
    {
        "AED", "AMD", "ARS", "AUD", "AZN", "BGN", "BRL", "BYN", "CAD", "CHF",
        "CLP", "CNY", "COP", "CZK", "DKK", "EGP", "EUR", "GBP", "GEL", "HKD",
        "HRK", "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KGS", "KRW", "KWD",
        "KZT", "MDL", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "QAR", "RON",
        "RSD", "RUB", "SAR", "SEK", "SGD", "THB", "TJS", "TRY", "TWD", "UAH",
        "USD", "UZS", "VND", "ZAR",
    }
)

# OCR / Cyrillic-Greek-Latin homoglyph fixes for currency codes
CURRENCY_HOMOGLYPH_REPLACEMENTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"(?<![A-Za-zА-Яа-я])[B\u0392\u0412][Y\u03a5\u0423][N\u039d\u041d](?![A-Za-zА-Яа-я])"),
        "BYN",
    ),
    (
        re.compile(r"\b(?:ВУМ|ВУN|BYM|BУN|ВYN|ВУН)\b"),
        "BYN",
    ),
    (
        re.compile(r"\b(?:RUВ|RUV|РУВ|RПB)\b"),
        "RUB",
    ),
)

_SYMBOL_TO_ISO: dict[str, str] = {
    "РУБ": "RUB",
    "РУБ.": "RUB",
    "Р.": "RUB",
    "₽": "RUB",
    "RUR": "RUB",
    "BYR": "BYN",
    "€": "EUR",
    "$": "USD",
    "US$": "USD",
    "CA$": "CAD",
    "A$": "AUD",
    "NZ$": "NZD",
    "HK$": "HKD",
    "S$": "SGD",
    "R$": "BRL",
    "£": "GBP",
    "ЗЛ": "PLN",
    "ЗЛ.": "PLN",
    "ZŁ": "PLN",
    "ZL": "PLN",
    "₴": "UAH",
    "ГРН": "UAH",
    "ГРН.": "UAH",
    "₸": "KZT",
    "₺": "TRY",
    "¥": "JPY",
    "KČ": "CZK",
    "KC": "CZK",
    "FR": "CHF",
    "FR.": "CHF",
    "SFR": "CHF",
    "₪": "ILS",
    "₹": "INR",
    "₩": "KRW",
    "฿": "THB",
    "₫": "VND",
    "₱": "PHP",
    "FT": "HUF",
    "LEI": "RON",
    "ЛВ": "BGN",
    "ЛВ.": "BGN",
}

_HOMOGLYPH_CHAR_TRANS = str.maketrans(
    {
        "\u0392": "B",  # Greek Beta
        "\u0412": "B",  # Cyrillic В
        "\u03a5": "Y",  # Greek Upsilon
        "\u0423": "Y",  # Cyrillic У
        "\u039d": "N",  # Greek Nu
        "\u041d": "N",  # Cyrillic Н
        "\u0420": "P",  # Cyrillic Р
        "\u0415": "E",  # Cyrillic Е
        "\u0410": "A",  # Cyrillic А
        "\u041a": "K",  # Cyrillic К
        "\u0421": "C",  # Cyrillic С
        "\u0422": "T",  # Cyrillic Т
        "\u041c": "M",  # Cyrillic М
        "\u041e": "O",  # Cyrillic О
    }
)


def is_valid_iso_currency(raw: str | None) -> bool:
    if not raw:
        return False
    stripped = raw.strip().upper().translate(_HOMOGLYPH_CHAR_TRANS)
    return stripped in ISO_4217_CURRENCIES


def normalize_currency_homoglyphs(text: str) -> str:
    cleaned = text
    for pattern, repl in CURRENCY_HOMOGLYPH_REPLACEMENTS:
        cleaned = pattern.sub(repl, cleaned)
    return cleaned


def normalize_currency(raw: str | None, fallback: str) -> str:
    if raw:
        stripped = raw.strip().upper()
        if stripped in _SYMBOL_TO_ISO:
            return _SYMBOL_TO_ISO[stripped]

        transliterated = stripped.translate(_HOMOGLYPH_CHAR_TRANS)
        if transliterated in _SYMBOL_TO_ISO:
            return _SYMBOL_TO_ISO[transliterated]
        if ISO_CURRENCY_RE.match(transliterated) and transliterated in ISO_4217_CURRENCIES:
            return transliterated

    fb = (fallback or "BYN").strip().upper()
    if fb in _SYMBOL_TO_ISO:
        return _SYMBOL_TO_ISO[fb]
    fb_trans = fb.translate(_HOMOGLYPH_CHAR_TRANS)
    if ISO_CURRENCY_RE.match(fb_trans) and fb_trans in ISO_4217_CURRENCIES:
        return fb_trans
    return "BYN"
