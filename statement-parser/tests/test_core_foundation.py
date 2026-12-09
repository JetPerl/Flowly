from datetime import date, datetime
from decimal import Decimal

import pytest

from app.core.currency import normalize_currency, normalize_currency_homoglyphs
from app.core.dates import (
    parse_flexible_date,
    parse_flexible_datetime,
    parse_flexible_datetime_with_precision,
    repair_date_year_if_needed,
)
from app.core.money import (
    STRICT_CELL_AMOUNT_RE,
    STRICT_CURRENCY_AMOUNT_RE,
    STRICT_DECIMAL_AMOUNT_RE,
    STRICT_SYMBOL_AMOUNT_RE,
    parse_amount,
    try_parse_amount,
)
from app.domain.models import RawTxn, SignSource
from app.normalization.normalizer import validate_and_build_response


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1,234.56", Decimal("1234.56")),
        ("1.234,56", Decimal("1234.56")),
        ("1 234,56", Decimal("1234.56")),
        ("1\xa0234.56", Decimal("1234.56")),
        ("1,234,567.89", Decimal("1234567.89")),
        ("1.234.567,89", Decimal("1234567.89")),
        ("1,234,567", Decimal(1234567)),
        ("1,234", Decimal(1234)),
        ("0,125", Decimal("0.125")),
        ("- 7.35", Decimal("-7.35")),
        ("\u221212,50", Decimal("-12.50")),
        ("+5 019,00", Decimal("5019.00")),
        (100, Decimal(100)),
        (-42.5, Decimal("-42.5")),
        (Decimal("19.99"), Decimal("19.99")),
    ],
)
def test_parse_amount_handles_locales_and_signs(raw: object, expected: Decimal) -> None:
    assert parse_amount(raw) == expected


@pytest.mark.parametrize(
    "invalid",
    [
        "7 15,00",
        "5411 12,50",
        "12,34.56.78",
        "1,23.45",
        "",
        "   ",
        None,
        True,
        float("nan"),
        float("inf"),
        "abc",
    ],
)
def test_parse_amount_rejects_glued_and_invalid_values(invalid: object) -> None:
    assert try_parse_amount(invalid) is None
    with pytest.raises(ValueError):
        parse_amount(invalid)


def test_strict_amount_regexes_prevent_gluing_and_date_capture() -> None:
    # P0-3: не склеивает соседние числа
    assert [m.group(1) for m in STRICT_DECIMAL_AMOUNT_RE.finditer("Кафе 7 15,00")] == ["15,00"]
    assert [m.group(1) for m in STRICT_CURRENCY_AMOUNT_RE.finditer("MCC 5411 12,50 BYN")] == ["12,50"]
    assert [m.group(1) for m in STRICT_DECIMAL_AMOUNT_RE.finditer("Сумма 5 019,00 RUB")] == ["5 019,00"]
    assert [m.group(1) for m in STRICT_CURRENCY_AMOUNT_RE.finditer("1,234.56 EUR")] == ["1,234.56"]
    assert [m.group(1) for m in STRICT_CURRENCY_AMOUNT_RE.finditer("1.234,56 EUR")] == ["1.234,56"]

    # P0-4: не захватывает фрагменты дат вида 01.11.2026
    balance_line = "Остаток на начало 01.11.2026 | 150,00 BYN"
    assert [m.group(1) for m in STRICT_CELL_AMOUNT_RE.finditer(balance_line)] == ["150,00"]
    assert [m.group(1) for m in STRICT_SYMBOL_AMOUNT_RE.finditer("01.11.2026 15,00€")] == ["15,00"]


def test_currency_normalization_and_homoglyphs() -> None:
    assert normalize_currency("ΒΥΝ", "USD") == "BYN"
    assert normalize_currency("ВУН", "USD") == "BYN"
    assert normalize_currency("₽", "BYN") == "RUB"
    assert normalize_currency("€", "BYN") == "EUR"
    assert normalize_currency("$", "BYN") == "USD"
    assert normalize_currency("£", "BYN") == "GBP"
    assert normalize_currency("zł", "BYN") == "PLN"
    assert normalize_currency(None, "usd") == "USD"
    assert normalize_currency_homoglyphs("100.00 ΒΥΝ и 50,00 RUВ и 10 ВУМ") == "100.00 BYN и 50,00 RUB и 10 BYN"


def test_dates_precision_and_year_repair() -> None:
    with_time = parse_flexible_datetime_with_precision("01.10.2026 18: 49:02")
    assert with_time is not None
    assert with_time.value == datetime(2026, 10, 1, 18, 49, 2)
    assert with_time.has_time is True

    date_only = parse_flexible_datetime_with_precision("2026-10-01")
    assert date_only is not None
    assert date_only.value == datetime(2026, 10, 1, 0, 0)
    assert date_only.has_time is False
    assert parse_flexible_date("2026-10-01") == date(2026, 10, 1)
    assert parse_flexible_datetime("") is None

    repaired, was_repaired = repair_date_year_if_needed(
        datetime(2025, 9, 25, 11, 21, 5),
        explicit_from=date(2025, 11, 28),
        explicit_to=date(2026, 11, 28),
    )
    assert was_repaired is True
    assert repaired.year == 2026


def test_validator_accepts_thousand_grouped_amounts_p0_7() -> None:
    res = validate_and_build_response(
        raw_operations=[
            {"date_time": "2026-01-10", "amount": "1,234.56", "currency": "EUR", "type": "EXPENSE"},
            {"date_time": "2026-01-11", "amount": "1.234,56", "currency": "EUR", "type": "INCOME"},
        ],
        categories=[],
        fallback_currency="EUR",
    )
    assert len(res.operations) == 2
    assert res.operations[0].amount == 1234.56
    assert res.operations[1].amount == 1234.56
    assert not res.warnings


def test_raw_txn_from_dict_preserves_sign_source_and_flags() -> None:
    txn = RawTxn.from_dict(
        {
            "date_time": "2026-11-10",
            "amount": "15.00",
            "type": "EXPENSE",
            "sign_source": "COLUMN_DEBIT",
            "category_id": 7,
            "is_rejected": True,
            "source_ref": "p1:l4",
        }
    )
    assert txn.sign_source == SignSource.COLUMN_DEBIT
    assert txn.suggested_category_id == 7
    assert txn.is_rejected is True
    assert txn.source_ref == "p1:l4"
