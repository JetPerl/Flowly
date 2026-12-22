import re

from app.core.dates import parse_textual_date, resolve_month_number
from app.core.money import extract_symbol_amounts

_OPENING_LABEL_RE = re.compile(
    r"(?:остаток\s+на\s+начало|баланс\s+на\s+начало|начальный\s+баланс|входящий\s+остаток|"
    r"opening\s+balance|starting\s+balance|saldo\s+początkowe|anfangssaldo)(?:\s+периода)?",
    re.IGNORECASE,
)
_CLOSING_LABEL_RE = re.compile(
    r"(?:остаток\s+на\s+конец|баланс\s+на\s+конец|конечный\s+баланс|исходящий\s+остаток|"
    r"closing\s+balance|ending\s+balance|saldo\s+końcowe|endsaldo)(?:\s+периода)?",
    re.IGNORECASE,
)
_DATE_STRIP_RE = re.compile(r"\b(?:\d{2}[./]\d{2}[./]\d{4}|\d{4}-\d{2}-\d{2})\b")
_ALLOWED_BETWEEN_LABEL_AND_AMT_RE = re.compile(r"^[\s:|,;()\-–—]*$")

# Explicit status-column rejection tokens (safe on status columns)
REJECTED_STATUS_TOKENS: tuple[str, ...] = (
    "отклон",
    "отмен",
    "declin",
    "fail",
    "cancel",
    "ошиб",
    "reverted",
    "reversed",
    "odrzucon",
    "anulowan",
)

# Stricter phrases safe to run on free-form merchant/description text without false positives
EXPLICIT_REJECTED_DESC_PHRASES: tuple[str, ...] = (
    "операция отклонена",
    "платеж отклонен",
    "платёж отклонён",
    "отклонено банком",
    "отменена банком",
    "transaction declined",
    "payment declined",
    "payment failed",
    "transaction failed",
    "transaction reverted",
    "status: declined",
    "status: failed",
    "status: reverted",
    "transakcja odrzucona",
)

# Expense phrases that contain words from INCOMING_OP_HINTS
EXPLICIT_EXPENSE_OVERRIDES: tuple[str, ...] = (
    "пополнение телефона",
    "пополнение проездного",
    "пополнение мобильн",
    "возврат кредита",
    "погашение кредита",
    "оплата кредита",
    "комиссия",
    "fee",
    "opłata",
)

INCOMING_OP_HINTS: tuple[str, ...] = (
    "пополнение",
    "зачисление",
    "поступление",
    "получение средств",
    "внесение наличных",
    "credit",
    "возврат",
    "refund",
    "vklad-karta",
    "перевод от",
    "перевод, отправитель",
    "money-back",
    "мани-бэк",
    "вознаграждение",
    "кэшбэк",
    "кешбэк",
    "cashback",
    "top-up",
    "top up",
    "doładowanie",
)

EXPENSE_OP_HINTS: tuple[str, ...] = (
    "безналичная операция",
    "отправление средств",
    "банкомат",
    "оплата",
    "списание",
    "выдача",
    "покупка",
    "комиссия",
    "платеж",
    "платёж",
    "перевод на",
    "перевод с кошелька",
    "перевод с карты",
    "перевод, получатель",
    "withdrawal",
    "purchase",
)

_PERIOD_NUMERIC_RE = re.compile(
    r"(?:период|с|from|period|za\s+okres|od)\s*[:\s|]*(\d{2}[./]\d{2}[./]\d{4}|\d{4}-\d{2}-\d{2})\s*(?:[-–—]+|\s+(?:по|to|do|–|-)\s+)\s*(\d{2}[./]\d{2}[./]\d{4}|\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)

_PERIOD_TEXTUAL_DAY_FIRST_RE = re.compile(
    r"\b(?:с|from|od)?\s*(\d{1,2})\.?\s+([a-zа-яёąćęłńóśźżäöü]{3,14})\.?\s+(\d{4})\s*(?:г\.?|r\.?)?"
    r"\s*(?:по|to|do|[-–—])\s*"
    r"(\d{1,2})\.?\s+([a-zа-яёąćęłńóśźżäöü]{3,14})\.?\s+(\d{4})\s*(?:г\.?|r\.?)?",
    re.IGNORECASE,
)

_PERIOD_TEXTUAL_US_RE = re.compile(
    r"\b([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})\s*(?:to|[-–—])\s*([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})\b",
    re.IGNORECASE,
)


def is_rejected_status(text: str) -> bool:
    """Checks explicit status values (or rejected status tags)."""
    low = text.lower().strip()
    return any(tok in low for tok in REJECTED_STATUS_TOKENS)


def is_rejected_description(text: str) -> bool:
    """Checks free-form descriptions using explicit multi-word phrases to avoid false deletions."""
    low = " ".join(text.lower().split())
    return any(phrase in low for phrase in EXPLICIT_REJECTED_DESC_PHRASES)


def clean_city(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = re.sub(r"\b(?:BLR|RUS|POL|USA|EUR|LTU|DEU|GBR|FRA|ESP|NLD|CZE)\b", "", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b(?:G\.|Г\.|g\s+|d\.|GOROD\s+|AG\.)\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = " ".join(cleaned.strip(" ,|").split())
    low = cleaned.lower()
    if not cleaned or cleaned.isdigit() or "online servic" in low or low.startswith("www."):
        return None
    return cleaned


def extract_period(text: str) -> tuple[str | None, str | None]:
    head = text[:3500]
    m = _PERIOD_NUMERIC_RE.search(head)
    if m:
        return m.group(1), m.group(2)

    m_txt = _PERIOD_TEXTUAL_DAY_FIRST_RE.search(head)
    if m_txt:
        d1, mon1, y1, d2, mon2, y2 = m_txt.groups()
        mm1 = resolve_month_number(mon1)
        mm2 = resolve_month_number(mon2)
        if mm1 and mm2:
            return f"{d1.zfill(2)}.{mm1}.{y1}", f"{d2.zfill(2)}.{mm2}.{y2}"

    m_us = _PERIOD_TEXTUAL_US_RE.search(head)
    if m_us:
        p1 = parse_textual_date(m_us.group(1))
        p2 = parse_textual_date(m_us.group(2))
        if p1 and p2:
            return p1, p2

    return None, None


def extract_header_balance(text: str, label_pattern: re.Pattern[str]) -> float | None:
    """
    Extracts balance immediately after a balance label, excluding dates and table headers,
    and supporting both prefix (€100.00) and suffix (100,00 BYN) currency formats.
    """
    for m in label_pattern.finditer(text):
        tail = text[m.end() : m.end() + 100]
        nl_parts = tail.split("\n")
        line0 = _DATE_STRIP_RE.sub(" ", nl_parts[0])

        amts0 = extract_symbol_amounts(line0)
        if amts0 and _ALLOWED_BETWEEN_LABEL_AND_AMT_RE.match(line0[: amts0[0].start]):
            return float(amts0[0].value)

        if len(nl_parts) >= 2 and _ALLOWED_BETWEEN_LABEL_AND_AMT_RE.match(line0):
            line1 = _DATE_STRIP_RE.sub(" ", nl_parts[1])
            amts1 = extract_symbol_amounts(line1)
            if amts1 and _ALLOWED_BETWEEN_LABEL_AND_AMT_RE.match(line1[: amts1[0].start]):
                return float(amts1[0].value)
    return None


def extract_opening_and_closing_balances(text: str) -> tuple[float | None, float | None]:
    opening = extract_header_balance(text, _OPENING_LABEL_RE)
    closing = extract_header_balance(text, _CLOSING_LABEL_RE)
    return opening, closing
