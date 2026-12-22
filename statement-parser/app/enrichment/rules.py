import json
import re
from pathlib import Path

_DATA_PATH = Path(__file__).with_name("rules_data.json")
_DATA: dict = json.loads(_DATA_PATH.read_text(encoding="utf-8"))

GENERIC_CATEGORY_NAMES: frozenset[str] = frozenset(_DATA["generic_category_names"])
LEADING_NOISE_PREFIXES: tuple[str, ...] = tuple(_DATA["leading_noise_prefixes"])
AGGREGATOR_MERCHANTS: frozenset[str] = frozenset(_DATA["aggregator_merchants"])

CATEGORY_BUCKET_ALIASES: dict[str, tuple[str, ...]] = {
    k: tuple(v) for k, v in _DATA["category_bucket_aliases"].items()
}
MCC_TO_BUCKET: dict[str, str] = dict(_DATA["mcc_to_bucket"])
SHOPPING_REFUND_MERCHANTS: tuple[str, ...] = tuple(_DATA["shopping_refund_merchants"])
EXACT_MERCHANT_BUCKETS: dict[str, str] = dict(_DATA["exact_merchant_buckets"])

_OPERATION_KIND_BUCKETS: tuple[tuple[tuple[str, ...], str], ...] = tuple(
    (tuple(tokens), bucket) for tokens, bucket in _DATA["operation_kind_buckets"]
)
_STEM_KEYWORDS: frozenset[str] = frozenset(_DATA["stem_keywords"])


def _compile_bucket_pattern(keywords: tuple[str, ...]) -> re.Pattern[str]:
    parts: list[str] = []
    for kw in keywords:
        escaped = re.escape(kw)
        if kw in _STEM_KEYWORDS:
            parts.append(rf"(?<![a-zа-я0-9]){escaped}")
        else:
            parts.append(rf"(?<![a-zа-я0-9]){escaped}(?![a-zа-я0-9])")
    return re.compile("|".join(parts), re.IGNORECASE)


KEYWORD_BUCKET_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (_compile_bucket_pattern(tuple(kws)), bucket) for kws, bucket in _DATA["keyword_buckets"]
]

LATIN_DIACRITICS_TRANS = str.maketrans(
    {
        "ё": "е",
        "ż": "z",
        "ź": "z",
        "ł": "l",
        "ą": "a",
        "ć": "c",
        "ę": "e",
        "ń": "n",
        "ó": "o",
        "ś": "s",
        "ä": "a",
        "ö": "o",
        "ü": "u",
        "ß": "ss",
        "é": "e",
        "è": "e",
        "ê": "e",
        "á": "a",
        "à": "a",
        "ç": "c",
    }
)
