import csv
import io
from decimal import Decimal

from app.banks.common import is_rejected_status
from app.core.currency import normalize_currency
from app.core.money import parse_amount, try_parse_amount
from app.domain.models import QualityReport, RawTxn, SignSource
from app.normalization.normalizer import normalize_and_validate
from app.schemas import (
    CategoryInput,
    NoticeSeverity,
    OperationType,
    ParseNotice,
    StatementParseResponse,
)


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


def _detect_csv_delimiter(csv_text: str) -> str:
    first_line = next((ln for ln in csv_text.splitlines() if ln.strip()), "")
    if first_line.count(";") > first_line.count(","):
        return ";"
    if first_line.count("\t") > max(first_line.count(","), first_line.count(";")):
        return "\t"
    return ","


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


def _parse_generic_bank_csv(
    rows: list[dict[str, str]],
    fieldnames: list[str],
    categories: list[CategoryInput],
    fallback_currency: str,
) -> tuple[StatementParseResponse, QualityReport] | None:
    """
    Universal bank CSV parser supporting Revolut CSV, Wise, N26, Monzo, Tinkoff,
    and generic Date + Amount (or Debit/Credit) exports.
    """
    date_col = _find_col(
        fieldnames,
        ("completed date", "started date", "transaction date", "date", "дата операции", "дата", "data", "datum"),
    )
    amount_col = _find_col(fieldnames, ("amount", "сумма", "kwota", "betrag"))
    debit_col = _find_col(fieldnames, ("paid out", "money out", "debit", "расход", "списание", "wypływy"))
    credit_col = _find_col(fieldnames, ("paid in", "money in", "credit", "приход", "пополнение", "wpływy"))

    if not date_col or (not amount_col and not (debit_col or credit_col)):
        return None

    desc_col = _find_col(fieldnames, ("description", "merchant", "payee", "counterparty", "описание", "контрагент", "opis"))
    type_col = _find_col(fieldnames, ("type", "operation type", "тип операции", "тип"))
    currency_col = _find_col(fieldnames, ("currency", "валюта", "waluta"))
    balance_col = _find_col(fieldnames, ("balance", "остаток", "saldo"))
    fee_col = _find_col(fieldnames, ("fee", "комиссия", "opłata"))
    state_col = _find_col(fieldnames, ("state", "status", "статус"))
    cat_col = _find_col(fieldnames, ("category", "категория", "kategoria"))
    note_col = _find_col(fieldnames, ("note", "reference", "примечание", "комментарий"))

    is_revolut_csv = any(
        (name or "").strip().lower() in {"started date", "completed date", "product"} for name in fieldnames
    ) and bool(state_col)

    raw_txns: list[RawTxn] = []
    detected_currency: str | None = None
    running_balances: list[Decimal] = []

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

        raw_amt: Decimal | None = None
        sign_source = SignSource.EXPLICIT_SIGN
        op_type_str = "EXPENSE"

        if amount_col and (row.get(amount_col) or "").strip():
            raw_amt = try_parse_amount((row.get(amount_col) or "").strip())
            if raw_amt is None or raw_amt == 0:
                continue
            # Include fee in net debit for Revolut CSV when fee is separate positive column
            fee_val = try_parse_amount((row.get(fee_col) or "").strip()) if fee_col else None
            if fee_val and fee_val > 0 and raw_amt < 0:
                raw_amt = raw_amt - fee_val
            op_type_str = "INCOME" if raw_amt > 0 else "EXPENSE"
        else:
            deb = try_parse_amount((row.get(debit_col) or "").strip()) if debit_col else None
            cred = try_parse_amount((row.get(credit_col) or "").strip()) if credit_col else None
            if deb is not None and deb != 0:
                raw_amt = -abs(deb)
                op_type_str = "EXPENSE"
                sign_source = SignSource.COLUMN_DEBIT
            elif cred is not None and cred != 0:
                raw_amt = abs(cred)
                op_type_str = "INCOME"
                sign_source = SignSource.COLUMN_CREDIT
            else:
                continue

        cur = normalize_currency(row.get(currency_col) if currency_col else None, fallback_currency)
        detected_currency = detected_currency or cur
        bal = try_parse_amount((row.get(balance_col) or "").strip()) if balance_col else None
        if bal is not None and not is_rejected and not is_pending:
            running_balances.append(bal)

        merchant = (row.get(desc_col) or "").strip() or None if desc_col else None
        op_kind = (row.get(type_col) or "").strip() or None if type_col else None
        note = (row.get(note_col) or "").strip() or None if note_col else None
        if fee_col:
            f_val = try_parse_amount((row.get(fee_col) or "").strip())
            if f_val and f_val > 0:
                fee_txt = f"Комиссия: {f_val:.2f} {cur}"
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
                suggested_category_id=cat_id,
                note=note,
                is_pending=is_pending,
                is_rejected=is_rejected,
                confidence=0.98,
                source_ref=f"csv:r{row_idx}",
            )
        )

    bank_name = "Revolut Bank UAB" if is_revolut_csv else "CSV Export"
    return normalize_and_validate(
        raw_operations=raw_txns,
        categories=categories,
        fallback_currency=fallback_currency,
        bank_name=bank_name,
        header_currency=detected_currency or fallback_currency,
        apply_transfer_heuristics=True,
    )


def parse_money_flow_csv_with_quality(
    csv_text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "USD",
    account_name: str | None = None,
) -> tuple[StatementParseResponse, QualityReport]:
    delimiter = _detect_csv_delimiter(csv_text)
    reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
    raw_fieldnames = list(reader.fieldnames or [])
    fieldnames = {name.strip() for name in raw_fieldnames if name}
    rows = list(reader)

    if "Дата" not in fieldnames or "Сумма" not in fieldnames:
        generic = _parse_generic_bank_csv(rows, raw_fieldnames, categories, fallback_currency)
        if generic is not None:
            return generic

        notice = ParseNotice(
            code="UNRECOGNIZED_CSV_FORMAT",
            severity=NoticeSeverity.ATTENTION,
            message="Не удалось распознать колонки в CSV-файле. Проверьте формат выписки.",
        )
        return normalize_and_validate(
            raw_operations=[],
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=None,
            initial_notices=[notice],
            apply_transfer_heuristics=False,
        )

    raw_txns: list[RawTxn] = []
    detected_currency: str | None = None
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
        detected_currency = detected_currency or currency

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
                account_label=src_acc or None,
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

    return normalize_and_validate(
        raw_operations=raw_txns,
        categories=categories,
        fallback_currency=fallback_currency,
        bank_name="Money Flow",
        header_currency=detected_currency or fallback_currency,
        initial_notices=notices,
        apply_transfer_heuristics=False,
    )


def parse_money_flow_csv(
    csv_text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "USD",
    account_name: str | None = None,
) -> StatementParseResponse:
    response, _quality = parse_money_flow_csv_with_quality(
        csv_text=csv_text,
        categories=categories,
        fallback_currency=fallback_currency,
        account_name=account_name,
    )
    return response
