import csv
import io
from datetime import datetime
from decimal import Decimal, InvalidOperation

from app.schemas import (
    CategoryInput,
    OperationType,
    ParsedOperation,
    StatementParseResponse,
    StatementSummary,
    TransferDirection,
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
    for cat in categories:
        if cat.name.strip().lower() == target:
            return cat.id
    return None


def parse_money_flow_csv(
    csv_text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "USD",
) -> StatementParseResponse:
    reader = csv.DictReader(io.StringIO(csv_text))
    operations: list[ParsedOperation] = []
    warnings: list[str] = []

    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")
    detected_currency: str | None = None

    for row_idx, row in enumerate(reader, start=2):
        raw_date = (row.get("Дата") or "").strip()
        raw_amount = (row.get("Сумма") or "").strip().replace(",", ".")
        if not raw_date or not raw_amount:
            continue

        try:
            dt = datetime.fromisoformat(raw_date)
            signed_amt = Decimal(raw_amount)
        except (ValueError, InvalidOperation) as exc:
            warnings.append(f"Строка {row_idx}: ошибка парсинга даты/суммы ({exc})")
            continue

        abs_amt = abs(signed_amt)
        if abs_amt == 0:
            warnings.append(f"Строка {row_idx}: нулевая сумма пропущена")
            continue

        currency = (row.get("Валюта") or fallback_currency).strip().upper()[:3]
        detected_currency = detected_currency or currency

        transfer_acc = (row.get("Перевод: Счёт") or "").strip()
        src_acc = (row.get("Счёт") or "").strip()
        raw_cat = (row.get("Категория") or "").strip()
        tag = (row.get("Метки") or "").strip()
        note = (row.get("Примечание") or "").strip()
        merchant = (row.get("Контрагент") or "").strip() or None

        if transfer_acc:
            op_type = OperationType.TRANSFER
            merchant = transfer_acc
            if signed_amt > 0:
                transfer_dir: TransferDirection | None = TransferDirection.INCOMING
                note = note or f"Перевод: {transfer_acc} -> {src_acc}"
                total_income += abs_amt
            else:
                transfer_dir = TransferDirection.OUTGOING
                note = note or f"Перевод: {src_acc} -> {transfer_acc}"
                total_expense += abs_amt
        elif signed_amt > 0:
            op_type = OperationType.INCOME
            transfer_dir = None
            total_income += abs_amt
        else:
            op_type = OperationType.EXPENSE
            transfer_dir = None
            total_expense += abs_amt

        if not note and tag:
            note = tag

        operations.append(
            ParsedOperation(
                date_time=dt,
                amount=float(abs_amt),
                currency=currency,
                type=op_type,
                transfer_direction=transfer_dir,
                merchant=merchant,
                suggested_category_id=_match_category(raw_cat, op_type, categories),
                note=note or None,
                is_pending=False,
                confidence=1.0,
            )
        )

    dates = [op.date_time.date() for op in operations]
    return StatementParseResponse(
        bank_name="Money Flow",
        currency=detected_currency or fallback_currency,
        period_from=min(dates) if dates else None,
        period_to=max(dates) if dates else None,
        summary=StatementSummary(
            total_income=float(total_income),
            total_expense=float(total_expense),
            is_balance_verified=True,
            discrepancy=0.0,
        ),
        warnings=warnings,
        operations=operations,
    )
