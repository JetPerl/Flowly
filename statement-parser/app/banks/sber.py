import re
from datetime import datetime
from decimal import Decimal

from app.banks.common import clean_city, is_rejected_description
from app.banks.normalizers import (
    SBER_AUTH_CODE_RE,
    SBER_CARD_WRAP_RE,
    SBER_CONT_HEADER_RE,
    is_noise_line,
    repair_sber_broken_thousands,
)
from app.core.dates import STANDARD_DATE_RE
from app.core.money import (
    STRICT_DECIMAL_AMOUNT_RE,
    extract_symbol_amounts,
    try_parse_amount,
)
from app.domain.models import RawTxn, SignSource

_SBER_ROW_START_RE = re.compile(r"^(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}(?::\d{2})?)\s+(.+)$")

_SBER_AMT_TOKEN = r"([+-]?\s?(?:\d{1,3}(?:[ \xa0\u202f]\d{3})+|\d+)[.,]\d{2})"
_SBER_DATED_BALANCE_RE = re.compile(
    rf"остаток\s+на\s+(\d{{2}}\.\d{{2}}\.\d{{4}})\s*[:|]?\s*{_SBER_AMT_TOKEN}",
    re.IGNORECASE,
)
_SBER_TOTAL_INCOME_RE = re.compile(
    rf"(?:^|[\n|;])\s*(?:пополнение|поступления|приход|итого\s+пополнений)\s*[:|]?\s*{_SBER_AMT_TOKEN}",
    re.IGNORECASE,
)
_SBER_TOTAL_EXPENSE_RE = re.compile(
    rf"(?:^|[\n|;])\s*(?:списание|расходы|расход|итого\s+списаний)\s*[:|]?\s*{_SBER_AMT_TOKEN}",
    re.IGNORECASE,
)
_SBER_INLINE_INCOME_RE = re.compile(rf"\bпополнение\s*[:|]?\s*{_SBER_AMT_TOKEN}", re.IGNORECASE)
_SBER_INLINE_EXPENSE_RE = re.compile(rf"\bсписание\s*[:|]?\s*{_SBER_AMT_TOKEN}", re.IGNORECASE)

_SBER_CARD_TAIL_RE = re.compile(
    r"\.?\s*операция\s+по\s+(?:карте|сч[её]ту)\s*(?:\*{2,}\d{4}|\[CARD_MASKED\])?\s*\.?$",
    re.IGNORECASE,
)

_SBER_CITY_RUS_RE = re.compile(
    r"\s+(?:G\.\s+)?(MOSCOW|MOSKVA|MOSKOVSKIJ|SANKT-PETE(?:RBU(?:RG)?)?|SPB|MURINO|STAVROPOL|NOVOSIBIRSK|KAZAN|SOCHI|MINSK|KIRISHI|EKATERINBURG|KRASNODAR|NIZHNY\s+NOVGOROD)\s+RUS\.?$",
    re.IGNORECASE,
)

_SBER_EXTRA_SKIP_SUBSTRINGS = (
    "выписка по платёжному счёту",
    "выписка по платежному счету",
    "дата операции (мск)",
    "дата обработки",
    "и код авторизации",
    "сумма в валюте счёта",
    "сумма в валюте счета",
    "остаток средств",
    "в валюте счёта",
    "в валюте счета",
    "описание операции",
    "дата формирования документа",
    "дата списания/зачисления",
    "действителен",
)

_SBER_KNOWN_CATEGORIES = (
    "Рестораны и кафе",
    "Супермаркеты",
    "Перевод на карту",
    "Перевод с карты",
    "Прочие операции",
    "Прочие расходы",
    "Одежда и аксессуары",
    "Коммунальные платежи, связь, интернет",
    "Отдых и развлечения",
    "Выдача наличных",
    "Внесение наличных",
    "Здоровье и красота",
    "Оплата по QR-коду СБП",
    "Оплата по QR–коду СБП",
    "Транспорт",
    "Автомобиль",
    "Все для дома",
    "Путешествия",
    "Образование",
)


def extract_sberbank_summary(text: str) -> tuple[float | None, float | None, Decimal | None, Decimal | None]:
    """
    Extracts Sberbank header control totals, sorting dated balances chronologically by date
    so reverse-ordered headers still assign opening_balance and closing_balance accurately.
    """
    head = text[:5500]
    dated_entries: list[tuple[datetime, Decimal]] = []
    for m in _SBER_DATED_BALANCE_RE.finditer(head):
        val = try_parse_amount(m.group(2))
        if val is None:
            continue
        try:
            dt = datetime.strptime(m.group(1), "%d.%m.%Y")
        except ValueError:
            continue
        dated_entries.append((dt, val))

    dated_entries.sort(key=lambda pair: pair[0])
    opening = float(dated_entries[0][1]) if len(dated_entries) >= 1 else None
    closing = float(dated_entries[-1][1]) if len(dated_entries) >= 2 else None

    inc_m = _SBER_TOTAL_INCOME_RE.search(head) or _SBER_INLINE_INCOME_RE.search(head)
    exp_m = _SBER_TOTAL_EXPENSE_RE.search(head) or _SBER_INLINE_EXPENSE_RE.search(head)
    expected_income = try_parse_amount(inc_m.group(1)) if inc_m else None
    expected_expense = try_parse_amount(exp_m.group(1)) if exp_m else None
    return opening, closing, expected_income, expected_expense


def _clean_sber_description(desc_lines: list[str]) -> tuple[str | None, str | None]:
    joined = " ".join(ln.strip() for ln in desc_lines if ln.strip())
    joined = _SBER_CARD_TAIL_RE.sub("", joined).strip(" .|")
    if not joined:
        return None, None

    city: str | None = None
    city_m = _SBER_CITY_RUS_RE.search(joined)
    if city_m:
        city = clean_city(city_m.group(1))
        merchant = joined[: city_m.start()].strip(" .|")
    else:
        merchant = re.sub(r"\s+RUS\.?$", "", joined, flags=re.IGNORECASE).strip(" .|")

    return (merchant or joined), city


def parse_sberbank_rows(lines: list[str], currency: str = "RUB") -> list[RawTxn] | None:
    """
    Dedicated header-only layout adapter for Sberbank PDF statements.
    Handles 2-3 line blocks, wrapped thousands, foreign-currency amounts on line 1 or line 2,
    and captures running balance per row.
    """
    start_idx: int | None = None
    for idx, line in enumerate(lines):
        low = line.lower()
        if "расшифровка операций" in low or "дата операции (мск)" in low:
            start_idx = idx + 1
            break

    if start_idx is None:
        return None

    # Mutable block dicts: keeps FX extraction on Line 2 clean
    blocks: list[dict] = []
    pending_row_header: tuple[int, str, str] | None = None

    for offset, raw_line in enumerate(lines[start_idx:], start=start_idx + 1):
        line = repair_sber_broken_thousands(raw_line).strip()
        if not line or is_noise_line(line):
            continue
        low = line.lower()
        if any(skip in low for skip in _SBER_EXTRA_SKIP_SUBSTRINGS):
            continue
        if low.startswith(("сертификат:", "владелец:", "дата подписи:", "дата формирования")):
            continue
        if re.fullmatch(r"[\d*.\s/-]+", line) and not SBER_CARD_WRAP_RE.match(line):
            continue

        flat_line = " ".join(c.strip() for c in line.split("|") if c.strip())

        if pending_row_header is not None:
            p_amts = list(STRICT_DECIMAL_AMOUNT_RE.finditer(flat_line))
            if p_amts and not _SBER_ROW_START_RE.match(flat_line) and not SBER_CONT_HEADER_RE.match(flat_line):
                p_off, p_dt, p_cat = pending_row_header
                pending_row_header = None
                p_amt_m = p_amts[-2] if len(p_amts) >= 2 else p_amts[0]
                p_rbal = try_parse_amount(p_amts[-1].group(1)) if len(p_amts) >= 2 else None
                blocks.append(
                    {
                        "line_no": p_off,
                        "dt": p_dt,
                        "cat": p_cat,
                        "raw_amt": p_amt_m.group(1).strip(),
                        "rbal": p_rbal,
                        "orig_amt": None,
                        "orig_cur": None,
                        "desc_lines": [],
                    }
                )
                continue
            # If the category wrapped onto line 2 without dates/amounts, keep accumulating it
            if not _SBER_ROW_START_RE.match(flat_line) and not SBER_CONT_HEADER_RE.match(flat_line) and not STANDARD_DATE_RE.search(flat_line):
                p_off, p_dt, p_cat = pending_row_header
                pending_row_header = (p_off, p_dt, f"{p_cat} {flat_line}".strip())
                continue
            pending_row_header = None

        row_m = _SBER_ROW_START_RE.match(flat_line)
        if row_m:
            date_part, time_part, rest = row_m.groups()
            rest_clean = re.sub(r"^\d{2}\.\d{2}\.\d{4}\s+\d{6}\s+", "", rest)
            rest_clean = SBER_AUTH_CODE_RE.sub(" ", rest_clean)
            amt_matches = list(STRICT_DECIMAL_AMOUNT_RE.finditer(rest_clean))
            if amt_matches:
                running_bal: Decimal | None = None
                orig_amt: Decimal | None = None
                orig_cur: str | None = None

                if len(amt_matches) >= 3:
                    amt_match = amt_matches[-2]
                    running_bal = try_parse_amount(amt_matches[-1].group(1))
                    sym_amts = extract_symbol_amounts(rest_clean, fallback_currency=currency)
                    foreign = [a for a in sym_amts if a.currency and a.currency != currency]
                    if foreign:
                        orig_amt = abs(foreign[0].value)
                        orig_cur = foreign[0].currency
                elif len(amt_matches) == 2:
                    amt_match = amt_matches[-2]
                    running_bal = try_parse_amount(amt_matches[-1].group(1))
                else:
                    amt_match = amt_matches[0]

                raw_amt = amt_match.group(1).strip()
                prefix_text = rest_clean[: amt_match.start()].strip(" |")
                blocks.append(
                    {
                        "line_no": offset,
                        "dt": f"{date_part} {time_part}",
                        "cat": prefix_text,
                        "raw_amt": raw_amt,
                        "rbal": running_bal,
                        "orig_amt": orig_amt,
                        "orig_cur": orig_cur,
                        "desc_lines": [],
                    }
                )
                continue
            pending_row_header = (offset, f"{date_part} {time_part}", rest_clean.strip(" |"))
            continue

        if not blocks:
            continue

        cont_m = SBER_CONT_HEADER_RE.match(flat_line)
        if cont_m:
            desc_part = cont_m.group(3).strip()
            if desc_part:
                if blocks[-1]["orig_amt"] is None:
                    foreign = [
                        a
                        for a in extract_symbol_amounts(desc_part, fallback_currency=currency)
                        if a.currency and a.currency != currency and a.value != 0
                    ]
                    if foreign:
                        blocks[-1]["orig_amt"] = abs(foreign[0].value)
                        blocks[-1]["orig_cur"] = foreign[0].currency
                blocks[-1]["desc_lines"].append(desc_part)
            continue

        if SBER_CARD_WRAP_RE.match(flat_line) or low.startswith(("по карте", "карте ", "по счету", "по счёту")):
            blocks[-1]["desc_lines"].append(flat_line)
            continue

        if not STANDARD_DATE_RE.search(flat_line) and not STRICT_DECIMAL_AMOUNT_RE.search(flat_line):
            blocks[-1]["desc_lines"].append(flat_line)

    if not blocks:
        return None

    txns: list[RawTxn] = []
    for blk in blocks:
        sber_cat = blk["cat"]
        desc_lines = blk["desc_lines"]
        if desc_lines:
            op_kind = sber_cat.strip(" .") or None
            merchant, city = _clean_sber_description(desc_lines)
        else:
            op_kind = None
            merchant, city = _clean_sber_description([sber_cat])
            for known_cat in _SBER_KNOWN_CATEGORIES:
                if sber_cat.lower().startswith(known_cat.lower()):
                    op_kind = known_cat
                    tail = sber_cat[len(known_cat) :].strip(" .")
                    if tail:
                        merchant, city = _clean_sber_description([tail])
                    break

        raw_amt = blk["raw_amt"]
        is_income = raw_amt.startswith("+")
        op_type = "INCOME" if is_income else "EXPENSE"
        combined_status = f"{op_kind or ''} {merchant or ''}"

        txns.append(
            RawTxn(
                date_time=blk["dt"],
                amount=raw_amt,
                currency=currency,
                original_amount=blk["orig_amt"],
                original_currency=blk["orig_cur"],
                running_balance=blk["rbal"],
                raw_type=op_type,
                sign_source=SignSource.EXPLICIT_SIGN,
                merchant=merchant or op_kind,
                operation_kind=op_kind,
                city=city,
                mcc=None,
                note=None,
                is_pending=False,
                is_rejected=is_rejected_description(combined_status),
                confidence=0.98,
                source_ref=f"sber:l{blk['line_no']}",
            )
        )

    return txns if txns else None
