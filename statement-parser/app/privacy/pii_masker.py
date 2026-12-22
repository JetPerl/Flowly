import re
from dataclasses import dataclass, field


@dataclass
class MaskingResult:
    masked_text: str
    counts: dict[str, int] = field(default_factory=dict)


# All IBAN-issuing countries (ISO 3166-1 alpha-2)
_IBAN_COUNTRIES = (
    "AD|AE|AL|AT|AZ|BA|BE|BG|BH|BI|BR|BY|CH|CR|CY|CZ|DE|DJ|DK|DO|EE|EG|ES|FI|FO|FR|"
    "GB|GE|GI|GL|GR|GT|HR|HU|IE|IL|IQ|IS|IT|JO|KW|KZ|LB|LC|LI|LT|LU|LV|LY|MC|MD|ME|"
    "MK|MR|MT|MU|NL|NO|OM|PK|PL|PS|PT|QA|RO|RS|SA|SC|SD|SE|SI|SK|SM|SO|ST|SV|TL|TN|"
    "TR|UA|VA|VG|XK|YE"
)

IBAN_RE = re.compile(
    rf"\b(?:{_IBAN_COUNTRIES})\d{{2}}(?:[\s-]?[A-Z0-9]{{4}}){{2,7}}(?:[\s-]?[A-Z0-9]{{1,4}})?\b"
)

# Russian 20-digit bank accounts (407/408/409/423/426):
# supports contiguous, 5-3-5-7, and standard Sberbank 5-3-1-4-7 formats
RU_ACCOUNT_RE = re.compile(
    r"\b(?:40[789]|42[36])\d{2}(?:\s?\d{3}\s?\d\s?\d{4}\s?\d{7}|\s?\d{3}\s?\d{5}\s?\d{7})\b"
)

PERSONAL_ID_RE = re.compile(r"\b\d{7}[A-ZА-Я]\d{3}[A-ZА-Я]{2}\d\b")
PASSPORT_RE = re.compile(r"\b(?:MP|MC|KB|BM|HB|KH|AB|МР|МС|КВ)\s?\d{7}\b")

# Card numbers:
# 1) Masked with prefix + stars/bullets + last 4 (e.g. 4276 **** **** 1234, 4***********2693)
# 2) Grouped 16 digits (4276 1234 5678 9012 / 4276-1234-5678-9012)
# 3) Contiguous 16 digits starting with Visa/MC/Mir/Discover/Amex BINs
# 4) Short masked tail (****4896, ••••4896)
CARD_NUMBER_RE = re.compile(
    r"(?:"
    r"\b\d{1,6}[\s*•]*[*•]{3,}[\s*•]*\d{4}\b"
    r"|\b(?:\d{4}[-\s]){3}\d{4}\b"
    r"|\b(?:4\d{15}|5[1-5]\d{14}|220[0-4]\d{12}|6(?:011|5\d{2})\d{12})\b"
    r"|(?<!\d)[*•]{4}\d{4}\b"
    r")"
)

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(
    r"(?<!\d)\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{2,4}[\s-]?\d{2,4}(?:[\s-]?\d{2,4})?(?!\d)"
)

PII_RULES: list[tuple[str, re.Pattern[str], str]] = [
    ("IBAN", IBAN_RE, "[IBAN]"),
    ("RU_ACCOUNT", RU_ACCOUNT_RE, "[ACCOUNT_NUM]"),
    ("PERSONAL_ID", PERSONAL_ID_RE, "[PERSONAL_ID]"),
    ("PASSPORT", PASSPORT_RE, "[PASSPORT]"),
    ("CARD_NUMBER", CARD_NUMBER_RE, "[CARD_MASKED]"),
    ("EMAIL", EMAIL_RE, "[EMAIL]"),
    ("PHONE", PHONE_RE, "[PHONE]"),
    (
        "CLIENT_NAME",
        re.compile(
            r"(?im)(Клиент|Владелец\s+сч[её]та|ФИО|Account\s+holder|Client\s+name|Customer\s+name|"
            r"Właściciel(?:\s+konta)?|Klient|Kontoinhaber|Titulaire)\s*[:|]\s*([^\n|]+)"
        ),
        r"\1: [CLIENT_NAME]",
    ),
    (
        "ADDRESS",
        re.compile(
            r"(?im)(Адрес(?:\s+регистрации)?|Residential\s+address|Address|Adres|Adresse|Dirección)\s*[:|]\s*([^\n|]+)"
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
