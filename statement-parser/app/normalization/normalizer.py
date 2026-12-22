import logging
import re
from collections.abc import Sequence
from decimal import Decimal

from app.core.currency import normalize_currency
from app.core.dates import (
    parse_flexible_date,
    parse_flexible_datetime_with_precision,
    repair_date_year_if_needed,
)
from app.core.money import parse_amount, quantize_money, try_parse_amount
from app.domain.models import QualityReport, RawTxn, SignSource
from app.normalization.transfer_classifier import classify_transfer
from app.schemas import (
    CategoryInput,
    NoticeSeverity,
    OperationType,
    ParsedOperation,
    ParseNotice,
    StatementParseResponse,
    StatementSummary,
    TransferDirection,
)
from app.validation.quality import (
    evaluate_parse_quality,
    reconcile_balance,
    verify_running_balance_chain,
)

logger = logging.getLogger("statement-parser.normalizer")

PII_TOKEN_RE = re.compile(
    r"\s*\[(?:IBAN|CARD|ACCOUNT|PHONE|EMAIL|PASSPORT|CARD_MASKED|ACCOUNT_NUM|CLIENT_NAME|ADDRESS|PERSONAL_ID)\]\s*",
    re.IGNORECASE,
)


def clean_merchant(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = PII_TOKEN_RE.sub(" ", raw)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" ,;|-")
    return cleaned or None


def normalize_and_validate(
    raw_operations: Sequence[RawTxn | dict],
    categories: list[CategoryInput],
    fallback_currency: str,
    bank_name: str | None = None,
    header_currency: str | None = None,
    statement_timezone: str | None = None,
    period_from: str | None = None,
    period_to: str | None = None,
    opening_balance: Decimal | float | None = None,
    closing_balance: Decimal | float | None = None,
    expected_income: Decimal | None = None,
    expected_expense: Decimal | None = None,
    initial_warnings: list[str] | None = None,
    initial_notices: list[ParseNotice] | None = None,
    apply_transfer_heuristics: bool = True,
    prefer_us_dates: bool = False,
) -> tuple[StatementParseResponse, QualityReport]:
    notices: list[ParseNotice] = list(initial_notices or [])
    doc_currency = normalize_currency(header_currency, fallback_currency)
    category_map = {c.id: c for c in categories}

    explicit_p_from = parse_flexible_date(period_from, prefer_us_dates=prefer_us_dates)
    explicit_p_to = parse_flexible_date(period_to, prefer_us_dates=prefer_us_dates)

    operations: list[ParsedOperation] = []
    running_balance_rows: list[tuple[Decimal, Decimal, bool]] = []
    inferred_tz_names: set[str] = set()
    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")
    settled_income = Decimal("0.00")
    settled_expense = Decimal("0.00")
    foreign_currencies: set[str] = set()
    zero_skipped = 0
    invalid_date_skipped = 0
    invalid_amount_skipped = 0
    repaired_years = 0
    rejected_filtered = 0
    default_sign_count = 0

    for idx, raw_item in enumerate(raw_operations, start=1):
        txn = raw_item if isinstance(raw_item, RawTxn) else RawTxn.from_dict(raw_item)

        if txn.is_rejected:
            rejected_filtered += 1
            continue

        parsed_dt = parse_flexible_datetime_with_precision(txn.date_time, prefer_us_dates=prefer_us_dates)
        if parsed_dt is None:
            invalid_date_skipped += 1
            logger.debug("Skipped row #%d due to unparseable date: %r", idx, txn.date_time)
            continue

        if parsed_dt.tz_name:
            inferred_tz_names.add(parsed_dt.tz_name)

        dt, was_repaired = repair_date_year_if_needed(parsed_dt.value, explicit_p_from, explicit_p_to)
        if was_repaired:
            repaired_years += 1

        if txn.amount is None:
            invalid_amount_skipped += 1
            continue
        try:
            dec_amount = abs(parse_amount(txn.amount))
        except (ValueError, ArithmeticError):
            invalid_amount_skipped += 1
            logger.debug("Skipped row #%d due to invalid amount: %r", idx, txn.amount)
            continue

        if dec_amount == Decimal(0):
            zero_skipped += 1
            continue

        if txn.sign_source == SignSource.DEFAULT:
            default_sign_count += 1

        raw_type = str(txn.raw_type or "EXPENSE").strip().upper()
        if raw_type not in {"EXPENSE", "INCOME", "TRANSFER"}:
            raw_type = "EXPENSE"
        base_type = OperationType(raw_type)

        merchant = clean_merchant(txn.merchant)
        note = (txn.note or "").strip() or None
        operation_kind = (txn.operation_kind or "").strip() or None

        mcc_raw = txn.mcc
        mcc = str(mcc_raw).strip() if mcc_raw else None
        if mcc and (not mcc.isdigit() or len(mcc) != 4):
            mcc = None

        raw_dir = str(txn.transfer_direction or "").strip().upper()
        if apply_transfer_heuristics:
            op_type, transfer_dir = classify_transfer(
                op_type=base_type,
                raw_direction=raw_dir,
                raw_amount=txn.amount,
                merchant=merchant,
                note=note,
                mcc=mcc,
                operation_kind=operation_kind,
                sign_source=txn.sign_source,
            )
        else:
            op_type = base_type
            transfer_dir = (
                TransferDirection(raw_dir)
                if op_type == OperationType.TRANSFER and raw_dir in {"OUTGOING", "INCOMING"}
                else None
            )

        op_currency = normalize_currency(txn.currency, doc_currency)
        orig_amt_val: float | None = None
        orig_cur_val: str | None = None
        if txn.original_amount is not None and txn.original_currency:
            try:
                dec_orig = abs(parse_amount(txn.original_amount))
                cand_orig_cur = normalize_currency(txn.original_currency, op_currency)
                # Strict contract: populate originalAmount/originalCurrency ONLY when currency differs!
                if dec_orig > 0 and cand_orig_cur != op_currency:
                    orig_amt_val = float(quantize_money(dec_orig))
                    orig_cur_val = cand_orig_cur
            except (ValueError, ArithmeticError):
                orig_amt_val = None
                orig_cur_val = None

        is_pending = bool(txn.is_pending)
        is_incoming = op_type == OperationType.INCOME or (
            op_type == OperationType.TRANSFER and transfer_dir is not None and transfer_dir.value == "INCOMING"
        )

        if op_currency == doc_currency:
            signed_delta = dec_amount if is_incoming else -dec_amount
            if txn.running_balance is not None:
                rb = try_parse_amount(txn.running_balance)
                if rb is not None:
                    running_balance_rows.append((rb, signed_delta, is_pending))

            if is_incoming:
                total_income += dec_amount
                if not is_pending:
                    settled_income += dec_amount
            else:
                total_expense += dec_amount
                if not is_pending:
                    settled_expense += dec_amount
        else:
            foreign_currencies.add(op_currency)

        cat_id = txn.suggested_category_id
        if op_type == OperationType.TRANSFER:
            cat_id = None
        elif isinstance(cat_id, int) and not isinstance(cat_id, bool):
            matched = category_map.get(cat_id)
            if matched is None or matched.type != op_type:
                cat_id = None
        else:
            cat_id = None

        city = (txn.city or "").strip() or None
        confidence = float(txn.confidence)
        has_time = txn.has_time if txn.has_time is not None else parsed_dt.has_time

        operations.append(
            ParsedOperation(
                date_time=dt,
                has_time=has_time,
                amount=float(quantize_money(dec_amount)),
                currency=op_currency,
                original_amount=orig_amt_val,
                original_currency=orig_cur_val,
                type=op_type,
                transfer_direction=transfer_dir,
                merchant=merchant,
                operation_kind=operation_kind,
                city=city,
                mcc=mcc,
                suggested_category_id=cat_id,
                note=note,
                is_pending=is_pending,
                confidence=confidence,
            )
        )

    if zero_skipped or invalid_date_skipped or invalid_amount_skipped or repaired_years or rejected_filtered:
        logger.debug(
            "Normalization stats: zero=%d invalid_date=%d invalid_amt=%d repaired_years=%d rejected=%d",
            zero_skipped,
            invalid_date_skipped,
            invalid_amount_skipped,
            repaired_years,
            rejected_filtered,
        )

    if foreign_currencies:
        notices.append(
            ParseNotice(
                code="MULTI_CURRENCY_OPERATIONS",
                severity=NoticeSeverity.INFO,
                message=(
                    f"В выписке есть операции в других валютах "
                    f"({', '.join(sorted(foreign_currencies))}) помимо {doc_currency}"
                ),
            )
        )

    reconciliation = reconcile_balance(
        opening_balance=opening_balance,
        closing_balance=closing_balance,
        total_income=total_income,
        total_expense=total_expense,
        settled_income=settled_income,
        settled_expense=settled_expense,
        doc_currency=doc_currency,
        expected_income=expected_income,
        expected_expense=expected_expense,
    )
    notices.extend(reconciliation.notices)

    running_bal_verified = verify_running_balance_chain(
        running_balance_rows,
        opening_balance=opening_balance,
        closing_balance=closing_balance,
    )

    dates = [op.date_time.date() for op in operations]
    p_from = explicit_p_from or (min(dates) if dates else None)
    p_to = explicit_p_to or (max(dates) if dates else None)

    opening_float = float(opening_balance) if opening_balance is not None else None
    closing_float = float(closing_balance) if closing_balance is not None else None

    effective_tz = statement_timezone
    if effective_tz is None and len(inferred_tz_names) == 1:
        only_tz = next(iter(inferred_tz_names))
        if only_tz == "UTC":
            effective_tz = "UTC"

    clean_warnings: list[str] = []
    seen_msgs: set[str] = set()
    for n in notices:
        if n.message not in seen_msgs:
            seen_msgs.add(n.message)
            clean_warnings.append(n.message)
    for w in initial_warnings or []:
        if w and w not in seen_msgs:
            seen_msgs.add(w)
            clean_warnings.append(w)

    response = StatementParseResponse(
        bank_name=bank_name,
        currency=doc_currency,
        statement_timezone=effective_tz,
        period_from=p_from,
        period_to=p_to,
        summary=StatementSummary(
            opening_balance=opening_float,
            closing_balance=closing_float,
            total_income=float(quantize_money(reconciliation.effective_income)),
            total_expense=float(quantize_money(reconciliation.effective_expense)),
            is_balance_verified=reconciliation.is_verified,
            discrepancy=reconciliation.discrepancy,
        ),
        warnings=clean_warnings,
        notices=notices,
        operations=operations,
    )

    quality = evaluate_parse_quality(
        operations=operations,
        bank_name=bank_name,
        opening_balance=opening_balance,
        closing_balance=closing_balance,
        balance_verified=reconciliation.is_verified,
        default_sign_count=default_sign_count,
        invalid_rows_count=invalid_date_skipped + invalid_amount_skipped,
        rejected_filtered=rejected_filtered,
        running_balance_verified=running_bal_verified,
    )

    return response, quality
