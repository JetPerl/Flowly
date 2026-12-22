from decimal import Decimal

from app.domain.models import RawTxn, SignSource
from app.normalization.normalizer import normalize_and_validate
from app.normalization.transfer_classifier import _normalize_text, classify_transfer
from app.schemas import OperationType, TransferDirection
from app.validation.quality import reconcile_balance


def test_word_break_fixes_do_not_corrupt_na_kartu_p0_1() -> None:
    # P0-1: "а к" больше не ломает "на карту", но чинит отдельное "А К"
    assert _normalize_text("Перевод на карту другого банка") == "перевод на карту другого банка"
    assert _normalize_text("Перевод с карты на карту") == "перевод с карты на карту"
    assert _normalize_text("Перевод через А К в рамках одного ФЛ") == "перевод через ак в рамках одного фл"

    op_type, direction = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="15.00",
        merchant="Перевод на карту",
        note=None,
        mcc=None,
    )
    assert op_type == OperationType.TRANSFER
    assert direction == TransferDirection.OUTGOING

    op_type_6012, direction_6012 = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="25.00",
        merchant="Зачисление на карту",
        note=None,
        mcc="6012",
        sign_source=SignSource.COLUMN_CREDIT,
    )
    assert op_type_6012 == OperationType.TRANSFER
    assert direction_6012 == TransferDirection.INCOMING


def test_transfer_direction_respects_column_and_expense_symmetrically_p0_2() -> None:
    # P0-2: колонка Списания (COLUMN_DEBIT) главнее текстового хинта "Пополнение картсчетов"
    op_type, direction = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="15.00",
        merchant="Пополнение картсчетов",
        note=None,
        mcc=None,
        sign_source=SignSource.COLUMN_DEBIT,
    )
    assert op_type == OperationType.TRANSFER
    assert direction == TransferDirection.OUTGOING

    # Аналогично без явного sign_source: EXPENSE не должен молча переворачиваться в INCOMING
    op_type_legacy, direction_legacy = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="15.00",
        merchant="Пополнение картсчетов",
        note=None,
        mcc=None,
    )
    assert op_type_legacy == OperationType.TRANSFER
    assert direction_legacy == TransferDirection.OUTGOING

    # Колонка Пополнения (COLUMN_CREDIT) главнее "Выдача наличных"
    op_type_cred, direction_cred = classify_transfer(
        op_type=OperationType.INCOME,
        raw_direction=None,
        raw_amount="50.00",
        merchant="Выдача наличных",
        note=None,
        mcc="6011",
        sign_source=SignSource.COLUMN_CREDIT,
    )
    assert op_type_cred == OperationType.TRANSFER
    assert direction_cred == TransferDirection.INCOMING

    # Если тип был слепым дефолтом (SignSource.DEFAULT), текстовые хинты могут определить направление
    op_type_def, direction_def = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="15.00",
        merchant="Пополнение картсчетов",
        note=None,
        mcc=None,
        sign_source=SignSource.DEFAULT,
    )
    assert op_type_def == OperationType.TRANSFER
    assert direction_def == TransferDirection.INCOMING


def test_quality_policy_rejects_unverified_default_signs_for_fast_path_p0_5() -> None:
    txns = [
        RawTxn(
            date_time="2026-11-10 10:00:00",
            amount="15.00",
            currency="BYN",
            raw_type="EXPENSE",
            sign_source=SignSource.DEFAULT,
            merchant="Unknown Shop",
            confidence=0.95,
        )
    ]
    _resp, quality = normalize_and_validate(
        raw_operations=txns,
        categories=[],
        fallback_currency="BYN",
        bank_name="ЗАО «Альфа-Банк»",
    )
    assert quality.has_balances is False
    assert quality.default_sign_count == 1
    assert quality.accepted_for_fast_path is False
    assert "default_sign_fallback" in quality.reasons


def test_quality_policy_accepts_no_balance_only_when_structurally_clean() -> None:
    txns = [
        RawTxn(
            date_time="2026-11-10 10:00:00",
            amount="-15.00",
            currency="BYN",
            raw_type="EXPENSE",
            sign_source=SignSource.EXPLICIT_SIGN,
            merchant="Green",
            confidence=0.95,
        ),
        RawTxn(
            date_time="2026-11-11 11:00:00",
            amount="30.00",
            currency="BYN",
            raw_type="INCOME",
            sign_source=SignSource.KEYWORD,
            merchant="WILDBERRIES",
            operation_kind="Поступление (Credit)",
            confidence=0.95,
        ),
    ]
    _resp, quality = normalize_and_validate(
        raw_operations=txns,
        categories=[],
        fallback_currency="BYN",
        bank_name="ЗАО «Альфа-Банк»",
    )
    assert quality.accepted_for_fast_path is True
    assert quality.default_sign_count == 0
    assert quality.invalid_rows_count == 0
    assert quality.score >= 0.80


def test_rejected_operations_filtered_and_excluded_from_balance() -> None:
    txns = [
        RawTxn(
            date_time="2026-11-10",
            amount="-20.00",
            currency="BYN",
            raw_type="EXPENSE",
            sign_source=SignSource.EXPLICIT_SIGN,
            merchant="Green",
        ),
        RawTxn(
            date_time="2026-11-11",
            amount="-50.00",
            currency="BYN",
            raw_type="EXPENSE",
            sign_source=SignSource.EXPLICIT_SIGN,
            merchant="Failed Op",
            is_rejected=True,
        ),
    ]
    resp, quality = normalize_and_validate(
        raw_operations=txns,
        categories=[],
        fallback_currency="BYN",
        bank_name="ОАО «БНБ-Банк»",
        opening_balance=100.0,
        closing_balance=80.0,
    )
    assert len(resp.operations) == 1
    assert quality.rejected_filtered == 1
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True


def test_reconcile_balance_handles_pending_and_discrepancy() -> None:
    res_settled = reconcile_balance(
        opening_balance=Decimal("100.00"),
        closing_balance=Decimal("80.00"),
        total_income=Decimal("0.00"),
        total_expense=Decimal("25.00"),
        settled_income=Decimal("0.00"),
        settled_expense=Decimal("20.00"),
        doc_currency="BYN",
    )
    assert res_settled.is_verified is True
    assert res_settled.used_settled_only is True
    assert res_settled.effective_expense == Decimal("20.00")

    res_bad = reconcile_balance(
        opening_balance=Decimal("100.00"),
        closing_balance=Decimal("50.00"),
        total_income=Decimal("0.00"),
        total_expense=Decimal("20.00"),
        settled_income=Decimal("0.00"),
        settled_expense=Decimal("20.00"),
        doc_currency="BYN",
    )
    assert res_bad.is_verified is False
    assert res_bad.discrepancy == 30.0
    assert any(n.code == "BALANCE_VARIANCE" for n in res_bad.notices)
    assert any("30.00 BYN" in n.message for n in res_bad.notices)

