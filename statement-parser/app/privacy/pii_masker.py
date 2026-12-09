import re
from dataclasses import dataclass, field


@dataclass
class MaskingResult:
    masked_text: str
    counts: dict[str, int] = field(default_factory=dict)


PII_RULES: list[tuple[str, re.Pattern[str], str]] = [
    # Universal IBAN (BY, LT, PL, DE, GB, FR, ES, NL, EE, LV, IE, etc. — 15..34 chars, optional spaces)
    (
        "IBAN",
        re.compile(
            r"\b(?:BY|LT|PL|DE|GB|FR|ES|IT|NL|BE|AT|CH|CZ|SK|EE|LV|IE|LU|PT|SE|NO|DK|FI|RO|BG|HU|HR|SI|GR|CY|MT|UA|KZ|GE)"
            r"\d{2}(?:[\s-]?[A-Z0-9]{4}){2,7}(?:[\s-]?[A-Z0-9]{1,4})?\b"
        ),
        "[IBAN]",
    ),
    ("RU_ACCOUNT", re.compile(r"\b408\d{2}\s?\d{3}\s?\d{5}\s?\d{7}\b"), "[ACCOUNT_NUM]"),
    ("PERSONAL_ID", re.compile(r"\b\d{7}[A-ZА-Я]\d{3}[A-ZА-Я]{2}\d\b"), "[PERSONAL_ID]"),
    ("PASSPORT", re.compile(r"\b(?:MP|MC|KB|BM|HB|KH|AB|МР|МС|КВ)\s?\d{7}\b"), "[PASSPORT]"),
    (
        "CARD_NUMBER",
        re.compile(r"\b(?:\d{1,6}[\s*]*\*{3,}[\s*]*\d{4}|(?:\d{4}[-\s]){3}\d{4})\b"),
        "[CARD_MASKED]",
    ),
    (
        "EMAIL",
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        "[EMAIL]",
    ),
    (
        "PHONE",
        re.compile(r"(?<!\d)\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{2,4}[\s-]?\d{2,4}(?:[\s-]?\d{2,4})?(?!\d)"),
        "[PHONE]",
    ),
    (
        "CLIENT_NAME",
        re.compile(
            r"(?im)(Клиент|Владелец\s+сч[её]та|Account\s+holder|Client\s+name)\s*[:|]\s*([^\n|]+)"
        ),
        r"\1: [CLIENT_NAME]",
    ),
    (
        "ADDRESS",
        re.compile(
            r"(?im)(Адрес(?:\s+регистрации)?|Residential\s+address|Address)\s*[:|]\s*([^\n|]+)"
        ),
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
