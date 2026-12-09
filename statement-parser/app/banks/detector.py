import re
from collections import Counter

from app.core.currency import (
    SUPPORTED_CURRENCIES,
    normalize_currency,
    normalize_currency_homoglyphs,
)
from app.core.money import extract_symbol_amounts

_CURRENCY_ALT = "|".join(sorted(SUPPORTED_CURRENCIES))

HEADER_CURRENCY_RE = re.compile(
    rf"(?:"
    rf"(?:валюта\s+(?:сч[её]та|кошелька|выписки)|выписка\s+(?:для|по\s+сч[её]ту)|account\s+currency|statement\s+currency|currency|waluta(?:\s+konta)?|wyciąg(?:\s+dla)?)"
    rf"\s*[:|\s-]*\b({_CURRENCY_ALT})\b"
    rf"|\b({_CURRENCY_ALT})\s+(?:account\s+)?statement\b"
    rf")",
    re.IGNORECASE,
)

BALANCE_CURRENCY_RE = re.compile(
    rf"(?:(?:остаток|баланс)\s+на\s+(?:начало|конец)|(?:начальный|конечный|входящий|исходящий)\s+(?:баланс|остаток)|(?:opening|closing)\s+balance|saldo\s+(?:początkowe|końcowe))[^\n]{{0,120}}\b({_CURRENCY_ALT})\b",
    re.IGNORECASE,
)

RU_CURRENCY_HINT_RE = re.compile(r"российский\s+рубль", re.IGNORECASE)

BANK_REVOLUT = "Revolut Bank UAB"
BANK_BELINVEST = "ОАО «Белинвестбанк»"
BANK_ALFA = "ЗАО «Альфа-Банк»"
BANK_BNB = "ОАО «БНБ-Банк»"
BANK_SBER = "Сбербанк"

_SBER_HEADER_RE = re.compile(r"\bсбер\b", re.IGNORECASE)
_REVOLUT_OPS_SECTION_RE = re.compile(
    r"операции\s+по\s+сч[её]ту|account\s+transactions|transakcje\s+na\s+koncie",
    re.IGNORECASE,
)
_REVOLUT_SUMMARY_ROW_RE = re.compile(
    r"(?:сч[её]т\s*\(текущ|текущий\s+сч[её]т|account\s*\(current|current\s+account|konto\s*\(bież|итого|total|razem)[^\n]*",
    re.IGNORECASE,
)


def score_bank_candidates(text: str) -> dict[str, int]:
    """
    Scores candidate banks using header-first official markers so bare mentions
    like 'ALFA P2P' or 'Revolut' inside transaction descriptions do not cause false matches.
    """
    header = text[:2200].lower()
    full_low = text.lower()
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
    elif any(sig in full_low for sig in ("revolut bank uab", "revolut ltd", "revolut payments")):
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
    elif "revolut" in full_low and any(
        tok in full_low for tok in ("выписка для", "balance summary", "podsumowanie salda")
    ):
        scores[BANK_REVOLUT] += 7

    # --- ОАО «Белинвестбанк» ---
    if "белинвестбанк" in header:
        scores[BANK_BELINVEST] += 12
    elif "оао «белинвестбанк»" in full_low or 'оао "белинвестбанк"' in full_low:
        scores[BANK_BELINVEST] += 9
    if "выписка по операциям электронного кошелька" in header:
        scores[BANK_BELINVEST] += 10
    elif "выписка по операциям электронного кошелька" in full_low:
        scores[BANK_BELINVEST] += 7

    # --- ЗАО «Альфа-Банк» ---
    if "альфа-банк" in header:
        scores[BANK_ALFA] += 12
    elif any(
        sig in full_low
        for sig in ('зао "альфа-банк"', "зао «альфа-банк»", 'общество "альфа-банк"', "общество «альфа-банк»")
    ):
        scores[BANK_ALFA] += 9
    if "alfaby2x" in header:
        scores[BANK_ALFA] += 12
    elif "alfaby2x" in full_low:
        scores[BANK_ALFA] += 9

    # --- ОАО «БНБ-Банк» ---
    if any(
        sig in header
        for sig in ("бнб-банк", "bnb-bank", "беларускі народны банк", "белорусский народный банк")
    ):
        scores[BANK_BNB] += 12
    elif any(
        sig in full_low
        for sig in ("оао «бнб-банк»", 'оао "бнб-банк"', "беларускі народны банк", "белорусский народный банк")
    ):
        scores[BANK_BNB] += 9

    # --- Сбербанк ---
    if "сбербанк" in header or "пао сбербанк" in header:
        scores[BANK_SBER] += 12
    elif "пао сбербанк" in full_low:
        scores[BANK_SBER] += 9
    if "дата операции (мск)" in header:
        scores[BANK_SBER] += 10
    elif "дата операции (мск)" in full_low:
        scores[BANK_SBER] += 8
    if _SBER_HEADER_RE.search(header):
        scores[BANK_SBER] += 8

    return scores


def _detect_bank_name(text: str) -> str | None:
    scores = score_bank_candidates(text)
    best_bank, best_score = max(scores.items(), key=lambda pair: pair[1])
    if best_score < 7:
        return None
    return best_bank


def _detect_revolut_currency(normalized: str) -> str | None:
    ops_match = _REVOLUT_OPS_SECTION_RE.search(normalized)
    rev_header = normalized[: ops_match.start()] if ops_match else normalized[:1600]

    # 1) Explicit currency in Revolut header title
    m_hdr = HEADER_CURRENCY_RE.search(rev_header)
    if m_hdr:
        code = m_hdr.group(1) or m_hdr.group(2)
        if code:
            return code.upper()

    # 2) Currency symbols/codes in the Balance Summary row (never polluted by FX lines in body)
    summary_counts: Counter[str] = Counter()
    for row_m in _REVOLUT_SUMMARY_ROW_RE.finditer(rev_header):
        for amt in extract_symbol_amounts(row_m.group(0)):
            if amt.currency:
                summary_counts[amt.currency] += 1
    if summary_counts:
        return summary_counts.most_common(1)[0][0]

    # 3) Fallback: majority currency token in header before transactions
    hdr_counts: Counter[str] = Counter()
    for amt in extract_symbol_amounts(rev_header):
        if amt.currency:
            hdr_counts[amt.currency] += 1
    if hdr_counts:
        return hdr_counts.most_common(1)[0][0]

    rev_low = rev_header.lower()
    if "€" in rev_header or re.search(r"\beur\b", rev_low):
        return "EUR"
    if "zł" in rev_low or re.search(r"\bpln\b", rev_low):
        return "PLN"
    if "$" in rev_header or re.search(r"\busd\b", rev_low):
        return "USD"
    if "£" in rev_header or re.search(r"\bgbp\b", rev_low):
        return "GBP"
    return None


def _detect_statement_currency(text: str, bank_name: str | None, fallback_currency: str) -> str:
    normalized = normalize_currency_homoglyphs(text)
    header = normalized[:2500]
    m_hdr = HEADER_CURRENCY_RE.search(header)
    if m_hdr:
        code = m_hdr.group(1) or m_hdr.group(2)
        if code:
            return code.upper()

    if bank_name == BANK_REVOLUT:
        rev_cur = _detect_revolut_currency(normalized)
        if rev_cur:
            return rev_cur

    bal_matches = BALANCE_CURRENCY_RE.findall(normalized)
    if bal_matches:
        return Counter(c.upper() for c in bal_matches).most_common(1)[0][0]

    if bank_name == BANK_SBER and RU_CURRENCY_HINT_RE.search(header):
        return "RUB"

    return normalize_currency(None, fallback_currency)


def detect_statement_timezone(bank_name: str | None, text: str) -> str | None:
    """Returns canonical IANA timezone when the statement explicitly uses a bank-local timezone."""
    low = text[:3000].lower()
    if bank_name == BANK_SBER or "дата операции (мск)" in low or "(мск)" in low:
        return "Europe/Moscow"
    if bank_name in {BANK_BELINVEST, BANK_BNB}:
        return "Europe/Minsk"
    if bank_name == BANK_ALFA and ("alfaby2x" in low or "byn" in low or "беларусь" in low or "минск" in low):
        return "Europe/Minsk"
    return None


def detect_bank_and_currency(text: str, fallback_currency: str) -> tuple[str | None, str]:
    bank_name = _detect_bank_name(text)
    currency = _detect_statement_currency(text, bank_name, fallback_currency)
    return bank_name, currency
