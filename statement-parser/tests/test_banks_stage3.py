from datetime import date

from app.banks.common import extract_opening_and_closing_balances
from app.banks.csv_parser import (
    parse_money_flow_csv_with_quality,
    parse_tabular_csv,
)
from app.banks.detector import BANK_ALFA, BANK_REVOLUT, detect_bank_and_currency
from app.banks.registry import parse_deterministic
from app.schemas import OperationType, TransferDirection


def test_bank_detector_ignores_alfa_and_bnb_mentions_in_transaction_body_p0_13() -> None:
    text = "Выписка по счету\n" + ("x" * 2100) + "\n27.11.2026 | ALFA P2P перевод | -10.00 BYN\nBNB transfer"
    bank, cur = detect_bank_and_currency(text, fallback_currency="BYN")
    assert bank is None
    assert cur == "BYN"

    header_alfa = "ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО «АЛЬФА-БАНК»\nВыписка\n27.11.2026 | Revolut | -10.00 BYN"
    bank2, _ = detect_bank_and_currency(header_alfa, fallback_currency="BYN")
    assert bank2 == BANK_ALFA


def test_header_balance_does_not_capture_date_p0_4() -> None:
    text = (
        "Остаток на начало 01.11.2026 | 150,00 BYN\n"
        "Остаток на конец 30.11.2026 | 95,50 BYN\n"
    )
    opening, closing = extract_opening_and_closing_balances(text)
    assert opening == 150.0
    assert closing == 95.5


def test_table_default_type_is_expense_and_overrides_ambiguous_hints_p0_6() -> None:
    text = (
        "ОАО «БНБ-Банк»\n"
        "Дата | Тип операции | Описание | Сумма\n"
        "10.11.2026 | | Неизвестный мерчант | 12.50 BYN\n"
        "11.11.2026 | | Пополнение телефона МТС | 15.00 BYN\n"
        "12.11.2026 | | Возврат кредита | 100.00 BYN\n"
    )
    res, quality = parse_deterministic(text, categories=[], fallback_currency="BYN")
    assert len(res.operations) == 3
    assert all(op.type == OperationType.EXPENSE for op in res.operations)
    # Первая операция без знака и без подсказок -> SignSource.DEFAULT -> не принимается слепо в fast-path (P0-5 + P0-6)
    assert quality.default_sign_count == 1
    assert quality.accepted_for_fast_path is False


def test_table_skips_single_malformed_multi_date_row_without_dropping_whole_table_p1_15() -> None:
    text = (
        "ОАО «БНБ-Банк»\n"
        "Дата совершения | Описание | Сумма в валюте счёта\n"
        "01.11.2026 | Green | -10.00 BYN\n"
        "02.11.2026 03.11.2026 | Склеенная битая строка | -20.00 BYN\n"
        "04.11.2026 | Euroopt | -15.00 BYN\n"
        "05.11.2026 | Korona | -5.00 BYN\n"
    )
    res, _quality = parse_deterministic(text, categories=[], fallback_currency="BYN")
    assert len(res.operations) == 3
    assert [op.merchant for op in res.operations] == ["Green", "Euroopt", "Korona"]


def test_rejected_operations_filtered_in_alfa_and_regex_routes_p1_15() -> None:
    alfa_text = (
        'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | 20261126 MINSK Покупка Green | -10.00 BYN | -10.00 BYN\n"
        "28.11.2026 | Операция отклонена банком | -50.00 BYN | -50.00 BYN\n"
    )
    res, quality = parse_deterministic(alfa_text, categories=[], fallback_currency="BYN")
    assert len(res.operations) == 1
    assert res.operations[0].amount == 10.0
    assert quality.rejected_filtered == 1


def test_regex_fallback_does_not_glue_adjacent_numbers_p0_3() -> None:
    text = "27.11.2026 Кафе 7 15,00 BYN\n28.11.2026 MCC 5411 12,50 BYN\n"
    res, _ = parse_deterministic(text, categories=[], fallback_currency="BYN")
    assert len(res.operations) == 2
    assert res.operations[0].amount == 15.0
    assert res.operations[1].amount == 12.5


def test_revolut_uses_period_year_deterministically_p1_15() -> None:
    text = (
        "Revolut Bank UAB\n"
        "Выписка для EUR\n"
        "Операции по счету с 1 июля 2024г. по 31 июля 2024г.\n"
        "Дата | Описание | Списания | Пополнения | Остаток\n"
        "15 июл. | Namecheap | 10,00€ | | 90,00€\n"
    )
    res, _ = parse_deterministic(text, categories=[], fallback_currency="EUR")
    assert res.bank_name == BANK_REVOLUT
    assert len(res.operations) == 1
    assert res.operations[0].date_time.date() == date(2024, 7, 15)


def test_csv_warns_multi_account_filters_and_preserves_cross_currency_transfer_p0_12() -> None:
    csv_text = (
        "Дата,Счёт,Сумма,Валюта,Категория,Контрагент,Перевод: Счёт,Перевод: Сумма,Перевод: Валюта,Метки,Место,Примечание\n"
        "2026-03-22 16:53:00,Банковская карта,-100.00,USD,,,Наличные,320.00,BYN,,,Обмен\n"
        "2026-03-21 17:45:00,Наличные,1,234.56,USD,Возвраты,,,,,,\n"
    )
    # 1) Без фильтра: предупреждение о нескольких счетах + сохранение original_amount/original_currency
    res_all, _ = parse_money_flow_csv_with_quality(csv_text, categories=[], fallback_currency="USD")
    assert len(res_all.operations) == 2
    assert any("нескольким счетам" in w for w in res_all.warnings)
    assert res_all.operations[0].type == OperationType.TRANSFER
    assert res_all.operations[0].transfer_direction == TransferDirection.OUTGOING
    assert res_all.operations[0].original_amount == 320.0
    assert res_all.operations[0].original_currency == "BYN"

    # 2) С фильтром по счёту: только операции выбранного счёта, без предупреждения
    res_filtered, _, _ = parse_tabular_csv(csv_text, categories=[], fallback_currency="USD", account_name="Банковская карта")
    assert len(res_filtered.operations) == 1
    assert not any("нескольким счетам" in w for w in res_filtered.warnings)

    # 3) Неизвестный формат CSV -> 0 операций и понятное пользовательское уведомление
    res_bad, _, recognized = parse_tabular_csv("foo,bar\n1,2\n", categories=[], fallback_currency="USD")
    assert recognized is False
    assert len(res_bad.operations) == 0
    assert any(n.code == "UNRECOGNIZED_CSV_FORMAT" for n in res_bad.notices)
