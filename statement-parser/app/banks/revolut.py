import re
from datetime import date
from decimal import Decimal

from app.banks.common import clean_city, is_rejected_description
from app.banks.normalizers import is_noise_line, strip_revolut_rejected_lines
from app.core.dates import has_textual_date, parse_textual_date
from app.core.money import (
    MatchedAmount,
    extract_symbol_amounts,
    is_pure_amount_token,
    try_parse_amount,
)
from app.domain.models import RawTxn, SignSource

REVOLUT_ORPHAN_YEAR_RE = re.compile(r"^\.?\s*(20\d{2})\s*(?:г\.?|r\.?)?$", re.IGNORECASE)

# Match FX rate lines even when prefixed by pipe cells ("| Курс Revolut ...")
REVOLUT_RATE_LINE_RE = re.compile(
    r"(?:kypc|курс)\s+revolut\b|(?:курс|kypc)\s+(?:ecb|есв|ецб)\b|"
    r"revolut\s+rate\b|ecb\s+rate\b|kurs\s+revolut\b|kurs\s+ebc\b",
    re.IGNORECASE,
)

# Match fee lines even when preceded by pipe delimiters ("| Комиссия: 0,09€ | 8,72€")
REVOLUT_COMMISSION_LINE_RE = re.compile(
    r"(?:^|\|)\s*(?:комиссия|fee|opłata|prowizja)\s*:",
    re.IGNORECASE,
)

_REVOLUT_START_MARKERS = (
    "операции по счету",
    "операции по счёту",
    "account transactions",
    "transakcje na koncie",
)

_REVOLUT_PENDING_SECTION_MARKERS = (
    "операции в обработке",
    "ожидающие операции",
    "операции в статусе ожидания",
    "pending transactions",
    "pending payments",
    "oczekujące transakcje",
)

_REVOLUT_POCKET_SECTION_PREFIXES = (
    "карманы",
    "операции по карманам",
    "сейфы",
    "pockets",
    "pocket transactions",
    "vaults",
    "vault transactions",
    "kieszenie",
    "sejfy",
)

_PENDING_STATUS_WORD_RE = re.compile(
    r"(?:в\s+обработке|в\s+статусе\s+ожидания|oczekuj[ąa]c|\bpending\b(?!\.))",
    re.IGNORECASE,
)

_REVOLUT_DEBIT_COL_HINTS = ("списан", "расход", "paid out", "money out", "wypływ", "wypłat", "debit")
_REVOLUT_CREDIT_COL_HINTS = ("пополнен", "приход", "paid in", "money in", "wpływ", "wpłat", "credit")
_REVOLUT_DESC_COL_HINTS = ("описан", "description", "opis", "details")
_REVOLUT_BAL_COL_HINTS = ("остаток", "balance", "saldo")
_REVOLUT_DATE_COL_HINTS = ("дата", "date", "data")

_PARTY_LINE_RE = re.compile(
    r"(?:Получатель|Отправитель|To|From|Odbiorca|Nadawca)\s*:\s*([^,|]+)(?:,\s*([A-Za-zА-Яа-яЁёĄĆĘŁŃÓŚŹŻąćęłńóśźż\s.-]+))?",
    re.IGNORECASE,
)

_METADATA_PREFIXES = (
    "отправитель",
    "получатель",
    "карта",
    "реквизиты",
    "to:",
    "from:",
    "card:",
    "reference:",
    "odbiorca:",
    "nadawca:",
    "karta:",
    "tytuł:",
)

_BALANCE_TOLERANCE = Decimal("0.05")


def extract_revolut_summary_balances(text: str) -> tuple[float | None, float | None]:
    """Extracts Opening and Closing balance from Revolut Balance Summary table (RU/EN/PL, prefix/suffix symbols)."""
    head = text[:4500]
    compact_low = re.sub(r"\s+", " ", head).lower()
    has_summary_hdr = (
        ("начальный баланс" in compact_low and "конечный" in compact_low and "баланс" in compact_low)
        or ("opening balance" in compact_low and "closing" in compact_low and "balance" in compact_low)
        or ("saldo początkowe" in compact_low and "saldo końcowe" in compact_low)
    )
    if not has_summary_hdr:
        return None, None

    summary_row_tags = (
        "счет (текущий",
        "счёт (текущий",
        "текущий счет",
        "текущий счёт",
        "account (current",
        "current account",
        "konto (bież",
        "итого",
        "total",
        "razem",
    )

    lines = [ln.strip() for ln in head.splitlines() if ln.strip()]
    for idx, ln in enumerate(lines):
        low = ln.lower()
        if any(tag in low for tag in summary_row_tags):
            candidate = ln
            amts = [a for a in extract_symbol_amounts(candidate) if a.has_decimal or a.currency]
            if len(amts) < 4 and idx + 1 < len(lines):
                candidate = f"{ln} {lines[idx + 1]}"
                amts = [a for a in extract_symbol_amounts(candidate) if a.has_decimal or a.currency]
            if len(amts) >= 4:
                return float(amts[0].value), float(amts[-1].value)
    return None, None


def _resolve_default_year(filtered_lines: list[str], period_to: str | None, period_from: str | None) -> str:
    for p in (period_to, period_from):
        if p:
            ym = re.search(r"\b(20\d{2})\b", p)
            if ym:
                return ym.group(1)
    for ln in filtered_lines[:50]:
        ym = re.search(r"\b(20\d{2})\s*(?:г\.?|r\.?)?", ln)
        if ym:
            return ym.group(1)
    return str(date.today().year)


def _extract_fx_original(rate_lines: list[str], statement_currency: str) -> tuple[Decimal | None, str | None]:
    """
    Extracts original foreign-currency amount from Revolut FX rate lines, e.g.:
    - "Курс Revolut 1,00€ = 1,12$ (курс ECB * 1,00€ = 1,12$) | 9,76$" -> (9.76, "USD")
    - "Курс Revolut 1 PLN = 0,23 EUR (€381.45)" -> (381.45, "EUR")
    - "Revolut rate €1.00 = PLN 4.30 | PLN 43.00" -> (43.00, "PLN")
    """
    for ln in rate_lines:
        # Strip the "1,00X = Y" exchange-rate ratio pairs before looking for the actual transaction amount
        stripped_rates = re.sub(
            r"(?:[€$£₽]?\s*1(?:[.,]00)?\s*(?:[A-Z]{3}|[€$£₽]|zł)?\s*=\s*[€$£₽]?\s*\d+(?:[.,]\d{1,6})?\s*(?:[A-Z]{3}|[€$£₽]|zł)?)",
            " ",
            ln,
            flags=re.IGNORECASE,
        )
        candidates = [
            a
            for a in extract_symbol_amounts(stripped_rates, fallback_currency=statement_currency)
            if a.currency and a.currency != statement_currency and a.value > 0
        ]
        if candidates:
            # Prefer last foreign amount (typically the right-column or parenthesized total)
            chosen = candidates[-1]
            return abs(chosen.value), chosen.currency
    return None, None


def _extract_fee_note(fee_lines: list[str]) -> str | None:
    parts: list[str] = []
    for ln in fee_lines:
        for cell in ln.split("|"):
            c = cell.strip()
            if c and re.search(r"(?:комиссия|fee|opłata|prowizja)\s*:", c, re.IGNORECASE):
                parts.append(c)
    return "; ".join(parts) if parts else None


def _reconcile_signs_via_running_balance(txns: list[RawTxn]) -> None:
    """
    Bank-grade deterministic sign proof using Revolut's per-row running balance.
    Determines ascending vs descending statement order, then verifies/corrects any row
    whose running balance delta mathematically proves INCOME vs EXPENSE.
    """
    bal_rows = [(i, try_parse_amount(t.running_balance), try_parse_amount(t.amount)) for i, t in enumerate(txns)]
    valid = [(i, b, abs(a)) for i, b, a in bal_rows if b is not None and a is not None and a != 0]
    if len(valid) < 2:
        return

    # Score chronological order: ascending (prev_bal +- amt == curr_bal) vs descending (curr_bal +- amt == prev_bal)
    asc_hits = 0
    desc_hits = 0
    for idx in range(1, len(valid)):
        _, prev_b, prev_a = valid[idx - 1]
        _, curr_b, curr_a = valid[idx]
        if abs((prev_b + curr_a) - curr_b) <= _BALANCE_TOLERANCE or abs((prev_b - curr_a) - curr_b) <= _BALANCE_TOLERANCE:
            asc_hits += 1
        if abs((curr_b + prev_a) - prev_b) <= _BALANCE_TOLERANCE or abs((curr_b - prev_a) - prev_b) <= _BALANCE_TOLERANCE:
            desc_hits += 1

    if asc_hits == 0 and desc_hits == 0:
        return

    is_ascending = asc_hits >= desc_hits
    for idx in range(1, len(valid)):
        prev_i, prev_b, prev_a = valid[idx - 1]
        curr_i, curr_b, curr_a = valid[idx]
        if is_ascending:
            target_txn = txns[curr_i]
            delta = curr_b - prev_b
            amt = curr_a
        else:
            target_txn = txns[prev_i]
            delta = prev_b - curr_b
            amt = prev_a

        if abs(delta - amt) <= _BALANCE_TOLERANCE:
            if target_txn.sign_source in {SignSource.DEFAULT, SignSource.KEYWORD, SignSource.UNKNOWN}:
                target_txn.raw_type = "INCOME"
                target_txn.sign_source = SignSource.RUNNING_BALANCE
                target_txn.confidence = max(target_txn.confidence, 0.97)
        elif abs(delta + amt) <= _BALANCE_TOLERANCE and target_txn.sign_source in {
            SignSource.DEFAULT,
            SignSource.KEYWORD,
            SignSource.UNKNOWN,
        }:
            target_txn.raw_type = "EXPENSE"
            target_txn.sign_source = SignSource.RUNNING_BALANCE
            target_txn.confidence = max(target_txn.confidence, 0.97)


def parse_revolut_rows(
    lines: list[str],
    currency: str,
    period_from: str | None = None,
    period_to: str | None = None,
) -> list[RawTxn] | None:
    filtered = strip_revolut_rejected_lines(lines)
    start_idx: int | None = None
    for idx, line in enumerate(filtered):
        low = line.lower()
        if any(m in low for m in _REVOLUT_START_MARKERS):
            start_idx = idx + 1
            break

    col_bounds_map: dict[str, int] = {}
    search_from = start_idx if start_idx is not None else 0
    for idx in range(search_from, min(len(filtered), search_from + 30)):
        ln = filtered[idx]
        if "|" in ln:
            hdr_cells = [c.strip().lower() for c in ln.split("|")]
            if (
                any(any(h in c for h in _REVOLUT_DATE_COL_HINTS) for c in hdr_cells)
                and any(any(h in c for h in _REVOLUT_DEBIT_COL_HINTS) for c in hdr_cells)
                and any(any(h in c for h in _REVOLUT_CREDIT_COL_HINTS) for c in hdr_cells)
            ):
                for c_idx, title in enumerate(hdr_cells):
                    if any(h in title for h in _REVOLUT_DEBIT_COL_HINTS):
                        col_bounds_map["debit"] = c_idx
                    elif any(h in title for h in _REVOLUT_CREDIT_COL_HINTS):
                        col_bounds_map["credit"] = c_idx
                    elif any(h in title for h in _REVOLUT_DESC_COL_HINTS):
                        col_bounds_map["desc"] = c_idx
                    elif any(h in title for h in _REVOLUT_BAL_COL_HINTS):
                        col_bounds_map["balance"] = c_idx
                start_idx = idx + 1
                break

    if start_idx is None:
        return None

    default_year = _resolve_default_year(filtered, period_to=period_to, period_from=period_from)

    # Tuple: (is_pending_section, block_lines)
    blocks: list[tuple[bool, list[str]]] = []
    in_pending_section = False
    in_pocket_section = False

    for line in filtered[start_idx:]:
        if is_noise_line(line):
            continue
        low = " ".join(line.lower().replace("|", " ").split())
        if (
            low.startswith(("выписка для ", "дата выписки:", "statement for ", "generated on", "wyciąg dla "))
            or low == "revolut"
            or (
                any(h in low for h in _REVOLUT_DATE_COL_HINTS)
                and any(h in low for h in _REVOLUT_DESC_COL_HINTS)
                and (any(h in low for h in _REVOLUT_DEBIT_COL_HINTS) or any(h in low for h in _REVOLUT_CREDIT_COL_HINTS))
            )
        ):
            continue

        # Section transitions — only standalone section headings (which may include a date range),
        # never metadata lines (e.g., "Получатель: Ubr* Pending.uber.com") or multi-column table rows.
        is_metadata_or_row = low.startswith(_METADATA_PREFIXES) or (
            "|" in line and sum(1 for c in line.split("|") if c.strip()) >= 2
        )
        if not is_metadata_or_row and len(low) < 90:
            if low == "pending" or any(low.startswith(m) for m in _REVOLUT_PENDING_SECTION_MARKERS):
                in_pending_section = True
                in_pocket_section = False
                continue
            if any(
                low == p or low.startswith((f"{p} ", f"{p}:", f"{p}("))
                for p in _REVOLUT_POCKET_SECTION_PREFIXES
            ):
                in_pocket_section = True
                continue
            if any(low.startswith(m) for m in _REVOLUT_START_MARKERS):
                in_pending_section = False
                in_pocket_section = False
                continue

        if in_pocket_section:
            continue

        orphan_ym = REVOLUT_ORPHAN_YEAR_RE.match(line.replace("|", "").strip())
        if orphan_ym and blocks:
            blocks[-1][1].append(f"__YEAR__:{orphan_ym.group(1)}")
            continue

        if has_textual_date(line):
            blocks.append((in_pending_section, [line]))
        elif blocks:
            blocks[-1][1].append(line)

    if not blocks:
        return None

    txns: list[RawTxn] = []
    for block_idx, (section_pending, block) in enumerate(blocks, start=1):
        orphan_year: str | None = None
        content_lines: list[str] = []
        for b_line in block:
            if b_line.startswith("__YEAR__:"):
                orphan_year = b_line.split(":", 1)[1]
            else:
                content_lines.append(b_line)

        joined_all = " ".join(content_lines)
        dt_str = parse_textual_date(joined_all, default_year=orphan_year or default_year)
        if not dt_str:
            continue

        rate_lines: list[str] = []
        fee_lines: list[str] = []
        non_rate_lines: list[str] = []
        for ln in content_lines:
            if REVOLUT_RATE_LINE_RE.search(ln):
                rate_lines.append(ln)
            elif REVOLUT_COMMISSION_LINE_RE.search(ln):
                fee_lines.append(ln)
            else:
                non_rate_lines.append(ln)

        orig_amt, orig_cur = _extract_fx_original(rate_lines, currency)
        fee_note = _extract_fee_note(fee_lines)

        forced_rev_type: str | None = None
        sign_source = SignSource.UNKNOWN
        chosen_cur = currency
        chosen_raw: str | None = None
        running_bal: Decimal | None = None

        # Scan ALL non-rate lines (not only line 0!) so wrapped dates/descriptions still resolve columns
        if col_bounds_map and non_rate_lines:
            deb_i = col_bounds_map.get("debit")
            cred_i = col_bounds_map.get("credit")
            bal_i = col_bounds_map.get("balance")
            for ln in non_rate_lines:
                if "|" not in ln:
                    continue
                cells = [c.strip() for c in ln.split("|")]
                if bal_i is not None and bal_i < len(cells) and running_bal is None:
                    bal_amts = extract_symbol_amounts(cells[bal_i], fallback_currency=currency)
                    if bal_amts:
                        running_bal = bal_amts[0].value
                if chosen_raw is not None:
                    # Capture continuation-line foreign currency amounts (e.g., Revolut "10 165,00 RUB" under "415,91 PLN")
                    if orig_amt is None:
                        for c_idx in (deb_i, cred_i):
                            if c_idx is not None and c_idx < len(cells) and cells[c_idx]:
                                foreign = [
                                    a
                                    for a in extract_symbol_amounts(cells[c_idx], fallback_currency=currency)
                                    if a.currency and a.currency != currency and a.value > 0
                                ]
                                if foreign:
                                    orig_amt = abs(foreign[0].value)
                                    orig_cur = foreign[0].currency
                                    break
                    continue
                deb_cell = cells[deb_i] if deb_i is not None and deb_i < len(cells) else ""
                cred_cell = cells[cred_i] if cred_i is not None and cred_i < len(cells) else ""
                deb_amts = [a for a in extract_symbol_amounts(deb_cell, fallback_currency=currency) if a.value != 0]
                cred_amts = [a for a in extract_symbol_amounts(cred_cell, fallback_currency=currency) if a.value != 0]
                if deb_amts and not cred_amts:
                    chosen_raw = deb_amts[0].raw_number
                    chosen_cur = deb_amts[0].currency or currency
                    forced_rev_type = "EXPENSE"
                    sign_source = SignSource.COLUMN_DEBIT
                elif cred_amts and not deb_amts:
                    chosen_raw = cred_amts[0].raw_number
                    chosen_cur = cred_amts[0].currency or currency
                    forced_rev_type = "INCOME"
                    sign_source = SignSource.COLUMN_CREDIT

        if chosen_raw is None:
            work_text = " | ".join(non_rate_lines)
            amt_matches: list[MatchedAmount] = []
            for a in extract_symbol_amounts(work_text, fallback_currency=currency):
                digits_only = re.sub(r"\D", "", a.raw_number)
                if not a.currency and not a.has_decimal and len(digits_only) >= 7:
                    continue
                if a.value == Decimal(0):
                    continue
                amt_matches.append(a)

            if not amt_matches:
                continue

            decimal_amts = [a for a in amt_matches if a.has_decimal or (a.currency and a.currency != currency)]
            pool = decimal_amts or amt_matches
            stmt_cur_amts = [a for a in pool if (a.currency or currency) == currency]
            selected_pool = stmt_cur_amts or pool
            chosen_amt = selected_pool[0]
            chosen_raw = chosen_amt.raw_number
            chosen_cur = chosen_amt.currency or currency
            if running_bal is None and len(selected_pool) >= 2:
                running_bal = selected_pool[-1].value

        low_block = joined_all.lower()
        desc_i = col_bounds_map.get("desc")
        merchant_parts: list[str] = []
        for ln in non_rate_lines:
            if desc_i is not None and "|" in ln:
                cells = [c.strip() for c in ln.split("|")]
                if desc_i < len(cells) and cells[desc_i]:
                    cand = cells[desc_i]
                    c_low = cand.lower()
                    if not c_low.startswith(_METADATA_PREFIXES) and not is_pure_amount_token(cand):
                        merchant_parts.append(cand)
                        continue
            parts = [p.strip() for p in ln.split("|") if p.strip()]
            for p in parts:
                p_low = p.lower()
                if has_textual_date(p) and len(p) < 28:
                    continue
                if p_low.startswith(_METADATA_PREFIXES):
                    continue
                if is_pure_amount_token(p):
                    continue
                merchant_parts.append(p)
                break
            if merchant_parts:
                break

        merchant: str | None = " ".join(merchant_parts).strip() or None

        city: str | None = None
        for ln in non_rate_lines:
            m_party = _PARTY_LINE_RE.search(ln)
            if m_party:
                if not merchant:
                    merchant = m_party.group(1).strip()
                if m_party.group(2):
                    city = clean_city(m_party.group(2))
                break

        confidence = 0.95
        if forced_rev_type is not None:
            op_type = forced_rev_type
        elif chosen_raw.startswith("-"):
            op_type = "EXPENSE"
            sign_source = SignSource.EXPLICIT_SIGN
        elif chosen_raw.startswith("+"):
            op_type = "INCOME"
            sign_source = SignSource.EXPLICIT_SIGN
        elif any(
            k in low_block
            for k in (
                "плата за доставку",
                "purchase of ",
                "пополнение телефона",
                "пополнение проездного",
                "exchange to ",
                "exchanged to ",
                "перевод, получатель",
                "transfer to ",
            )
        ):
            op_type = "EXPENSE"
            sign_source = SignSource.KEYWORD
        elif any(
            k in low_block
            for k in (
                "пополнение счета",
                "пополнение счёта",
                "top-up",
                "top up",
                "sell of ",
                "перевод от",
                "перевод, отправитель",
                "отправитель:",
                "transfer from ",
                "exchanged from ",
                "exchange from ",
                "возврат",
                "refund",
                "кэшбэк",
                "cashback",
                "doładowanie",
            )
        ):
            op_type = "INCOME"
            sign_source = SignSource.KEYWORD
        elif "получатель:" in low_block or "to:" in low_block or "odbiorca:" in low_block:
            op_type = "EXPENSE"
            sign_source = SignSource.KEYWORD
        else:
            op_type = "EXPENSE"
            sign_source = SignSource.DEFAULT
            confidence = 0.80

        # Also scan continuation lines for standalone foreign-currency amounts when no column map was used
        if orig_amt is None and len(non_rate_lines) > 1:
            for cont_ln in non_rate_lines[1:]:
                if cont_ln.strip().lower().startswith(_METADATA_PREFIXES):
                    continue
                foreign = [
                    a
                    for a in extract_symbol_amounts(cont_ln, fallback_currency=currency)
                    if a.currency and a.currency != currency and a.value > 0
                ]
                if foreign:
                    orig_amt = abs(foreign[0].value)
                    orig_cur = foreign[0].currency
                    break

        is_pending = section_pending or (running_bal is None and bool(_PENDING_STATUS_WORD_RE.search(low_block)))

        txns.append(
            RawTxn(
                date_time=dt_str,
                amount=chosen_raw,
                currency=chosen_cur,
                original_amount=orig_amt,
                original_currency=orig_cur,
                running_balance=running_bal,
                raw_type=op_type,
                sign_source=sign_source,
                merchant=merchant,
                city=city,
                mcc=None,
                note=fee_note,
                is_pending=is_pending,
                is_rejected=is_rejected_description(low_block),
                confidence=confidence,
                source_ref=f"revolut:b{block_idx}",
                has_time=False,
            )
        )

    if not txns:
        return None

    _reconcile_signs_via_running_balance(txns)
    return txns
