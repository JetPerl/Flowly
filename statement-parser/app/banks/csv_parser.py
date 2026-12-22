import csv
import io
from collections import Counter
from decimal import Decimal

from app.banks.common import (
    extract_opening_and_closing_balances,
    extract_period,
    is_rejected_status,
)
from app.banks.detector import detect_bank_and_currency
from app.core.currency import normalize_currency
from app.core.dates import detect_us_date_order
from app.core.money import parse_amount, try_parse_amount
from app.domain.models import QualityReport, RawTxn, SignSource
from app.normalization.balance_sign import reconcile_signs_via_running_balance
from app.normalization.normalizer import normalize_and_validate
from app.schemas import (
    CategoryInput,
    NoticeSeverity,
    OperationType,
    ParseNotice,
    StatementParseResponse,
)

_DATE_COL_CANDIDATES = (
    "completed date",
    "started date",
    "transaction date",
    "booking date",
    "value date",
    "date",
    "дата операции",
    "дата платежа",
    "дата совершения",
    "дата",
    "data",
    "datum",
    "fecha",
)
_AMOUNT_COL_CANDIDATES = (
    "amount",
    "transaction amount",
    "сумма операции",
    "сумма в валюте счёта",
    "сумма в валюте счета",
    "сумма",
    "kwota",
    "betrag",
    "montant",
    "importe",
)
_DEBIT_COL_CANDIDATES = (
    "paid out",
    "money out",
    "debit",
    "withdrawal",
    "расход",
    "списание",
    "дебет",
    "wypływy",
    "wypłata",
    "ausgang",
    "soll",
    "débit",
)
_CREDIT_COL_CANDIDATES = (
    "paid in",
    "money in",
    "credit",
    "deposit",
    "приход",
    "пополнение",
    "зачисление",
    "кредит",
    "wpływy",
    "wpłata",
    "eingang",
    "haben",
    "crédit",
)
_DR_CR_COL_CANDIDATES = ("d/c", "dr/cr", "cr/dr", "debit/credit", "д/к", "дт/кт", "направление", "direction", "soll/haben")
_DR_VALS = frozenset({"d", "dr", "dt", "s", "soll", "д", "дт", "дебет", "debit", "расход", "списание", "out", "outgoing"})
_CR_VALS = frozenset({"c", "cr", "kt", "h", "haben", "к", "кт", "кредит", "credit", "приход", "пополнение", "зачисление", "in", "incoming"})


def _match_category(
    raw_name: str | None,
    op_type: OperationType,
    categories: list[CategoryInput],
) -> int | None:
    if not raw_name or op_type == OperationType.TRANSFER:
        return None
    target = raw_name.strip().lower()
    for cat in categories:
        if cat.type == op_type and cat.name.strip().lower() == target:
            return cat.id
    return None


def _detect_delimiter_for_line(line: str) -> str:
    try:
        dialect = csv.Sniffer().sniff(line, delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        pass
    counts = {d: line.count(d) for d in (",", ";", "\t")}
    best = max(counts.items(), key=lambda kv: kv[1])
    return best[0] if best[1] > 0 else ","


def _find_col(fieldnames: list[str], candidates: tuple[str, ...]) -> str | None:
    low_map = {name.strip().lower(): name for name in fieldnames if name}
    for cand in candidates:
        if cand in low_map:
            return low_map[cand]
    for cand in candidates:
        for low, orig in low_map.items():
            if cand in low:
                return orig
    return None


def _looks_like_statement_header(fields: list[str]) -> bool:
    if len([f for f in fields if f.strip()]) < 2:
        return False
    cleaned = [f.strip() for f in fields if f]
    if "Дата" in cleaned and "Сумма" in cleaned:
        return True
    has_date = _find_col(cleaned, _DATE_COL_CANDIDATES) is not None
    has_amt = (
        _find_col(cleaned, _AMOUNT_COL_CANDIDATES) is not None
        or _find_col(cleaned, _DEBIT_COL_CANDIDATES) is not None
        or _find_col(cleaned, _CREDIT_COL_CANDIDATES) is not None
    )
    return has_date and has_amt


def _locate_csv_header(csv_text: str, max_preamble_lines: int = 15) -> tuple[str, str, list[str]]:
    """
    Skips bank metadata preamble rows (e.g. account number, period, balances at top of CSV/XLSX)
    and returns (preamble_text, table_csv_text, detected_delimiter).
    """
    raw_lines = csv_text.splitlines()
    non_empty_indices = [i for i, ln in enumerate(raw_lines) if ln.strip()]
    if not non_empty_indices:
        return "", "", ","

    for pos, line_idx in enumerate(non_empty_indices[:max_preamble_lines]):
        line = raw_lines[line_idx]
        delim = _detect_delimiter_for_line(line)
        try:
            fields = next(csv.reader([line], delimiter=delim))
        except csv.Error:
            continue
        if _looks_like_statement_header(fields):
            preamble = "\n".join(raw_lines[:line_idx])
            body = "\n".join(raw_lines[line_idx:])
            return preamble, body, delim

    first_idx = non_empty_indices[0]
    first_delim = _detect_delimiter_for_line(raw_lines[first_idx])
    return "", "\n".join(raw_lines[first_idx:]), first_delim


def _parse_generic_bank_csv(
    rows: list[dict[str, str]],
    fieldnames: list[str],
    categories: list[CategoryInput],
    fallback_currency: str,
    preamble_text: str = "",
) -> tuple[StatementParseResponse, QualityReport] | None:
    """
    Universal bank CSV/XLSX parser supporting Revolut, Wise, N26, Monzo, T-Bank, Priorbank,
    Belarusbank, and arbitrary Date + Amount (or Debit/Credit + DR/CR) exports.
    """
    date_col = _find_col(fieldnames, _DATE_COL_CANDIDATES)
    amount_col = _find_col(fieldnames, _AMOUNT_COL_CANDIDATES)
    debit_col = _find_col(fieldnames, _DEBIT_COL_CANDIDATES)
    credit_col = _find_col(fieldnames, _CREDIT_COL_CANDIDATES)

    if not date_col or (not amount_col and not (debit_col or credit_col)):
        return None

    desc_col = _find_col(
        fieldnames,
        ("description", "merchant", "payee", "counterparty", "описание", "контрагент", "назначение", "opis", "verwendungszweck", "libellé", "concepto"),
    )
    type_col = _find_col(fieldnames, ("type", "operation type", "тип операции", "тип"))
    drcr_col = _find_col(fieldnames, _DR_CR_COL_CANDIDATES)
    currency_col = _find_col(fieldnames, ("currency", "валюта", "waluta", "währung", "devise", "ccy"))
    balance_col = _find_col(fieldnames, ("balance", "остаток", "saldo", "solde"))
    fee_col = _find_col(fieldnames, ("fee", "комиссия", "opłata"))
    state_col = _find_col(fieldnames, ("state", "status", "статус"))
    cat_col = _find_col(fieldnames, ("category", "категория", "kategoria"))
    note_col = _find_col(fieldnames, ("note", "reference", "примечание", "комментарий"))
    mcc_col = _find_col(fieldnames, ("mcc", "мсс"))

    is_revolut_csv = any(
        (name or "").strip().lower() in {"started date", "completed date", "product"} for name in fieldnames
    ) and bool(state_col)

    preamble_bank, preamble_cur = (
        detect_bank_and_currency(preamble_text, fallback_currency)
        if preamble_text.strip()
        else (None, fallback_currency)
    )
    opening_bal, closing_bal = (
        extract_opening_and_closing_balances(preamble_text)
        if preamble_text.strip()
        else (None, None)
    )
    period_from, period_to = extract_period(preamble_text) if preamble_text.strip() else (None, None)

    raw_dates_sample = [(r.get(date_col) or "").strip() for r in rows[:200]]
    prefer_us = detect_us_date_order(raw_dates_sample)

    raw_txns: list[RawTxn] = []
    currency_counts: Counter[str] = Counter()

    for row_idx, row in enumerate(rows, start=2):
        raw_date = (row.get(date_col) or "").strip()
        if not raw_date and is_revolut_csv:
            alt_date = _find_col(fieldnames, ("started date",))
            raw_date = (row.get(alt_date) or "").strip() if alt_date else ""
        if not raw_date:
            continue

        state_val = (row.get(state_col) or "").strip().lower() if state_col else ""
        is_rejected = bool(state_val and is_rejected_status(state_val))
        is_pending = state_val in {"pending", "в обработке", "processing"}

        drcr_val = (row.get(drcr_col) or "").strip().lower().rstrip(".") if drcr_col else ""
        fee_val = try_parse_amount((row.get(fee_col) or "").strip()) if fee_col else None
        fee_abs = abs(fee_val) if fee_val is not None and fee_val != 0 else None

        raw_amt: Decimal | None = None
        sign_source = SignSource.EXPLICIT_SIGN
        op_type_str = "EXPENSE"

        if amount_col and (row.get(amount_col) or "").strip():
            raw_amt_str = (row.get(amount_col) or "").strip()
            raw_amt = try_parse_amount(raw_amt_str)
            if raw_amt is None or raw_amt == 0:
                continue
            if drcr_val in _DR_VALS:
                raw_amt = -abs(raw_amt)
                op_type_str = "EXPENSE"
                sign_source = SignSource.COLUMN_DEBIT
            elif drcr_val in _CR_VALS:
                raw_amt = abs(raw_amt)
                op_type_str = "INCOME"
                sign_source = SignSource.COLUMN_CREDIT
            else:
                has_explicit_sign = (
                    raw_amt < 0
                    or raw_amt_str.startswith(("+", "-", "\u2212", "("))
                    or raw_amt_str.upper().endswith(("DR", "CR"))
                )
                if fee_abs is not None:
                    raw_amt = raw_amt - fee_abs
                op_type_str = "INCOME" if raw_amt > 0 else "EXPENSE"
                sign_source = SignSource.EXPLICIT_SIGN if has_explicit_sign else SignSource.DEFAULT
        else:
            deb = try_parse_amount((row.get(debit_col) or "").strip()) if debit_col else None
            cred = try_parse_amount((row.get(credit_col) or "").strip()) if credit_col else None
            if deb is not None and deb != 0:
                raw_amt = -(abs(deb) + (fee_abs or Decimal(0)))
                op_type_str = "EXPENSE"
                sign_source = SignSource.COLUMN_DEBIT
            elif cred is not None and cred != 0:
                raw_amt = abs(cred) - (fee_abs or Decimal(0))
                op_type_str = "INCOME"
                sign_source = SignSource.COLUMN_CREDIT
            else:
                continue

        cur = normalize_currency(row.get(currency_col) if currency_col else None, preamble_cur)
        currency_counts[cur] += 1
        bal = try_parse_amount((row.get(balance_col) or "").strip()) if balance_col else None

        merchant = (row.get(desc_col) or "").strip() or None if desc_col else None
        op_kind = (row.get(type_col) or "").strip() or None if type_col else None
        note = (row.get(note_col) or "").strip() or None if note_col else None
        mcc = (row.get(mcc_col) or "").strip() or None if mcc_col else None

        if fee_abs is not None:
            fee_txt = f"Комиссия: {fee_abs:.2f} {cur}"
            note = f"{note}; {fee_txt}" if note else fee_txt

        raw_cat = (row.get(cat_col) or "").strip() if cat_col else None
        cat_id = _match_category(raw_cat, OperationType(op_type_str), categories)

        raw_txns.append(
            RawTxn(
                date_time=raw_date,
                amount=raw_amt,
                currency=cur,
                running_balance=bal,
                raw_type=op_type_str,
                sign_source=sign_source,
                merchant=merchant or op_kind,
                operation_kind=op_kind,
                mcc=mcc,
                suggested_category_id=cat_id,
                note=note,
                is_pending=is_pending,
                is_rejected=is_rejected,
                confidence=0.98,
                source_ref=f"csv:r{row_idx}",
            )
        )

    reconcile_signs_via_running_balance(
        raw_txns,
        opening_balance=opening_bal,
        closing_balance=closing_bal,
    )

    majority_cur = currency_counts.most_common(1)[0][0] if currency_counts else preamble_cur
    bank_name = "Revolut Bank UAB" if is_revolut_csv else (preamble_bank or "CSV Export")

    return normalize_and_validate(
        raw_operations=raw_txns,
        categories=categories,
        fallback_currency=fallback_currency,
        bank_name=bank_name,
        header_currency=majority_cur,
        period_from=period_from,
        period_to=period_to,
        opening_balance=opening_bal,
        closing_balance=closing_bal,
        apply_transfer_heuristics=True,
        prefer_us_dates=prefer_us,
    )


def parse_tabular_csv(
    csv_text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "USD",
    account_name: str | None = None,
) -> tuple[StatementParseResponse, QualityReport, bool]:
    """
    Universal deterministic parser for Money Flow CSV and arbitrary bank CSV/XLSX exports.
    Returns (response, quality, recognized). When recognized=False, the caller can escalate to Tier 1 LLM.
    """
    preamble_text, body_csv, delimiter = _locate_csv_header(csv_text)
    if not body_csv.strip():
        notice = ParseNotice(
            code="UNRECOGNIZED_CSV_FORMAT",
            severity=NoticeSeverity.ATTENTION,
            message="Не удалось распознать колонки в табличном файле. Проверьте формат выписки.",
        )
        resp, qual = normalize_and_validate(
            raw_operations=[],
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=None,
            initial_notices=[notice],
            apply_transfer_heuristics=False,
        )
        return resp, qual, False

    reader = csv.DictReader(io.StringIO(body_csv), delimiter=delimiter)
    raw_fieldnames = list(reader.fieldnames or [])
    fieldnames = {name.strip() for name in raw_fieldnames if name}
    rows = list(reader)

    if "Дата" not in fieldnames or "Сумма" not in fieldnames:
        generic = _parse_generic_bank_csv(
            rows,
            raw_fieldnames,
            categories,
            fallback_currency,
            preamble_text=preamble_text,
        )
        if generic is not None:
            return generic[0], generic[1], True

        notice = ParseNotice(
            code="UNRECOGNIZED_CSV_FORMAT",
            severity=NoticeSeverity.ATTENTION,
            message="Не удалось распознать колонки в CSV-файле. Проверьте формат выписки.",
        )
        resp, qual = normalize_and_validate(
            raw_operations=[],
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=None,
            initial_notices=[notice],
            apply_transfer_heuristics=False,
        )
        return resp, qual, False

    raw_txns: list[RawTxn] = []
    currency_counts: Counter[str] = Counter()
    seen_accounts: list[str] = []
    seen_accounts_set: set[str] = set()
    target_account_low = account_name.strip().lower() if account_name else None
    notices: list[ParseNotice] = []

    for row_idx, row in enumerate(rows, start=2):
        raw_date = (row.get("Дата") or "").strip()
        raw_amount = (row.get("Сумма") or "").strip()
        if not raw_date or not raw_amount:
            continue

        src_acc = (row.get("Счёт") or "").strip()
        if src_acc and src_acc not in seen_accounts_set:
            seen_accounts_set.add(src_acc)
            seen_accounts.append(src_acc)

        if target_account_low and src_acc and src_acc.lower() != target_account_low:
            continue

        try:
            signed_amt = parse_amount(raw_amount)
        except ValueError:
            continue

        if signed_amt == Decimal(0):
            continue

        currency = normalize_currency(row.get("Валюта"), fallback_currency)
        currency_counts[currency] += 1

        transfer_acc = (row.get("Перевод: Счёт") or "").strip()
        transfer_amt_raw = (row.get("Перевод: Сумма") or "").strip()
        transfer_cur_raw = (row.get("Перевод: Валюта") or "").strip()
        raw_cat = (row.get("Категория") or "").strip()
        tag = (row.get("Метки") or "").strip()
        note = (row.get("Примечание") or "").strip()
        merchant = (row.get("Контрагент") or "").strip() or None
        city = (row.get("Место") or "").strip() or None

        orig_amt: Decimal | None = None
        orig_cur: str | None = None

        if transfer_acc:
            op_type = OperationType.TRANSFER
            merchant = transfer_acc
            if signed_amt > 0:
                transfer_dir: str | None = "INCOMING"
                note = note or f"Перевод: {transfer_acc} -> {src_acc}"
            else:
                transfer_dir = "OUTGOING"
                note = note or f"Перевод: {src_acc} -> {transfer_acc}"

            if transfer_amt_raw and transfer_cur_raw:
                parsed_t_amt = try_parse_amount(transfer_amt_raw)
                norm_t_cur = normalize_currency(transfer_cur_raw, currency)
                if parsed_t_amt is not None and parsed_t_amt != 0 and norm_t_cur != currency:
                    orig_amt = abs(parsed_t_amt)
                    orig_cur = norm_t_cur
        elif signed_amt > 0:
            op_type = OperationType.INCOME
            transfer_dir = None
        else:
            op_type = OperationType.EXPENSE
            transfer_dir = None

        if not note and tag:
            note = tag

        raw_txns.append(
            RawTxn(
                date_time=raw_date,
                amount=signed_amt,
                currency=currency,
                original_amount=orig_amt,
                original_currency=orig_cur,
                raw_type=op_type.value,
                sign_source=SignSource.EXPLICIT_SIGN,
                transfer_direction=transfer_dir,
                merchant=merchant,
                city=city,
                suggested_category_id=_match_category(raw_cat, op_type, categories),
                note=note or None,
                is_pending=False,
                confidence=1.0,
                source_ref=f"csv:r{row_idx}",
            )
        )

    if len(seen_accounts) > 1 and not target_account_low:
        notices.append(
            ParseNotice(
                code="MULTI_ACCOUNT_CSV",
                severity=NoticeSeverity.ATTENTION,
                message=(
                    f"Файл содержит операции по нескольким счетам ({', '.join(seen_accounts)}) — "
                    "проверьте список перед импортом в один счёт"
                ),
            )
        )

    majority_cur = currency_counts.most_common(1)[0][0] if currency_counts else fallback_currency
    resp, qual = normalize_and_validate(
        raw_operations=raw_txns,
        categories=categories,
        fallback_currency=fallback_currency,
        bank_name="Money Flow",
        header_currency=majority_cur,
        initial_notices=notices,
        apply_transfer_heuristics=False,
    )
    return resp, qual, True


def parse_money_flow_csv_with_quality(
    csv_text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "USD",
    account_name: str | None = None,
) -> tuple[StatementParseResponse, QualityReport]:
    resp, qual, _recognized = parse_tabular_csv(
        csv_text=csv_text,
        categories=categories,
        fallback_currency=fallback_currency,
        account_name=account_name,
    )
    return resp, qual

