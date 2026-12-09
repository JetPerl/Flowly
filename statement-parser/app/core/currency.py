import re

ISO_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")

SUPPORTED_CURRENCIES: frozenset[str] = frozenset(
    {
        "BYN",
        "RUB",
        "USD",
        "EUR",
        "PLN",
        "GBP",
        "CHF",
        "CNY",
        "KZT",
        "UAH",
        "CZK",
        "TRY",
        "AED",
        "CAD",
        "AUD",
        "GEL",
        "RSD",
        "JPY",
        "HUF",
        "SEK",
        "NOK",
        "DKK",
        "RON",
        "BGN",
        "ILS",
        "AMD",
        "AZN",
        "UZS",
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
    "€": "EUR",
    "$": "USD",
    "US$": "USD",
    "£": "GBP",
    "ЗЛ": "PLN",
    "ЗЛ.": "PLN",
    "ZŁ": "PLN",
    "ZL": "PLN",
    "₴": "UAH",
    "₸": "KZT",
    "₺": "TRY",
    "¥": "JPY",
    "KČ": "CZK",
    "KC": "CZK",
    "FR": "CHF",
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
        if ISO_CURRENCY_RE.match(transliterated):
            return transliterated

    fb = (fallback or "BYN").strip().upper()
    if fb in _SYMBOL_TO_ISO:
        return _SYMBOL_TO_ISO[fb]
    fb_trans = fb.translate(_HOMOGLYPH_CHAR_TRANS)
    return fb_trans[:3] if len(fb_trans) >= 3 else "BYN"
