import re
from datetime import date

from app.banks.common import (
    EXPENSE_OP_HINTS,
    EXPLICIT_EXPENSE_OVERRIDES,
    INCOMING_OP_HINTS,
    clean_city,
    is_rejected_status,
)
from app.banks.detector import BANK_SBER
from app.core.currency import is_valid_iso_currency, normalize_currency
from app.core.dates import (
    STANDARD_DATE_RE,
    has_textual_date,
    parse_textual_date,
)
from app.core.money import (
    STRICT_CELL_AMOUNT_RE,
    STRICT_CURRENCY_AMOUNT_RE,
    STRICT_DECIMAL_AMOUNT_RE,
    extract_symbol_amounts,
    is_pure_amount_token,
    try_parse_amount,
)
from app.domain.models import RawTxn, SignSource

MCC_RE = re.compile(r"\b(\d{4})\b")

_DR_TOKENS = frozenset({"d", "dr", "dt", "s", "soll", "д", "дт", "дебет", "debit", "расход", "списание", "out", "outgoing"})
_CR_TOKENS = frozenset({"c", "cr", "kt", "h", "haben", "к", "кт", "кредит", "credit", "приход", "пополнение", "зачисление", "in", "incoming"})
_SUMMARY_SKIP_SUBSTRINGS = (
    "итого",
    "всего",
    "остаток на начало",
    "остаток на конец",
    "баланс на начало",
    "баланс на конец",
    "opening balance",
    "closing balance",
    "total",
    "subtotal",
    "razem",
    "saldo początkowe",
    "saldo końcowe",
    "страница ",
    "page ",
)


def map_table_columns(header_cells: list[str]) -> dict[str, int] | None:
    cols: dict[str, int] = {}
    for idx, cell in enumerate(header_cells):
        low = cell.lower().strip()
        if not low:
            continue
        if ("отображен" in low and "дата" in low) or "posting date" in low or "value date" in low or "valuta" in low or "wertstellung" in low:
            cols["posting_date"] = idx
        elif (
            ("совершен" in low and "дата" in low)
            or "время транзакции" in low
            or "transaction date" in low
            or "started date" in low
            or "booking date" in low
            or "buchungsdatum" in low
            or (
                any(k in low for k in ("дата", "date", "data", "datum", "fecha"))
                and "tx_date" not in cols
                and "posting_date" not in cols
            )
        ):
            cols["tx_date"] = idx
        elif any(k in low for k in ("тип операции", "тип платежа", "категория", "type", "category", "kategoria")):
            cols.setdefault("op_kind", idx)
        elif any(k in low for k in ("статус", "status", "state")):
            cols["status"] = idx
        elif any(
            k in low
            for k in (
                "д/к",
                "дт/кт",
                "d/c",
                "dr/cr",
                "cr/dr",
                "debit/credit",
                "soll/haben",
                "s/h",
                "направление",
                "direction",
            )
        ):
            cols["dr_cr"] = idx
        elif any(
            k in low
            for k in (
                "описание",
                "примечание",
                "назначение",
                "детали операции",
                "детализация",
                "контрагент",
                "получатель",
                "description",
                "merchant",
                "details",
                "narrative",
                "counterparty",
                "payee",
                "beneficiary",
                "opis",
                "kontrahent",
                "beschreibung",
                "buchungstext",
                "verwendungszweck",
                "empfänger",
                "libellé",
                "concepto",
            )
        ):
            cols.setdefault("description", idx)
        elif any(k in low for k in ("валюте счет", "валюте счёта", "вал. счёт", "вал. счет", "account amount")):
            cols["account_amount"] = idx
        elif any(k in low for k in ("валюте операц", "вал. оп", "original amount", "transaction amount")):
            cols["op_amount"] = idx
        elif low in {"валюта", "currency", "waluta", "währung", "devise", "moneda", "ccy", "curr"} or (
            any(k in low for k in ("валют", "currency", "waluta", "währung"))
            and not any(k in low for k in ("сумм", "amount", "счет", "счёт", "операц"))
        ):
            cols["currency"] = idx
        elif any(
            k in low
            for k in (
                "списан",
                "расход",
                "дебет",
                "paid out",
                "money out",
                "debit",
                "withdrawal",
                "wypływ",
                "wypłat",
                "ausgang",
                "soll",
                "débit",
                "cargo",
            )
        ):
            cols["debit_amount"] = idx
        elif any(
            k in low
            for k in (
                "пополнен",
                "приход",
                "зачислен",
                "кредит",
                "paid in",
                "money in",
                "credit",
                "deposit",
                "wpływ",
                "wpłat",
                "eingang",
                "haben",
                "crédit",
                "abono",
            )
        ):
            cols["credit_amount"] = idx
        elif any(k in low for k in ("сумма", "amount", "kwota", "betrag", "montant", "importe", "valor")) and "account_amount" not in cols:
            cols["account_amount"] = idx
        elif any(k in low for k in ("остаток", "balance", "saldo", "solde")):
            cols["balance"] = idx
        elif any(k in low for k in ("город", "место", "city", "location")):
            cols["city"] = idx
        elif "mcc" in low or "мсс" in low:
            cols["mcc"] = idx

    if ("tx_date" in cols or "posting_date" in cols) and (
        "account_amount" in cols or "op_amount" in cols or "debit_amount" in cols or "credit_amount" in cols
    ):
        return cols
    return None


def _cell_has_date(cell: str) -> bool:
    return bool(STANDARD_DATE_RE.search(cell) or has_textual_date(cell))


def _infer_columns_from_data(lines: list[str]) -> dict[str, int] | None:
    """
    Bank-agnostic data-driven column profiler: infers date, amount/debit/credit, balance,
    currency, dr_cr, and description columns directly from pipe-delimited cell data when
    column headers are missing or in an unrecognized language.
    """
    rows_by_width: dict[int, list[list[str]]] = {}
    for ln in lines:
        if "|" not in ln:
            continue
        cells = [c.strip() for c in ln.split("|")]
        if len(cells) < 3:
            continue
        if any(_cell_has_date(c) for c in cells):
            rows_by_width.setdefault(len(cells), []).append(cells)

    if not rows_by_width:
        return None

    width, sample = max(rows_by_width.items(), key=lambda kv: len(kv[1]))
    if len(sample) < 2:
        return None
    sample = sample[:60]
    n_rows = len(sample)

    date_cols: list[int] = []
    amt_cols: list[int] = []
    cur_cols: list[int] = []
    drcr_cols: list[int] = []
    text_scores: dict[int, float] = {}

    for col_idx in range(width):
        vals = [r[col_idx] for r in sample if col_idx < len(r)]
        non_empty = [v for v in vals if v]
        if not non_empty:
            continue
        date_hits = sum(1 for v in non_empty if _cell_has_date(v) and len(v) <= 32)
        amt_hits = sum(1 for v in non_empty if is_pure_amount_token(v))
        cur_hits = sum(1 for v in non_empty if is_valid_iso_currency(v))
        drcr_hits = sum(1 for v in non_empty if v.lower().strip(".") in _DR_TOKENS or v.lower().strip(".") in _CR_TOKENS)

        if date_hits / n_rows >= 0.60:
            date_cols.append(col_idx)
        elif cur_hits / len(non_empty) >= 0.75 and len(non_empty) / n_rows >= 0.50:
            cur_cols.append(col_idx)
        elif drcr_hits / len(non_empty) >= 0.75 and len(non_empty) / n_rows >= 0.50:
            drcr_cols.append(col_idx)
        elif amt_hits / len(non_empty) >= 0.70 and amt_hits >= 1:
            amt_cols.append(col_idx)
        else:
            avg_len = sum(len(v) for v in non_empty) / len(non_empty)
            text_scores[col_idx] = avg_len * (len(non_empty) / n_rows)

    if not date_cols or not amt_cols:
        return None

    cols: dict[str, int] = {"tx_date": date_cols[0]}
    if len(date_cols) >= 2:
        cols["posting_date"] = date_cols[1]
    if cur_cols:
        cols["currency"] = cur_cols[0]
    if drcr_cols:
        cols["dr_cr"] = drcr_cols[0]
    if text_scores:
        cols["description"] = max(text_scores.items(), key=lambda kv: kv[1])[0]

    if len(amt_cols) == 1:
        cols["account_amount"] = amt_cols[0]
    elif len(amt_cols) == 2:
        c0, c1 = amt_cols[0], amt_cols[1]
        excl = sum(1 for r in sample if bool(r[c0]) != bool(r[c1]))
        if excl / n_rows >= 0.70:
            cols["debit_amount"] = c0
            cols["credit_amount"] = c1
        else:
            # First is transaction amount, second (rightmost) is running balance
            cols["account_amount"] = c0
            cols["balance"] = c1
    else:
        c0, c1, c2 = amt_cols[-3], amt_cols[-2], amt_cols[-1]
        excl = sum(1 for r in sample if bool(r[c0]) != bool(r[c1]))
        if excl / n_rows >= 0.65:
            cols["debit_amount"] = c0
            cols["credit_amount"] = c1
            cols["balance"] = c2
        else:
            cols["account_amount"] = amt_cols[0]
            cols["balance"] = amt_cols[-1]

    return cols


def _extract_date_from_cell(cell: str, default_year: str) -> tuple[str | None, int]:
    """Extracts numeric or textual date from a cell. Returns (date_str, match_count)."""
    std = list(STANDARD_DATE_RE.finditer(cell))
    if std:
        if len(std) > 1:
            return None, len(std)
        m = std[0]
        dt_str = f"{m.group(1)} {m.group(2)}" if m.group(2) else m.group(1)
        return dt_str, 1

    if has_textual_date(cell):
        parsed = parse_textual_date(cell, default_year=default_year)
        if parsed:
            return parsed, 1

    return None, 0


def _resolve_default_year(lines: list[str], period_to: str | None, period_from: str | None) -> str:
    for p in (period_to, period_from):
        if p:
            ym = re.search(r"\b(20\d{2})\b", p)
            if ym:
                return ym.group(1)
    for ln in lines[:40]:
        ym = re.search(r"\b(20\d{2})\b", ln)
        if ym:
            return ym.group(1)
    return str(date.today().year)


def _pick_amount_from_cells(
    cells: list[str],
    cols: dict[str, int],
    fallback_currency: str,
) -> tuple[str | None, str, float | None, str | None]:
    acc_idx = cols.get("account_amount")
    op_idx = cols.get("op_amount")

    acc_cell = cells[acc_idx] if acc_idx is not None and acc_idx < len(cells) else ""
    op_cell = cells[op_idx] if op_idx is not None and op_idx < len(cells) else ""

    acc_sym = extract_symbol_amounts(acc_cell, fallback_currency=fallback_currency) if acc_cell.strip() else []
    op_sym = extract_symbol_amounts(op_cell, fallback_currency=fallback_currency) if op_cell.strip() else []

    # Handle accounting parentheses like "(123.45)" cleanly
    acc_stripped = acc_cell.strip()
    if acc_stripped.startswith("(") and acc_stripped.endswith(")") and len(acc_sym) == 1:
        raw_val = acc_sym[0].raw_number
        if not raw_val.startswith(("-", "+")):
            raw_val = f"-{raw_val}"
        return raw_val, (acc_sym[0].currency or fallback_currency), None, None

    acc_matches = list(STRICT_CURRENCY_AMOUNT_RE.finditer(acc_cell)) or list(STRICT_DECIMAL_AMOUNT_RE.finditer(acc_cell))
    op_matches = list(STRICT_CURRENCY_AMOUNT_RE.finditer(op_cell)) or list(STRICT_DECIMAL_AMOUNT_RE.finditer(op_cell))

    orig_amt: float | None = None
    orig_cur: str | None = None

    if len(acc_sym) == 1 and (acc_sym[0].dr_cr or not acc_matches):
        acc_cur = acc_sym[0].currency or fallback_currency
        if len(op_sym) == 1:
            o_cur = op_sym[0].currency or acc_cur
            if o_cur != acc_cur and op_sym[0].value != 0:
                orig_amt = float(abs(op_sym[0].value))
                orig_cur = o_cur
        return acc_sym[0].raw_number, acc_cur, orig_amt, orig_cur

    if len(acc_matches) == 1:
        m = acc_matches[0]
        acc_cur = (m.group(2) or fallback_currency).upper()
        if len(op_matches) == 1:
            op_cur = (op_matches[0].group(2) or acc_cur).upper()
            op_dec = try_parse_amount(op_matches[0].group(1))
            if op_cur != acc_cur and op_dec is not None and op_dec != 0:
                orig_amt = float(abs(op_dec))
                orig_cur = op_cur
        return m.group(1), acc_cur, orig_amt, orig_cur

    if len(acc_matches) >= 2:
        if op_matches:
            op_dec = try_parse_amount(op_matches[0].group(1))
            if op_dec is not None:
                op_val = abs(op_dec)
                for m in acc_matches:
                    cand = try_parse_amount(m.group(1))
                    if cand is not None and abs(cand) == op_val:
                        return m.group(1), (m.group(2) or fallback_currency).upper(), None, None
        for m in acc_matches:
            if m.group(1).strip().startswith(("-", "+")):
                return m.group(1), (m.group(2) or fallback_currency).upper(), None, None
        return None, fallback_currency, None, None

    if op_matches:
        m = op_matches[0]
        return m.group(1), (m.group(2) or fallback_currency).upper(), None, None

    if len(op_sym) == 1:
        return op_sym[0].raw_number, (op_sym[0].currency or fallback_currency), None, None

    return None, fallback_currency, None, None


def _resolve_table_operation_type(
    raw_amt_str: str,
    forced_op_type: str | None,
    forced_sign_source: SignSource | None,
    dr_cr_val: str,
    op_kind: str,
    desc: str,
    bank_name: str | None,
) -> tuple[str, SignSource, float]:
    if forced_op_type is not None and forced_sign_source is not None:
        return forced_op_type, forced_sign_source, 0.95

    drcr_low = dr_cr_val.strip().lower().rstrip(".")
    if drcr_low in _DR_TOKENS:
        return "EXPENSE", SignSource.COLUMN_DEBIT, 0.96
    if drcr_low in _CR_TOKENS:
        return "INCOME", SignSource.COLUMN_CREDIT, 0.96

    amt_clean = raw_amt_str.strip()
    if amt_clean.startswith("-") or (amt_clean.startswith("(") and amt_clean.endswith(")")):
        return "EXPENSE", SignSource.EXPLICIT_SIGN, 0.95
    if amt_clean.startswith("+"):
        return "INCOME", SignSource.EXPLICIT_SIGN, 0.95

    op_kind_low = op_kind.lower()
    combined_low = f"{op_kind} {desc}".lower()

    if any(override in combined_low for override in EXPLICIT_EXPENSE_OVERRIDES):
        return "EXPENSE", SignSource.KEYWORD, 0.95

    if op_kind_low:
        if any(kw in op_kind_low for kw in EXPENSE_OP_HINTS):
            return "EXPENSE", SignSource.KEYWORD, 0.95
        if any(kw in op_kind_low for kw in INCOMING_OP_HINTS):
            return "INCOME", SignSource.KEYWORD, 0.95

    if any(kw in combined_low for kw in EXPENSE_OP_HINTS):
        return "EXPENSE", SignSource.KEYWORD, 0.95
    if any(kw in combined_low for kw in INCOMING_OP_HINTS):
        return "INCOME", SignSource.KEYWORD, 0.95

    if bank_name == BANK_SBER:
        return "EXPENSE", SignSource.EXPLICIT_SIGN, 0.95

    return "EXPENSE", SignSource.DEFAULT, 0.80


def parse_structured_tables(
    lines: list[str],
    bank_name: str | None,
    currency: str,
    *,
    period_from: str | None = None,
    period_to: str | None = None,
) -> list[RawTxn] | None:
    current_cols: dict[str, int] | None = None
    found_header = False
    txns: list[RawTxn] = []
    merged_date_skips = 0
    candidate_rows = 0
    default_year = _resolve_default_year(lines, period_to=period_to, period_from=period_from)

    # First pass: check if any explicit header exists; otherwise infer columns statistically from data
    has_explicit_header = any(
        "|" in ln and map_table_columns([c.strip() for c in ln.split("|")]) is not None
        for ln in lines
    )
    if not has_explicit_header:
        inferred = _infer_columns_from_data(lines)
        if inferred is not None:
            current_cols = inferred
            found_header = True

    for line_no, line in enumerate(lines, start=1):
        if "|" not in line:
            continue
        cells = [c.strip() for c in line.split("|")]
        maybe_cols = map_table_columns(cells)
        if maybe_cols is not None:
            current_cols = maybe_cols
            found_header = True
            continue

        if not current_cols:
            continue

        tx_idx = current_cols.get("tx_date")
        post_idx = current_cols.get("posting_date")

        tx_cell = cells[tx_idx] if tx_idx is not None and tx_idx < len(cells) else ""
        post_cell = cells[post_idx] if post_idx is not None and post_idx < len(cells) else ""

        tx_date_str, tx_count = _extract_date_from_cell(tx_cell, default_year)
        post_date_str, post_count = _extract_date_from_cell(post_cell, default_year)

        if tx_count == 0 and post_count == 0:
            # Multi-line row continuation: attach extra description lines to previous parsed transaction
            if txns:
                low_line = " ".join(line.lower().replace("|", " ").split())
                if not any(skip in low_line for skip in _SUMMARY_SKIP_SUBSTRINGS):
                    desc_idx = current_cols.get("description")
                    extra_desc = cells[desc_idx] if desc_idx is not None and desc_idx < len(cells) else ""
                    if extra_desc and not is_pure_amount_token(extra_desc):
                        prev_m = txns[-1].merchant or ""
                        if extra_desc not in prev_m:
                            txns[-1].merchant = f"{prev_m} {extra_desc}".strip()
            continue

        candidate_rows += 1

        if tx_count > 1 or post_count > 1:
            merged_date_skips += 1
            continue

        date_str = tx_date_str or post_date_str
        assert date_str is not None

        # Check dedicated Currency column if present
        row_currency = currency
        if "currency" in current_cols and current_cols["currency"] < len(cells):
            cur_cell = cells[current_cols["currency"]].strip()
            if cur_cell and is_valid_iso_currency(cur_cell):
                row_currency = normalize_currency(cur_cell, currency)

        raw_amt_str, op_cur, orig_amt, orig_cur = _pick_amount_from_cells(cells, current_cols, row_currency)
        forced_op_type: str | None = None
        forced_sign_source: SignSource | None = None

        if not raw_amt_str and ("debit_amount" in current_cols or "credit_amount" in current_cols):
            deb_idx = current_cols.get("debit_amount")
            cred_idx = current_cols.get("credit_amount")
            deb_cell = cells[deb_idx] if deb_idx is not None and deb_idx < len(cells) else ""
            cred_cell = cells[cred_idx] if cred_idx is not None and cred_idx < len(cells) else ""
            deb_m = list(STRICT_CURRENCY_AMOUNT_RE.finditer(deb_cell)) or list(STRICT_CELL_AMOUNT_RE.finditer(deb_cell))
            cred_m = list(STRICT_CURRENCY_AMOUNT_RE.finditer(cred_cell)) or list(STRICT_CELL_AMOUNT_RE.finditer(cred_cell))
            if deb_m and not cred_m:
                raw_amt_str = deb_m[0].group(1)
                op_cur = (deb_m[0].group(2) or row_currency).upper()
                forced_op_type = "EXPENSE"
                forced_sign_source = SignSource.COLUMN_DEBIT
            elif cred_m and not deb_m:
                raw_amt_str = cred_m[0].group(1)
                op_cur = (cred_m[0].group(2) or row_currency).upper()
                forced_op_type = "INCOME"
                forced_sign_source = SignSource.COLUMN_CREDIT
            else:
                deb_sym = extract_symbol_amounts(deb_cell, fallback_currency=row_currency)
                cred_sym = extract_symbol_amounts(cred_cell, fallback_currency=row_currency)
                if deb_sym and not cred_sym:
                    raw_amt_str = deb_sym[0].raw_number
                    op_cur = deb_sym[0].currency or row_currency
                    forced_op_type = "EXPENSE"
                    forced_sign_source = SignSource.COLUMN_DEBIT
                elif cred_sym and not deb_sym:
                    raw_amt_str = cred_sym[0].raw_number
                    op_cur = cred_sym[0].currency or row_currency
                    forced_op_type = "INCOME"
                    forced_sign_source = SignSource.COLUMN_CREDIT

        if not raw_amt_str:
            continue

        running_bal = None
        if "balance" in current_cols and current_cols["balance"] < len(cells):
            bal_sym = extract_symbol_amounts(cells[current_cols["balance"]], fallback_currency=row_currency)
            if bal_sym:
                running_bal = bal_sym[0].value

        dr_cr_val = (
            cells[current_cols["dr_cr"]]
            if "dr_cr" in current_cols and current_cols["dr_cr"] < len(cells)
            else ""
        )
        op_kind = (
            cells[current_cols["op_kind"]]
            if "op_kind" in current_cols and current_cols["op_kind"] < len(cells)
            else ""
        )
        desc = (
            cells[current_cols["description"]]
            if "description" in current_cols and current_cols["description"] < len(cells)
            else ""
        )
        if not desc and "Описание:" in line:
            desc = line.split("Описание:", 1)[1].strip()

        city_raw = (
            cells[current_cols["city"]]
            if "city" in current_cols and current_cols["city"] < len(cells)
            else ""
        )
        mcc_raw = (
            cells[current_cols["mcc"]]
            if "mcc" in current_cols and current_cols["mcc"] < len(cells)
            else ""
        )

        mcc_match = MCC_RE.search(mcc_raw)
        mcc = mcc_match.group(1) if mcc_match and not mcc_match.group(1).startswith("202") else None

        status_raw = (
            cells[current_cols["status"]]
            if "status" in current_cols and current_cols["status"] < len(cells)
            else ""
        )
        status_low = status_raw.lower()
        rejected = bool(status_low and is_rejected_status(status_low))

        op_type, sign_source, confidence = _resolve_table_operation_type(
            raw_amt_str=raw_amt_str,
            forced_op_type=forced_op_type,
            forced_sign_source=forced_sign_source,
            dr_cr_val=dr_cr_val,
            op_kind=op_kind,
            desc=desc,
            bank_name=bank_name,
        )

        is_pending = (
            "в обработке" in post_cell.lower()
            or "в обработке" in status_low
            or "pending" in status_low
            or "ожидани" in status_low
            or "в обработке" in line.lower()
        )

        txns.append(
            RawTxn(
                date_time=date_str,
                amount=raw_amt_str,
                currency=op_cur,
                original_amount=orig_amt,
                original_currency=orig_cur,
                running_balance=running_bal,
                raw_type=op_type,
                sign_source=sign_source,
                merchant=desc or op_kind or None,
                operation_kind=op_kind or None,
                city=clean_city(city_raw),
                mcc=mcc,
                note=None,
                is_pending=is_pending,
                is_rejected=rejected,
                confidence=confidence,
                source_ref=f"table:l{line_no}",
            )
        )

    if candidate_rows > 0 and (merged_date_skips / candidate_rows) > 0.30:
        return None

    return txns if found_header and txns else None
