import re
from dataclasses import dataclass, field


@dataclass
class MaskingResult:
    masked_text: str
    counts: dict[str, int] = field(default_factory=dict)


PII_RULES: list[tuple[str, re.Pattern[str], str]] = [
    ("IBAN", re.compile(r"\bBY\d{2}[A-Z0-9]{20,26}\b"), "[IBAN]"),
    ("RU_ACCOUNT", re.compile(r"\b408\d{2}\s?\d{3}\s?\d{5}\s?\d{7}\b"), "[ACCOUNT_NUM]"),
    ("PERSONAL_ID", re.compile(r"\b\d{7}[A-ZА-Я]\d{3}[A-ZА-Я]{2}\d\b"), "[PERSONAL_ID]"),
    ("PASSPORT", re.compile(r"\b(?:MP|MC|KB|BM|HB|KH|AB|МР|МС|КВ)\s?\d{7}\b"), "[PASSPORT]"),
    ("CARD_NUMBER", re.compile(r"\b\d{1,4}[\s\*]{4,14}\d{4}\b"), "[CARD_MASKED]"),
    (
        "CLIENT_NAME",
        re.compile(r"(?im)(Клиент|Владелец\s+сч[её]та)\s*[:|]\s*([^\n|]+)"),
        r"\1: [CLIENT_NAME]",
    ),
    (
        "ADDRESS",
        re.compile(r"(?im)(Адрес(?:\s+регистрации)?)\s*[:|]\s*([^\n|]+)"),
        r"\1: [ADDRESS]",
    ),
]


def mask_pii(text: str) -> MaskingResult:
    masked = text
    counts: dict[str, int] = {}

    for name, pattern, replacement in PII_RULES:
        masked, n = pattern.subn(replacement, masked)
        if n > 0:
            counts[name] = n

    return MaskingResult(masked_text=masked, counts=counts)
