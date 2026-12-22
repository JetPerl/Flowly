import re

from app.banks.common import clean_city, is_rejected_description
from app.core.currency import SUPPORTED_CURRENCIES
from app.core.dates import STANDARD_DATE_RE
from app.core.money import STRICT_CURRENCY_AMOUNT_RE, try_parse_amount
from app.domain.models import RawTxn, SignSource

_ALL_CUR_ALT = "|".join(sorted(SUPPORTED_CURRENCIES))
INLINE_COMMISSION_RE = re.compile(
    rf"комиссия\s+\d+(?:[.,]\d{{1,2}})?\s*(?:{_ALL_CUR_ALT})\b",
    re.IGNORECASE,
)
ALFA_EMBEDDED_DATE_RE = re.compile(r"\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b")
ALFA_PURCHASE_RE = re.compile(
    r"^(20\d{6})\s+(.+?)\s+Покупка товара\s*/\s*получение услуг\s+(.+)$",
    re.IGNORECASE,
)
# Supports ONLINE SERVICE or any city token (MINSK, G.MINSK, GOMEL, BREST, WARSAW, VILNIUS, etc.)
ALFA_ONLINE_RE = re.compile(
    r"^(20\d{6})\s+(ONLINE SERVICE|(?:G\.|Г\.)?[A-ZА-ЯЁ][A-Za-zА-Яа-яЁё-]{2,20})\s+(.+)$",
    re.IGNORECASE,
)
ALFA_TERMINAL_DT_RE = re.compile(
    r"ДАТА\s+ОПЕРАЦИИ\s+(\d{2}\.\d{2}\.\d{4})\s+(\d{2})[.:](\d)\s*(\d)[.:](\d{2})",
    re.IGNORECASE,
)


def parse_alfabank_note(raw_desc: str, fallback_date: str) -> tuple[str, str | None, str | None, bool]:
    """
    Returns (date_str, city, merchant, has_time).
    Embedded YYYYMMDD dates return date-only YYYY-MM-DD (has_time=False) so Java anchors to noon.
    """
    cleaned = " ".join(raw_desc.replace("|", " ").split()).strip()
    date_str = fallback_date
    has_time = ":" in fallback_date
    city: str | None = None
    merchant: str | None = cleaned or None

    m_purchase = ALFA_PURCHASE_RE.match(cleaned)
    if m_purchase:
        emb, raw_city, raw_merchant = m_purchase.groups()
        date_str = f"{emb[:4]}-{emb[4:6]}-{emb[6:8]}"
        city = clean_city(raw_city)
        merchant = raw_merchant.strip()
        return date_str, city, merchant, False

    m_online = ALFA_ONLINE_RE.match(cleaned)
    if m_online:
        emb, tag, rest = m_online.groups()
        # Only treat single-word token as city when it isn't a generic operation word
        if tag.upper() == "ONLINE SERVICE" or tag.lower() not in {"покупка", "перевод", "оплата", "комиссия", "возврат", "зачисление"}:
            date_str = f"{emb[:4]}-{emb[4:6]}-{emb[6:8]}"
            if tag.upper() != "ONLINE SERVICE":
                city = clean_city(tag)
            merchant = rest.strip()
            return date_str, city, merchant, False

    term_dt = ALFA_TERMINAL_DT_RE.search(cleaned)
    if term_dt:
        d, hh, m1, m2, ss = term_dt.groups()
        date_str = f"{d} {hh}:{m1}{m2}:{ss}"
        return date_str, city, merchant, True

    emb = ALFA_EMBEDDED_DATE_RE.search(cleaned)
    if emb:
        date_str = f"{emb.group(1)}-{emb.group(2)}-{emb.group(3)}"
        return date_str, city, merchant, False

    return date_str, city, merchant, has_time


def _extract_amounts_and_desc(
    line: str,
    cleaned_for_amounts: str,
    amt_matches: list[re.Match[str]],
    currency: str,
) -> tuple[str, str, str | None, str | None, str]:
    if "|" in line:
        cells = [c.strip() for c in line.split("|")]
        # Only accept pure amount cells (prevents inline "50 USD" inside description from masquerading as amount column)
        pure_amt_cells: list[tuple[int, str, str]] = []
        for idx, cell in enumerate(cells):
            if not cell:
                continue
            cm = STRICT_CURRENCY_AMOUNT_RE.fullmatch(cell)
            if cm:
                pure_amt_cells.append((idx, cm.group(1).strip(), (cm.group(2) or currency).upper()))
        if len(pure_amt_cells) >= 2:
            acc_idx, raw_amt_str, op_cur = pure_amt_cells[-2]
            op_idx, orig_amt_str, orig_cur = pure_amt_cells[-1]
            skip_indices = {0, acc_idx, op_idx}
            desc_clean = " ".join(c for i, c in enumerate(cells) if c and i not in skip_indices)
            return raw_amt_str, op_cur, orig_amt_str, orig_cur, desc_clean
        if len(pure_amt_cells) == 1:
            acc_idx, raw_amt_str, op_cur = pure_amt_cells[0]
            desc_clean = " ".join(c for i, c in enumerate(cells) if c and i not in {0, acc_idx})
            return raw_amt_str, op_cur, None, None, desc_clean

    account_amt_match = amt_matches[-2] if len(amt_matches) >= 2 else amt_matches[0]
    op_amt_match = amt_matches[-1] if len(amt_matches) >= 2 else None
    raw_amt_str = account_amt_match.group(1).strip()
    op_cur = (account_amt_match.group(2) or currency).upper()
    orig_amt_str = op_amt_match.group(1).strip() if op_amt_match else None
    orig_cur = (op_amt_match.group(2) or op_cur).upper() if op_amt_match else None

    desc_source = cleaned_for_amounts
    for m in reversed(amt_matches):
        desc_source = desc_source[: m.start()] + " " + desc_source[m.end() :]
    desc_source = STANDARD_DATE_RE.sub(" ", desc_source, count=1)
    desc_clean = " ".join(c.strip() for c in desc_source.split("|") if c.strip())
    return raw_amt_str, op_cur, orig_amt_str, orig_cur, desc_clean


def parse_alfabank_rows(lines: list[str], currency: str) -> list[RawTxn] | None:
    start_idx: int | None = None
    for idx, line in enumerate(lines[:80]):
        low = line.lower()
        if "примечание" in low and ("сумма" in low or "дата" in low):
            start_idx = idx + 1
            break

    if start_idx is None:
        return None

    txns: list[RawTxn] = []
    for line_no, line in enumerate(lines[start_idx:], start=start_idx + 1):
        low = line.lower()
        if "сумма в валюте" in low or ("дата" in low and "примечание" in low):
            continue
        if re.fullmatch(r"\d+\s*/\s*\d+", line):
            continue
        if "alfaby2x" in low or "закрытое акционерное" in low:
            continue

        date_match = STANDARD_DATE_RE.search(line)
        if not date_match:
            continue

        cleaned_for_amounts = INLINE_COMMISSION_RE.sub(" ", line)
        amt_matches = list(STRICT_CURRENCY_AMOUNT_RE.finditer(cleaned_for_amounts))
        if not amt_matches:
            continue

        raw_amt_str, op_cur, orig_amt_str, orig_cur, desc_clean = _extract_amounts_and_desc(
            line=line,
            cleaned_for_amounts=cleaned_for_amounts,
            amt_matches=amt_matches,
            currency=currency,
        )

        fallback_date = (
            f"{date_match.group(1)} {date_match.group(2)}" if date_match.group(2) else date_match.group(1)
        )
        date_str, city, merchant, has_time = parse_alfabank_note(desc_clean, fallback_date)

        # In Alfa-Bank account statements, debits always carry '-', credits have no minus
        op_type = "EXPENSE" if raw_amt_str.startswith("-") else "INCOME"

        orig_amt_val: float | None = None
        orig_cur_val: str | None = None
        if orig_amt_str and orig_cur and orig_cur != op_cur:
            parsed_orig = try_parse_amount(orig_amt_str)
            if parsed_orig is not None and parsed_orig != 0:
                orig_amt_val = float(abs(parsed_orig))
                orig_cur_val = orig_cur

        txns.append(
            RawTxn(
                date_time=date_str,
                amount=raw_amt_str,
                currency=op_cur,
                original_amount=orig_amt_val,
                original_currency=orig_cur_val,
                raw_type=op_type,
                sign_source=SignSource.EXPLICIT_SIGN,
                merchant=merchant,
                city=city,
                mcc=None,
                note=None,
                is_pending="в обработке" in low,
                is_rejected=is_rejected_description(desc_clean),
                confidence=0.98,
                source_ref=f"alfa:l{line_no}",
                has_time=has_time,
            )
        )

    return txns if txns else None
