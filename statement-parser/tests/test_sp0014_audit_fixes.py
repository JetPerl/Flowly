from datetime import date, datetime

import pymupdf

from app.banks.detector import detect_bank_and_currency
from app.banks.moneyflow_csv import parse_money_flow_csv
from app.banks.registry import parse_with_deterministic_router
from app.enrichment.categorizer import categorize_operations
from app.ingestion.digital_pdf import expand_merged_table_row
from app.ingestion.document_extractor import extract_document
from app.normalization.normalizer import validate_and_build_response
from app.normalization.transfer_classifier import classify_transfer
from app.schemas import CategoryInput, OperationType, ParsedOperation, TransferDirection


def test_digital_pdf_preserves_footer_text_below_table() -> None:
    doc = pymupdf.open()
    page = doc.new_page()
    # Шапка выше таблицы
    page.insert_text((50, 40), "BNB-Bank Statement")
    # Таблица с рамками
    rect = pymupdf.Rect(50, 70, 500, 140)
    page.draw_rect(rect)
    page.draw_line((50, 100), (500, 100))
    page.draw_line((180, 70), (180, 140))
    page.insert_text((60, 90), "Date")
    page.insert_text((190, 90), "Amount")
    page.insert_text((60, 125), "25.11.2026")
    page.insert_text((190, 125), "-10.00 BYN")
    # Текст ниже таблицы (ранее полностью терялся)
    page.insert_text((50, 200), "Closing balance: 90.00 BYN")
    pdf_bytes = doc.tobytes()
    doc.close()

    extracted = extract_document(pdf_bytes, "bnb_footer.pdf", include_ocr_text=False)
    assert "Closing balance: 90.00 BYN" in extracted.full_text


def test_expand_merged_table_row_supports_datetime_cells() -> None:
    row = [
        "25.09.2026 11:19:00\n26.09.2026 12:00:00",
        "Green\nEuroopt",
        "-10.00 BYN\n-20.00 BYN",
    ]
    expanded = expand_merged_table_row(row)
    assert len(expanded) == 2
    assert expanded[0] == ["25.09.2026 11:19:00", "Green", "-10.00 BYN"]
    assert expanded[1] == ["26.09.2026 12:00:00", "Euroopt", "-20.00 BYN"]


def test_bank_detector_preserves_usd_account_currency_and_bnb_with_rub_note() -> None:
    alfa_usd = "ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО «АЛЬФА-БАНК»\nВыписка по счёту\n27.11.2026 | Покупка | -10.00 USD"
    bank, cur = detect_bank_and_currency(alfa_usd, fallback_currency="USD")
    assert bank == "ЗАО «Альфа-Банк»"
    assert cur == "USD"

    bnb_with_rub_text = "ОАО «БНБ-Банк»\nОперации: перевод российский рубль 100.00\nОстаток на конец: 50.00 BYN"
    bank2, cur2 = detect_bank_and_currency(bnb_with_rub_text, fallback_currency="BYN")
    assert bank2 == "ОАО «БНБ-Банк»"
    assert cur2 == "BYN"


def test_transfer_classifier_overrides_false_llm_transfers_and_matches_bnb_p2p() -> None:
    op_type, direction = classify_transfer(
        op_type=OperationType.TRANSFER,
        raw_direction="OUTGOING",
        raw_amount="-5.00",
        merchant="Оплата ЕРИП (мобильная связь)",
        note=None,
        mcc="6012",
    )
    assert op_type == OperationType.EXPENSE
    assert direction is None

    op_type2, direction2 = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="-55.53",
        merchant="BNB-Bank P2P",
        note=None,
        mcc="6012",
    )
    assert op_type2 == OperationType.TRANSFER
    assert direction2 == TransferDirection.OUTGOING

    # Слово "карта" (выпуск карты) с MCC 6012 не должно считаться переводом
    op_type3, _ = classify_transfer(
        op_type=OperationType.EXPENSE,
        raw_direction=None,
        raw_amount="-15.00",
        merchant="Выпуск карты",
        note=None,
        mcc="6012",
    )
    assert op_type3 == OperationType.EXPENSE


def test_categorizer_word_boundaries_and_empty_merchant_note_separation() -> None:
    cats = [
        CategoryInput(id=1, name="Продукты питания", type=OperationType.EXPENSE),
        CategoryInput(id=2, name="Алкоголь", type=OperationType.EXPENSE),
        CategoryInput(id=3, name="Услуги связи", type=OperationType.EXPENSE),
    ]
    ops = [
        ParsedOperation(
            date_time=datetime(2026, 11, 1, 12, 0),
            amount=10.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="Свиной ряд",
            mcc="5411",
        ),
        ParsedOperation(
            date_time=datetime(2026, 11, 2, 12, 0),
            amount=15.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="Global Payments",
            mcc=None,
        ),
        ParsedOperation(
            date_time=datetime(2026, 11, 3, 12, 0),
            amount=5.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant=None,
            note="Оплата парковки",
        ),
        ParsedOperation(
            date_time=datetime(2026, 11, 4, 12, 0),
            amount=25.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant=None,
            note="Покупка книги",
        ),
    ]

    seen_groups: list[dict] = []

    def fake_llm(groups: list[dict], _cats: list[CategoryInput]) -> dict[str, int | None]:
        seen_groups.extend(groups)
        return {}

    categorize_operations(ops, cats, llm_categorizer=fake_llm)
    assert ops[0].suggested_category_id == 1  # Продукты (MCC 5411), не Алкоголь!
    assert ops[1].suggested_category_id is None  # "Payments" не матчит "mts"
    # Две операции без мерчанта с разными note попали в разные LLM-группы
    assert len(seen_groups) == 3


def test_validator_handles_multicurrency_and_pending_balance_verification() -> None:
    raw_ops = [
        {"date_time": "2026-11-10 10:00:00", "amount": -20.0, "currency": "BYN", "type": "EXPENSE"},
        {"date_time": "2026-11-11 10:00:00", "amount": -5.0, "currency": "BYN", "type": "EXPENSE", "is_pending": True},
        {"date_time": "2026-11-12 10:00:00", "amount": -10.0, "currency": "EUR", "type": "EXPENSE"},
    ]
    res = validate_and_build_response(
        raw_operations=raw_ops,
        categories=[],
        fallback_currency="BYN",
        opening_balance=100.0,
        closing_balance=80.0,
    )
    assert res.summary.is_balance_verified is True
    assert res.summary.total_expense == 20.0
    assert any("EUR" in w for w in res.warnings)
    assert any("в обработке" in w.lower() for w in res.warnings)


def test_csv_parser_semicolon_and_honest_balance_flag() -> None:
    csv_text = (
        "Дата;Сумма;Валюта;Счёт;Перевод: Счёт;Категория;Метки;Примечание;Контрагент\n"
        "10.11.2026 10:00:00;-1 250,50;BYN;Карта;;Продукты;;Покупка;Green\n"
    )
    cats = [
        CategoryInput(id=1, name="Продукты", type=OperationType.INCOME),
        CategoryInput(id=2, name="Продукты", type=OperationType.EXPENSE),
    ]
    res = parse_money_flow_csv(csv_text, categories=cats, fallback_currency="BYN")
    assert len(res.operations) == 1
    assert res.operations[0].amount == 1250.5
    assert res.operations[0].suggested_category_id == 2
    assert res.summary.is_balance_verified is False


def test_deterministic_router_negative_balance_supported() -> None:
    text = (
        "ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО \"АЛЬФА-БАНК\"\n"
        "Баланс на начало периода | -10.00 BYN\n"
        "Баланс на конец периода | -25.00 BYN\n"
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | Покупка | -15.00 BYN | -15.00 BYN\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="BYN")
    assert res.summary.opening_balance == -10.0
    assert res.summary.closing_balance == -25.0
    assert res.summary.is_balance_verified is True


def test_oplati_belinvest_preserves_table_header_and_verifies_balance() -> None:
    text = (
        "ОАО «Белинвестбанк»\n"
        "Выписка по операциям электронного кошелька\n"
        "Остаток на начало периода: 100.00 BYN\n"
        "Остаток на конец периода: 98.86 BYN\n"
        "Дата | Тип операции | Описание | Сумма\n"
        "25.11.2026 | Оплата товара/услуги | Магазин | 2.14 BYN\n"
        "26.11.2026 | Мани-бэк | Вознаграждение | 1.00 BYN\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="BYN")
    assert res.bank_name == "ОАО «Белинвестбанк»"
    assert len(res.operations) == 2
    assert res.operations[0].type == OperationType.EXPENSE
    assert res.operations[1].type == OperationType.INCOME
    assert res.summary.is_balance_verified is True
    assert res.summary.discrepancy == 0.0


def test_revolut_pln_borderless_columns_and_summary_balance_verified() -> None:
    text = (
        "Revolut Bank UAB\n"
        "Выписка для PLN\n"
        "Сводка баланса\n"
        "Продукт | Начальный баланс | Пополнения | Списания | Конечный баланс\n"
        "Счёт (текущий) | 2000,00 PLN | 100,00 PLN | 1658,49 PLN | 441,51 PLN\n"
        "Операции по счету\n"
        "Дата | Описание | Списания | Пополнения | Остаток\n"
        "10 ноя 2026 г. | Exchange to EUR | 1658,49 PLN | | 341,51 PLN\n"
        "Курс Revolut 1 PLN = 0,23 EUR (€381.45)\n"
        "12 ноя 2026 г. | Top-up | | 100,00 PLN | 441,51 PLN\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="PLN")
    assert res.bank_name == "Revolut Bank UAB"
    assert res.currency == "PLN"
    assert res.summary.opening_balance == 2000.0
    assert res.summary.closing_balance == 441.51
    assert len(res.operations) == 2
    assert res.operations[0].type == OperationType.TRANSFER
    assert res.operations[0].transfer_direction == TransferDirection.OUTGOING
    assert res.operations[0].amount == 1658.49
    assert res.operations[0].original_amount == 381.45
    assert res.operations[0].original_currency == "EUR"
    assert res.operations[1].type == OperationType.TRANSFER
    assert res.operations[1].transfer_direction == TransferDirection.INCOMING
    assert res.operations[1].amount == 100.0
    assert res.summary.is_balance_verified is True


def test_alfabank_incoming_outgoing_balance_and_original_currency_preserved() -> None:
    text = (
        "ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО \"АЛЬФА-БАНК\"\n"
        "Входящий остаток (01.11.2026): 500.00 BYN\n"
        "Исходящий остаток (30.11.2026): 400.00 BYN\n"
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | 20261126 MINSK Покупка Steam | -100.00 BYN | -30.00 EUR\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="BYN")
    assert res.summary.opening_balance == 500.0
    assert res.summary.closing_balance == 400.0
    assert res.summary.is_balance_verified is True
    assert len(res.operations) == 1
    assert res.operations[0].amount == 100.0
    assert res.operations[0].currency == "BYN"
    assert res.operations[0].original_amount == 30.0
    assert res.operations[0].original_currency == "EUR"


def test_revolut_commission_not_duplicated_and_sender_is_income() -> None:
    text = (
        "Revolut Bank UAB\n"
        "Выписка для EUR\n"
        "Операции по счету с 1 июля 2023г. по 2 декабря 2026г.\n"
        "Сведения о балансе\n"
        "Продукт Начальный баланс Списания Пополнения Конечный баланс\n"
        "Счет (текущий счет) 0,00€ 8,81€ 15,00€ 6,19€\n"
        "Дата | Описание | Списания | Пополнения | Остаток средств\n"
        "15 июл. 2023г. | Перевод, отправитель: MATVEY PAPUNIDI | | 15,00€ | 15,00€\n"
        "Отправитель: MATVEY PAPUNIDI\n"
        "16 июл. 2023г. | Namecheap | 8,81€ | | 6,19€\n"
        "Комиссия: 0,09€ | 8,72€\n"
        "Курс Revolut 1,00€ = 1,12$ (курс ECB * 1,00€ = 1,12$) | 9,76$\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="EUR")
    assert res.bank_name == "Revolut Bank UAB"
    assert res.period_from == date(2023, 7, 1)
    assert res.period_to == date(2026, 12, 2)
    assert len(res.operations) == 2
    assert res.operations[0].type == OperationType.TRANSFER
    assert res.operations[0].transfer_direction == TransferDirection.INCOMING
    assert res.operations[0].amount == 15.0
    assert res.operations[1].type == OperationType.EXPENSE
    assert res.operations[1].amount == 8.81
    assert res.operations[1].original_amount == 9.76
    assert res.operations[1].original_currency == "USD"
    assert res.operations[1].note == "Комиссия: 0,09€"
    assert res.summary.is_balance_verified is True


def test_revolut_rejected_section_persists_across_footer_pages() -> None:
    from app.banks.normalizers import split_header_and_operation_lines

    pages = [
        (
            "Revolut Bank UAB\n"
            "Операции по счету с 27 июня 2023г. по 2 декабря 2026г.\n"
            "Дата | Описание | Списания | Пополнения | Остаток средств\n"
            "27 июн. 2023г. | Пополнение счета с ***** | | 30,00 PLN | 30,00 PLN\n"
            "Отклоненные операции 27 июня 2023г. – 2 декабря 2026г.\n"
            "22 нояб. 2023г. | Google | 4,00 PLN\n"
            "Сообщите об утере или краже карты\n"
            "Страница 3 из 4\n"
        ),
        (
            "Выписка для PLN\n"
            "30 апр. 2026г. | Canva | 4,99 PLN\n"
        ),
    ]
    _, _, op_lines = split_header_and_operation_lines(pages)
    joined = "\n".join(op_lines)
    assert "30,00 PLN" in joined
    assert "Google" not in joined
    assert "Canva" not in joined


def test_belinvest_oplati_closing_balance_payment_type_and_pii_cleanup() -> None:
    text = (
        "ОАО \"Белинвестбанк\"\n"
        "Выписка по операциям электронного кошелька [IBAN] за период с\n"
        "03.09.2026 по 02.12.2026\n"
        "Остаток на начало периода: 6.07 BYN\n"
        "Дата и время транзакции | Id операции | Тип платежа | Приход | Расход | Остаток после операции | Валюта операции | Детали операции (контрагент)\n"
        "03.09.2026 17:12 | 615087720 | Пополнение кошелька | 30 | | 36.07 | BYN | Пополнение электронного кошелька с текущего счета [IBAN]\n"
        "08.09.2026 00:11 | 617101492 | Оплата в ЕРИП | | 10.0 | 26.07 | BYN | \n"
        "Итого обороты за период | | | 30.00 | 10.00 | | BYN\n"
        "Остаток на конец периода | 26.07 | BYN\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="BYN")
    assert res.bank_name == "ОАО «Белинвестбанк»"
    assert res.summary.opening_balance == 6.07
    assert res.summary.closing_balance == 26.07
    assert res.summary.is_balance_verified is True
    assert len(res.operations) == 2
    assert res.operations[0].confidence == 0.95
    assert "[IBAN]" not in (res.operations[0].merchant or "")
    assert res.operations[1].merchant == "Оплата в ЕРИП"


def test_revolut_summary_balances_with_multiline_closing_header() -> None:
    text = (
        "Revolut Bank UAB\n"
        "Выписка для EUR\n"
        "Сведения о балансе\n"
        "Конечный\n"
        "Продукт Начальный баланс Списания Пополнения\n"
        "баланс\n"
        "Счет (текущий счет) 0,00€ 8,81€ 15,00€ 6,19€\n"
        "Операции по счету с 1 июля 2023г. по 2 декабря 2026г.\n"
        "Дата | Описание | Списания | Пополнения | Остаток средств\n"
        "15 июл. 2023г. | Перевод, отправитель: MATVEY PAPUNIDI | | 15,00€ | 15,00€\n"
        "16 июл. 2023г. | Namecheap | 8,81€ | | 6,19€\n"
        "Отклоненные | операции 1 июля 2023г. – 2 декабря 2026г.\n"
        "22 нояб. 2023г. | Google | 4,00€ | |\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="EUR")
    assert res.summary.opening_balance == 0.0
    assert res.summary.closing_balance == 6.19
    assert res.summary.is_balance_verified is True
    assert len(res.operations) == 2


def test_alfabank_card_statement_table_with_iso_dates_and_operation_kinds() -> None:
    text = (
        "ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО \"АЛЬФА-БАНК\"\n"
        "Выписка по карте за период 24.05.2026 - 01.12.2026\n"
        "Номер транзакции | Время транзакции | Тип операции | Статус операции | Сумма в валюте операции | Место | Страна | Детализация\n"
        "7130636297042693 | 2026-12-01 16:07:00 | Безналичная операция | Завершено успешно | 7.69 BYN | MINSK | BLR | AZS N22 BAPB\n"
        "7130633887042693 | 2026-12-01 16:06:23 | Получение средств | Завершено успешно | 5.00 BYN | ONLINE SERVIC | BLR | TRANSFERS AK AM\n"
        "7105822451042693 | 2026-11-26 17:06:28 | Отправление средств | Завершено успешно | 30.00 BYN | ONLINE SERVIC | BLR | TRANSFERS AK AM\n"
        "6967500458042693 | 2026-10-29 22:37:34 | Банкомат | Завершено успешно | 30.00 BYN | MINSK | BLR | RECATMALF HO198 MSTISL\n"
        "6326703826042693 | 2026-06-26 13:39:27 | Поступление (Credit) | Завершено успешно | 37.03 BYN | MINSK | BLR | WILDBERRIES\n"
        "6000000000000001 | 2026-06-01 10:00:00 | Безналичная операция | Отклонено | 10.00 BYN | MINSK | BLR | FAILED\n"
    )
    res = parse_with_deterministic_router(text, categories=[], fallback_currency="BYN")
    assert res.bank_name == "ЗАО «Альфа-Банк»"
    assert res.period_from == date(2026, 5, 24)
    assert res.period_to == date(2026, 12, 1)
    assert len(res.operations) == 5
    assert res.operations[0].type == OperationType.EXPENSE
    assert res.operations[0].city == "MINSK"
    assert res.operations[1].type == OperationType.TRANSFER
    assert res.operations[1].transfer_direction.value == "INCOMING"
    assert res.operations[1].city is None
    assert res.operations[2].type == OperationType.TRANSFER
    assert res.operations[2].transfer_direction.value == "OUTGOING"
    assert res.operations[3].type == OperationType.TRANSFER
    assert res.operations[3].transfer_direction.value == "OUTGOING"
    assert res.operations[4].type == OperationType.INCOME
    assert res.operations[4].amount == 37.03


