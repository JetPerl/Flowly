import re
from collections import Counter
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.currency import (
    SUPPORTED_CURRENCIES,
    normalize_currency,
    normalize_currency_homoglyphs,
)
from app.core.money import extract_symbol_amounts

_CURRENCY_ALT = "|".join(sorted(SUPPORTED_CURRENCIES))

HEADER_CURRENCY_RE = re.compile(
    rf"(?:"
    rf"(?:валюта\s+(?:сч[её]та|кошелька|выписки)|выписка\s+(?:для|по\s+сч[её]ту)|"
    rf"account\s+currency|statement\s+currency|currency|waluta(?:\s+konta)?|wyciąg(?:\s+dla)?|"
    rf"währung|devise|moneda)"
    rf"\s*[:|\s-]*\b({_CURRENCY_ALT})\b"
    rf"|\b({_CURRENCY_ALT})\s+(?:account\s+)?statement\b"
    rf")",
    re.IGNORECASE,
)

BALANCE_CURRENCY_RE = re.compile(
    rf"(?:(?:остаток|баланс)\s+на\s+(?:начало|конец)|(?:начальный|конечный|входящий|исходящий)\s+(?:баланс|остаток)|"
    rf"(?:opening|closing|starting|ending)\s+balance|saldo\s+(?:początkowe|końcowe)|(?:anfangs|end)saldo)"
    rf"[^\n]{{0,120}}\b({_CURRENCY_ALT})\b",
    re.IGNORECASE,
)

RU_CURRENCY_HINT_RE = re.compile(r"российский\s+рубль", re.IGNORECASE)

BANK_REVOLUT = "Revolut Bank UAB"
BANK_BELINVEST = "ОАО «Белинвестбанк»"
BANK_ALFA = "ЗАО «Альфа-Банк»"
BANK_BNB = "ОАО «БНБ-Банк»"
BANK_SBER = "Сбербанк"

_SBER_HEADER_RE = re.compile(r"\bсбер\b", re.IGNORECASE)
_OPS_SECTION_RE = re.compile(
    r"операции\s+по\s+сч[её]ту|расшифровка\s+операций|account\s+transactions|transakcje\s+na\s+koncie|"
    r"transaction\s+history|история\s+операций",
    re.IGNORECASE,
)
_SUMMARY_ROW_RE = re.compile(
    r"(?:сч[её]т\s*\(текущ|текущий\s+сч[её]т|account\s*\(current|current\s+account|konto\s*\(bież|"
    r"opening\s+balance|closing\s+balance|остаток\s+на\s+(?:начало|конец)|баланс\s+на\s+(?:начало|конец)|"
    r"итого|total|razem)[^\n]*",
    re.IGNORECASE,
)
_EXPLICIT_IANA_TZ_RE = re.compile(r"\b((?:Europe|America|Asia|Australia|Africa|Pacific)/[A-Za-z_]+)\b")


def score_bank_candidates(text: str) -> dict[str, int]:
    """
    Header-only (plus formal legal footer signature) scoring for optional Tier 0 layout adapters.
    Never scores on transaction body rows so transfers mentioning 'ALFABY2X' or 'Сбербанк'
    inside another bank's statement NEVER hijack bank detection.
    """
    header = text[:2200].lower()
    footer = text[-900:].lower() if len(text) > 2200 else ""
    scores: dict[str, int] = {
        BANK_REVOLUT: 0,
        BANK_BELINVEST: 0,
        BANK_ALFA: 0,
        BANK_BNB: 0,
        BANK_SBER: 0,
    }

    # --- Revolut Bank UAB / Revolut Ltd ---
    if any(sig in header for sig in ("revolut bank uab", "revolut ltd", "revolut payments")):
        scores[BANK_REVOLUT] += 12
    elif "revolut bank uab is a credit institution" in footer or "revolut ltd" in footer:
        scores[BANK_REVOLUT] += 9
    if "revolut" in header and any(
        tok in header
        for tok in (
            "выписка для",
            "сведения о балансе",
            "сводка баланса",
            "операции по счету",
            "операции по счёту",
            "balance summary",
            "account transactions",
            "eur statement",
            "pln statement",
            "usd statement",
            "gbp statement",
            "wyciąg",
            "podsumowanie salda",
            "transakcje na koncie",
        )
    ):
        scores[BANK_REVOLUT] += 10

    # --- ОАО «Белинвестбанк» ---
    if "белинвестбанк" in header:
        scores[BANK_BELINVEST] += 12
    if "выписка по операциям электронного кошелька" in header:
        scores[BANK_BELINVEST] += 10

    # --- ЗАО «Альфа-Банк» ---
    if "альфа-банк" in header:
        scores[BANK_ALFA] += 12
    if "alfaby2x" in header:
        scores[BANK_ALFA] += 12

    # --- ОАО «БНБ-Банк» ---
    if any(
        sig in header
        for sig in ("бнб-банк", "bnb-bank", "беларускі народны банк", "белорусский народный банк")
    ):
        scores[BANK_BNB] += 12

    # --- Сбербанк ---
    if "сбербанк" in header or "пао сбербанк" in header:
        scores[BANK_SBER] += 12
    elif "пао сбербанк. генеральная лицензия" in footer:
        scores[BANK_SBER] += 9
    if "дата операции (мск)" in header:
        scores[BANK_SBER] += 10
    if _SBER_HEADER_RE.search(header):
        scores[BANK_SBER] += 8

    return scores


def _detect_bank_name(text: str) -> str | None:
    scores = score_bank_candidates(text)
    best_bank, best_score = max(scores.items(), key=lambda pair: pair[1])
    if best_score < 7:
        return None
    return best_bank


def _detect_header_summary_currency(normalized: str) -> str | None:
    """
    Universal bank-agnostic currency detection from header/summary lines (works for Revolut,
    Wise, N26, Monzo, PKO, Chase, T-Bank, etc.) without pollution from FX lines in the body.
    """
    ops_match = _OPS_SECTION_RE.search(normalized)
    doc_header = normalized[: ops_match.start()] if ops_match else normalized[:1800]

    # 1) Currency symbols/codes in explicit summary / balance rows inside header
    summary_counts: Counter[str] = Counter()
    for row_m in _SUMMARY_ROW_RE.finditer(doc_header):
        for amt in extract_symbol_amounts(row_m.group(0)):
            if amt.currency:
                summary_counts[amt.currency] += 1
    if summary_counts:
        return summary_counts.most_common(1)[0][0]

    # 2) Majority currency token attached to amounts in header before transactions
    hdr_counts: Counter[str] = Counter()
    for amt in extract_symbol_amounts(doc_header):
        if amt.currency:
            hdr_counts[amt.currency] += 1
    if hdr_counts:
        return hdr_counts.most_common(1)[0][0]

    hdr_low = doc_header.lower()
    if "€" in doc_header:
        return "EUR"
    if "zł" in hdr_low:
        return "PLN"
    if "₽" in doc_header:
        return "RUB"
    if "£" in doc_header:
        return "GBP"
    if "$" in doc_header and not any(tok in doc_header for tok in ("CA$", "A$", "NZ$", "HK$", "S$", "R$")):
        return "USD"
    return None


def _detect_statement_currency(text: str, bank_name: str | None, fallback_currency: str) -> str:
    normalized = normalize_currency_homoglyphs(text)
    header = normalized[:2500]
    m_hdr = HEADER_CURRENCY_RE.search(header)
    if m_hdr:
        code = m_hdr.group(1) or m_hdr.group(2)
        if code:
            return code.upper()

    bal_matches = BALANCE_CURRENCY_RE.findall(normalized)
    if bal_matches:
        return Counter(c.upper() for c in bal_matches).most_common(1)[0][0]

    summary_cur = _detect_header_summary_currency(normalized)
    if summary_cur:
        return summary_cur

    if RU_CURRENCY_HINT_RE.search(header):
        return "RUB"

    return normalize_currency(None, fallback_currency)


def detect_statement_timezone(bank_name: str | None, text: str) -> str | None:
    """
    Universal timezone detection:
    1) Explicit IANA timezone or well-known timezone abbreviation in statement header.
    2) Bank-specific local timezone fallback when known.
    """
    head = text[:3000]
    low = head.lower()

    # Explicit IANA zone (e.g., "Europe/Warsaw", "America/New_York")
    for m in _EXPLICIT_IANA_TZ_RE.finditer(head):
        cand = m.group(1)
        try:
            ZoneInfo(cand)
            return cand
        except ZoneInfoNotFoundError:
            continue

    if "дата операции (мск)" in low or "(мск)" in low or re.search(r"\b(?:msk|московское\s+время)\b", low):
        return "Europe/Moscow"
    if "минское время" in low:
        return "Europe/Minsk"
    if re.search(r"\b(?:utc|gmt)\b", low):
        return "UTC"
    if re.search(r"\b(?:cet|cest|mez|mesz)\b", low):
        return "Europe/Berlin"
    if re.search(r"\b(?:eet|eest)\b", low):
        return "Europe/Vilnius"

    bank_low = (bank_name or "").lower()
    if bank_name == BANK_SBER or "сбер" in bank_low or "sber" in bank_low or "тинькофф" in bank_low or "т-банк" in bank_low:
        return "Europe/Moscow"
    if bank_name in {BANK_BELINVEST, BANK_BNB} or "белинвест" in bank_low or "бнб" in bank_low or "приорбанк" in bank_low or "беларусбанк" in bank_low or "мтбанк" in bank_low:
        return "Europe/Minsk"
    if (bank_name == BANK_ALFA or "альфа" in bank_low) and (
        "alfaby2x" in low or "byn" in low or "беларусь" in low or "минск" in low
    ):
        return "Europe/Minsk"
    return None


def detect_bank_and_currency(text: str, fallback_currency: str) -> tuple[str | None, str]:
    bank_name = _detect_bank_name(text)
    currency = _detect_statement_currency(text, bank_name, fallback_currency)
    return bank_name, currency
