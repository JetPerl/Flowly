import re
from datetime import date, datetime
from decimal import Decimal

from app.schemas import (
    CategoryInput,
    OperationType,
    ParsedOperation,
    StatementParseResponse,
    StatementSummary,
    TransferDirection,
)

DATE_FORMATS = (
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M",
    "%Y-%m-%d %H:%M",
    "%Y-%m-%d",
    "%d.%m.%Y %H:%M:%S",
    "%d.%m.%Y %H:%M",
    "%d.%m.%Y",
)

CURRENCY_RE = re.compile(r"^[A-Z]{3}$")


def parse_flexible_datetime(raw: str | None) -> datetime | None:
    if not raw:
        return None
    cleaned = raw.strip().replace("/", "-")
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(cleaned)
    except ValueError:
        return None


def parse_flexible_date(raw: str | None) -> date | None:
    dt = parse_flexible_datetime(raw)
    return dt.date() if dt else None


def normalize_currency(raw: str | None, fallback: str) -> str:
    if raw:
        code = raw.strip().upper()
        if code in {"РУБ", "Р.", "₽", "RUR"}:
            return "RUB"
        if CURRENCY_RE.match(code):
            return code
    return fallback.strip().upper()[:3]


def _resolve_transfer_direction(raw_dir: str, raw_amount: object, merchant: str | None) -> TransferDirection:
    if raw_dir in {"OUTGOING", "INCOMING"}:
        return TransferDirection(raw_dir)
    amt_str = str(raw_amount).strip()
    m_low = (merchant or "").lower()
    if amt_str.startswith("-"):
        return TransferDirection.OUTGOING
    if amt_str.startswith("+") or any(kw in m_low for kw in ("vklad-karta", "перевод от")):
        return TransferDirection.INCOMING
    return TransferDirection.OUTGOING


def validate_and_build_response(
    raw_operations: list[dict],
    categories: list[CategoryInput],
    fallback_currency: str,
    bank_name: str | None = None,
    header_currency: str | None = None,
    period_from: str | None = None,
    period_to: str | None = None,
    opening_balance: float | None = None,
    closing_balance: float | None = None,
    initial_warnings: list[str] | None = None,
) -> StatementParseResponse:
    warnings = list(initial_warnings or [])
    doc_currency = normalize_currency(header_currency, fallback_currency)
    category_map = {c.id: c for c in categories}

    operations: list[ParsedOperation] = []
    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")
    zero_skipped = 0
    invalid_date_skipped = 0

    for idx, item in enumerate(raw_operations, start=1):
        dt = parse_flexible_datetime(str(item.get("date_time") or item.get("date") or ""))
        if dt is None:
            invalid_date_skipped += 1
            warnings.append(f"Операция #{idx}: нераспознанная дата ({item.get('date_time') or item.get('date')})")
            continue

        raw_amount = item.get("amount")
        if raw_amount is None:
            continue
        try:
            dec_amount = abs(Decimal(str(raw_amount).replace(",", ".").replace(" ", "")))
        except (ValueError, ArithmeticError):
            warnings.append(f"Операция #{idx}: некорректная сумма ({raw_amount})")
            continue

        if dec_amount == Decimal(0):
            zero_skipped += 1
            continue

        raw_type = str(item.get("type") or "EXPENSE").strip().upper()
        if raw_type not in {"EXPENSE", "INCOME", "TRANSFER"}:
            raw_type = "EXPENSE"
        op_type = OperationType(raw_type)

        merchant = (item.get("merchant") or "").strip() or None
        raw_dir = str(item.get("transfer_direction") or "").strip().upper()
        transfer_dir = (
            _resolve_transfer_direction(raw_dir, raw_amount, merchant)
            if op_type == OperationType.TRANSFER
            else None
        )

        if op_type == OperationType.INCOME or (
            op_type == OperationType.TRANSFER and transfer_dir == TransferDirection.INCOMING
        ):
            total_income += dec_amount
        else:
            total_expense += dec_amount

        cat_id = item.get("suggested_category_id")
        if cat_id is None:
            cat_id = item.get("category_id")
        if op_type == OperationType.TRANSFER:
            cat_id = None
        elif isinstance(cat_id, int):
            matched = category_map.get(cat_id)
            if matched is None or matched.type != op_type:
                cat_id = None
        else:
            cat_id = None

        mcc_raw = item.get("mcc")
        mcc = str(mcc_raw).strip() if mcc_raw else None
        if mcc and (not mcc.isdigit() or len(mcc) != 4):
            mcc = None

        op_currency = normalize_currency(item.get("currency"), doc_currency)
        city = (item.get("city") or "").strip() or None
        note = (item.get("note") or "").strip() or None
        is_pending = bool(item.get("is_pending", False))

        operations.append(
            ParsedOperation(
                date_time=dt,
                amount=float(round(dec_amount, 2)),
                currency=op_currency,
                type=op_type,
                transfer_direction=transfer_dir,
                merchant=merchant,
                city=city,
                mcc=mcc,
                suggested_category_id=cat_id,
                note=note,
                is_pending=is_pending,
                confidence=0.9,
            )
        )

    if zero_skipped > 0:
        warnings.append(f"Отфильтровано нулевых операций (amount == 0): {zero_skipped}")
    if invalid_date_skipped > 0:
        warnings.append(f"Пропущено строк с некорректной датой: {invalid_date_skipped}")

    is_verified = False
    discrepancy: float | None = None
    if opening_balance is not None and closing_balance is not None:
        opening_dec = Decimal(str(opening_balance))
        closing_dec = Decimal(str(closing_balance))
        expected = opening_dec + total_income - total_expense
        diff = abs(expected - closing_dec)
        discrepancy = float(round(diff, 2))
        is_verified = diff <= Decimal("0.05")
        if not is_verified:
            warnings.append(
                f"Расхождение итогового баланса: ожидалось {closing_dec:.2f}, "
                f"получено {expected:.2f} (разница {diff:.2f} {doc_currency})"
            )

    dates = [op.date_time.date() for op in operations]
    p_from = parse_flexible_date(period_from) or (min(dates) if dates else None)
    p_to = parse_flexible_date(period_to) or (max(dates) if dates else None)

    return StatementParseResponse(
        bank_name=bank_name,
        currency=doc_currency,
        period_from=p_from,
        period_to=p_to,
        summary=StatementSummary(
            opening_balance=opening_balance,
            closing_balance=closing_balance,
            total_income=float(round(total_income, 2)),
            total_expense=float(round(total_expense, 2)),
            is_balance_verified=is_verified,
            discrepancy=discrepancy,
        ),
        warnings=warnings,
        operations=operations,
    )
