import re

from app.banks.common import (
    EXPENSE_OP_HINTS,
    EXPLICIT_EXPENSE_OVERRIDES,
    INCOMING_OP_HINTS,
    clean_city,
    is_rejected_status,
)
from app.banks.detector import BANK_SBER
from app.core.dates import STANDARD_DATE_RE
from app.core.money import (
    STRICT_CELL_AMOUNT_RE,
    STRICT_CURRENCY_AMOUNT_RE,
    STRICT_DECIMAL_AMOUNT_RE,
    extract_symbol_amounts,
    try_parse_amount,
)
from app.domain.models import RawTxn, SignSource

MCC_RE = re.compile(r"\b(\d{4})\b")


def map_table_columns(header_cells: list[str]) -> dict[str, int] | None:
    cols: dict[str, int] = {}
    for idx, cell in enumerate(header_cells):
        low = cell.lower().strip()
        if ("отображен" in low and "дата" in low) or "posting date" in low or "value date" in low:
            cols["posting_date"] = idx
        elif (
            ("совершен" in low and "дата" in low)
            or "время транзакции" in low
            or "transaction date" in low
            or "started date" in low
            or "booking date" in low
            or (("дата" in low or "date" in low or "data" in low or "datum" in low) and "tx_date" not in cols and "posting_date" not in cols)
        ):
            cols["tx_date"] = idx
        elif any(k in low for k in ("тип операции", "тип платежа", "категория", "type", "category", "kategoria")):
            cols.setdefault("op_kind", idx)
        elif any(k in low for k in ("статус", "status", "state")):
            cols["status"] = idx
        elif any(
            k in low
            for k in (
                "описание",
                "примечание",
                "назначение",
                "детали операции",
                "детализация",
                "description",
                "merchant",
                "details",
                "narrative",
                "opis",
                "kontrahent",
                "beschreibung",
                "buchungstext",
            )
        ):
            cols["description"] = idx
        elif any(k in low for k in ("валюте счет", "валюте счёта", "вал. счёт", "вал. счет", "account amount")):
            cols["account_amount"] = idx
        elif any(k in low for k in ("валюте операц", "вал. оп", "original amount", "transaction amount")):
            cols["op_amount"] = idx
        elif any(k in low for k in ("списан", "расход", "paid out", "money out", "debit", "withdrawal", "wypływ", "wypłat", "ausgang")):
            cols["debit_amount"] = idx
        elif any(k in low for k in ("пополнен", "приход", "зачислен", "paid in", "money in", "credit", "deposit", "wpływ", "wpłat", "eingang")):
            cols["credit_amount"] = idx
        elif any(k in low for k in ("сумма", "amount", "kwota", "betrag")) and "account_amount" not in cols:
            cols["account_amount"] = idx
        elif any(k in low for k in ("остаток", "balance", "saldo")):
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


def _pick_amount_from_cells(
    cells: list[str],
    cols: dict[str, int],
    fallback_currency: str,
) -> tuple[str | None, str, float | None, str | None]:
    acc_idx = cols.get("account_amount")
    op_idx = cols.get("op_amount")

    acc_cell = cells[acc_idx] if acc_idx is not None and acc_idx < len(cells) else ""
    op_cell = cells[op_idx] if op_idx is not None and op_idx < len(cells) else ""

    acc_matches = list(STRICT_CURRENCY_AMOUNT_RE.finditer(acc_cell)) or list(STRICT_DECIMAL_AMOUNT_RE.finditer(acc_cell))
    op_matches = list(STRICT_CURRENCY_AMOUNT_RE.finditer(op_cell)) or list(STRICT_DECIMAL_AMOUNT_RE.finditer(op_cell))

    orig_amt: float | None = None
    orig_cur: str | None = None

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

    if not acc_matches and acc_cell.strip():
        sym_acc = extract_symbol_amounts(acc_cell, fallback_currency=fallback_currency)
        if len(sym_acc) == 1:
            return sym_acc[0].raw_number, (sym_acc[0].currency or fallback_currency), None, None

    if op_matches:
        m = op_matches[0]
        return m.group(1), (m.group(2) or fallback_currency).upper(), None, None

    if op_cell.strip():
        sym_op = extract_symbol_amounts(op_cell, fallback_currency=fallback_currency)
        if len(sym_op) == 1:
            return sym_op[0].raw_number, (sym_op[0].currency or fallback_currency), None, None

    return None, fallback_currency, None, None


def _resolve_table_operation_type(
    raw_amt_str: str,
    forced_op_type: str | None,
    forced_sign_source: SignSource | None,
    op_kind: str,
    desc: str,
    bank_name: str | None,
) -> tuple[str, SignSource, float]:
    if forced_op_type is not None and forced_sign_source is not None:
        return forced_op_type, forced_sign_source, 0.95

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
) -> list[RawTxn] | None:
    current_cols: dict[str, int] | None = None
    found_header = False
    txns: list[RawTxn] = []
    merged_date_skips = 0
    candidate_rows = 0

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

        tx_dates = list(STANDARD_DATE_RE.finditer(tx_cell))
        post_dates = list(STANDARD_DATE_RE.finditer(post_cell))
        if not tx_dates and not post_dates:
            continue

        candidate_rows += 1

        if len(tx_dates) > 1 or len(post_dates) > 1:
            merged_date_skips += 1
            continue

        date_match = tx_dates[0] if tx_dates else post_dates[0]
        date_str = f"{date_match.group(1)} {date_match.group(2)}" if date_match.group(2) else date_match.group(1)

        raw_amt_str, op_cur, orig_amt, orig_cur = _pick_amount_from_cells(cells, current_cols, currency)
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
                op_cur = (deb_m[0].group(2) or currency).upper()
                forced_op_type = "EXPENSE"
                forced_sign_source = SignSource.COLUMN_DEBIT
            elif cred_m and not deb_m:
                raw_amt_str = cred_m[0].group(1)
                op_cur = (cred_m[0].group(2) or currency).upper()
                forced_op_type = "INCOME"
                forced_sign_source = SignSource.COLUMN_CREDIT
            else:
                deb_sym = extract_symbol_amounts(deb_cell, fallback_currency=currency)
                cred_sym = extract_symbol_amounts(cred_cell, fallback_currency=currency)
                if deb_sym and not cred_sym:
                    raw_amt_str = deb_sym[0].raw_number
                    op_cur = deb_sym[0].currency or currency
                    forced_op_type = "EXPENSE"
                    forced_sign_source = SignSource.COLUMN_DEBIT
                elif cred_sym and not deb_sym:
                    raw_amt_str = cred_sym[0].raw_number
                    op_cur = cred_sym[0].currency or currency
                    forced_op_type = "INCOME"
                    forced_sign_source = SignSource.COLUMN_CREDIT

        if not raw_amt_str:
            continue

        running_bal = None
        if "balance" in current_cols and current_cols["balance"] < len(cells):
            bal_sym = extract_symbol_amounts(cells[current_cols["balance"]], fallback_currency=currency)
            if bal_sym:
                running_bal = bal_sym[0].value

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
