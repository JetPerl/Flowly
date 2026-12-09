from app.banks.detector import BANK_SBER
from app.banks.registry import parse_deterministic
from app.enrichment.categorizer import categorize_operations
from app.schemas import CategoryInput, OperationType, TransferDirection


def _real_db_categories() -> list[CategoryInput]:
    return [
        CategoryInput(id=1, name="Без категории", type=OperationType.EXPENSE),
        CategoryInput(id=2, name="Без категории", type=OperationType.INCOME),
        CategoryInput(id=3, name="Зарплата", type=OperationType.INCOME),
        CategoryInput(id=5, name="Проценты по счетам", type=OperationType.INCOME),
        CategoryInput(id=6, name="Возврат долга", type=OperationType.INCOME),
        CategoryInput(id=12, name="Продукты питания", type=OperationType.EXPENSE),
        CategoryInput(id=15, name="Транспорт", type=OperationType.EXPENSE),
        CategoryInput(id=16, name="Развлечения", type=OperationType.EXPENSE),
        CategoryInput(id=17, name="Одежда и обувь", type=OperationType.EXPENSE),
        CategoryInput(id=18, name="Автомобиль", type=OperationType.EXPENSE),
        CategoryInput(id=21, name="Здоровье", type=OperationType.EXPENSE),
        CategoryInput(id=25, name="Услуги связи", type=OperationType.EXPENSE),
        CategoryInput(id=26, name="Другое", type=OperationType.EXPENSE),
        CategoryInput(id=35, name="Коммунальные платежи", type=OperationType.EXPENSE, parent_name="Дом"),
        CategoryInput(id=39, name="Промтовары", type=OperationType.EXPENSE, parent_name="Дом"),
        CategoryInput(id=42, name="Кофейни", type=OperationType.EXPENSE, parent_name="Еда вне дома"),
        CategoryInput(id=43, name="Рестораны", type=OperationType.EXPENSE, parent_name="Еда вне дома"),
        CategoryInput(id=44, name="Фастфуд", type=OperationType.EXPENSE, parent_name="Еда вне дома"),
        CategoryInput(id=47, name="Общественный транспорт", type=OperationType.EXPENSE, parent_name="Транспорт"),
        CategoryInput(id=51, name="Игры и программы", type=OperationType.EXPENSE, parent_name="Развлечения"),
        CategoryInput(id=52, name="Кино, театры и концерты", type=OperationType.EXPENSE, parent_name="Развлечения"),
        CategoryInput(id=54, name="Книги", type=OperationType.EXPENSE, parent_name="Развлечения"),
        CategoryInput(id=57, name="Одежда", type=OperationType.EXPENSE, parent_name="Одежда и обувь"),
        CategoryInput(id=66, name="Парковка", type=OperationType.EXPENSE, parent_name="Автомобиль"),
        CategoryInput(id=68, name="Топливо", type=OperationType.EXPENSE, parent_name="Автомобиль"),
        CategoryInput(id=80, name="Медикаменты", type=OperationType.EXPENSE, parent_name="Здоровье"),
        CategoryInput(id=81, name="Медицинские услуги", type=OperationType.EXPENSE, parent_name="Здоровье"),
        CategoryInput(id=88, name="Билеты", type=OperationType.EXPENSE, parent_name="Путешествия"),
        CategoryInput(id=95, name="Сервисы и подписки", type=OperationType.EXPENSE, parent_name="Услуги связи"),
    ]


REAL_SBER_TEXT = """
900 www.sberbank.ru
Заказано в СберБанк Онлайн
Выписка по платёжному счёту
За период 01.12.2026 — 08.12.2026
Валюта Российский рубль
ИТОГО ПО ОПЕРАЦИЯМ ЗА ПЕРИОД:
Остаток на 01.12.2026 3 138,84
Пополнение 769 005,51
Списание 767 614,18
Остаток на 08.12.2026 5 403,52
Расшифровка операций
ДАТА ОПЕРАЦИИ (МСК)
Дата обработки1
и код авторизации
КАТЕГОРИЯ
Описание операции
СУММА В ВАЛЮТЕ СЧЁТА
ОСТАТОК СРЕДСТВ
07.12.2026 21:40 Рестораны и кафе 295,00 4 530,17
07.12.2026 219917 AV SALAREVO MOSCOW RUS. Операция по карте ****4896
07.12.2026 20:03 Рестораны и кафе 159,00 4 825,17
07.12.2026 253243 Vkusnoitochka_29086 MOSKOVSKIJ RUS. Операция по карте
****4896
07.12.2026 20:01 Супермаркеты 373,94 4 984,17
07.12.2026 616727 PEREKRESTOK STOLICA GRAD MOSKOVSKIJ RUS. Операция
по карте ****4896
07.12.2026 19:56 Перевод на карту +2 000,00 5 358,11
07.12.2026 544364 Перевод от Б. Юрий Викторович. Операция по счету
****8491
07.12.2026 17:59 Супермаркеты 6 688,00 3 358,11
07.12.2026 610408 SCHASTE MOSCOW RUS. Операция по карте ****4896
07.12.2026 17:59 Прочие операции +3 000,00 10 046,11
07.12.2026 123677 SBERBANK ONL@IN VKLAD-KARTA. Операция по счету
****8491
07.12.2026 17:27 Одежда и аксессуары 2 934,00 7 046,11
07.12.2026 338615 TSUM TH MOSCOW RUS. Операция по карте ****4896
07.12.2026 16:16 Коммунальные платежи, связь, интернет. 546,48 9 980,11
07.12.2026 343755 SBER CHAEVYE MOSCOW RUS. Операция по карте ****4896
07.12.2026 16:13 Рестораны и кафе 5 060,00 10 526,59
07.12.2026 526213 LEGENDA. MOSCOW RUS. Операция по карте ****4896
06.12.2026 16:06 Отдых и развлечения 100,00 15 586,59
07.12.2026 027526 BILETNAJA KASSA MOSKVA RUS. Операция по карте
****3258
06.12.2026 15:45 Отдых и развлечения 1 400,00 15 686,59
07.12.2026 522954 MAGAZIN MOSKVA RUS. Операция по карте ****3258
Продолжение на следующей странице
Выписка по платёжному счёту Страница 2 из 3
06.12.2026 15:51 Отдых и развлечения 1 100,00 17 086,59
07.12.2026 327559 MAGAZIN MOSKVA RUS. Операция по карте ****3258
06.12.2026 21:20 Рестораны и кафе 870,00 18 186,59
07.12.2026 243190 Drinkit Ostankinsk G MOSKVA RUS. Операция по карте
****3258
07.12.2026 13:19 Выдача наличных 300 000,00 19 056,59
07.12.2026 623024 Bank office 9038 0495. Операция по счету ****8491
07.12.2026 12:31 Прочие операции +315 000,00 319 056,59
07.12.2026 851301 SBERBANK ONL@IN VKLAD-KARTA. Операция по счету
****8491
07.12.2026 10:35 Рестораны и кафе 374,00 4 056,59
07.12.2026 996967 Vkusnoitochka_29086 MOSKOVSKIJ RUS. Операция по карте
****3258
07.12.2026 10:30 Супермаркеты 972,93 4 430,59
07.12.2026 216644 PEREKRESTOK STOLICA GRAD MOSKOVSKIJ RUS. Операция
по карте ****3258
06.12.2026 18:32 Рестораны и кафе 850,00 5 403,52
06.12.2026 013924 BURGER HEROES MOSCOW RUS. Операция по карте
****3258
06.12.2026 18:07 Рестораны и кафе 2 560,00 6 253,52
06.12.2026 967383 BURGER HEROES MOSCOW RUS. Операция по карте
****3258
05.12.2026 13:22 Транспорт 83,00 8 813,52
06.12.2026 562964 Mos.Transport MOSKVA RUS. Операция по карте ****3258
05.12.2026 08:04 Транспорт 83,00 8 896,52
06.12.2026 624156 Mos.Transport MOSKVA RUS. Операция по карте ****3258
05.12.2026 16:01 Транспорт 83,00 8 979,52
06.12.2026 958700 Mos.Transport MOSKVA RUS. Операция по карте ****3258
05.12.2026 17:06 Транспорт 83,00 9 062,52
06.12.2026 144173 Mos.Transport MOSKVA RUS. Операция по карте ****3258
05.12.2026 18:47 Транспорт 800,00 9 145,52
06.12.2026 416912 Moskva Metro MOSKVA RUS. Операция по карте ****3258
05.12.2026 18:37 Прочие расходы 674,00 9 945,52
06.12.2026 485375 YANDEX*5942*CHIT-GOROD MOSKVA RUS. Операция по
карте ****3258
05.12.2026 15:40 Рестораны и кафе 2 887,00 10 619,52
06.12.2026 527296 IL PATIO AFIMALL KM MOSKVA RUS. Операция по карте
****3258
05.12.2026 13:36 Транспорт 83,00 13 506,52
06.12.2026 686855 Mos.Transport MOSKVA RUS. Операция по карте ****3258
06.12.2026 11:59 Рестораны и кафе 499,00 13 589,52
06.12.2026 889699 Vkusnoitochka_29086 MOSKOVSKIJ RUS. Операция по карте
****3258
05.12.2026 22:55 Супермаркеты 1 138,83 14 088,52
05.12.2026 368098 PEREKRESTOK STOLICA GRAD MOSKOVSKIJ RUS. Операция
по карте ****3258
05.12.2026 21:48 Здоровье и красота 595,00 15 227,35
05.12.2026 742736 NEO-FARM MOSCOW RUS. Операция по карте ****3258
05.12.2026 20:50 Оплата по QR–коду СБП 3 407,00 15 822,35
05.12.2026 430684 eatandsplit. Операция по карте ****4896
05.12.2026 20:50 Оплата по QR–коду СБП 540,00 19 229,35
05.12.2026 833591 eatandsplit. Операция по карте ****4896
05.12.2026 18:43 Внесение наличных +15 050,00 19 769,35
05.12.2026 066674 Банкомат №60325950. Операция по карте ****3258
Продолжение на следующей странице
Выписка по платёжному счёту Страница 3 из 3
05.12.2026 16:47 Прочие расходы 1 050,00 4 719,35
05.12.2026 893484 LOTOK 4 MOSCOW RUS. Операция по карте ****3258
05.12.2026 07:02 Прочие операции 800,00 5 769,35
05.12.2026 165271 MAPP_SBERBANK_ONL@IN_PAY. Операция по счету
****8491
04.12.2026 17:57 Перевод с карты 320 000,00 6 569,35
04.12.2026 258288 KARTA-VKLAD. Операция по счету ****8491
04.12.2026 17:11 Перевод на карту +5 000,00 326 569,35
04.12.2026 744218 Перевод от Б. Юрий Викторович. Операция по счету
****8491
04.12.2026 17:06 Перевод на карту +310 000,00 321 569,35
04.12.2026 920467 Перевод от Б. Юрий Викторович. Операция по счету
****8491
03.12.2026 13:51 Перевод с карты 110 000,00 11 569,35
03.12.2026 845832 KARTA-VKLAD. Операция по счету ****8491
03.12.2026 13:32 Коммунальные платежи, связь, интернет. 525,00 121 569,35
03.12.2026 449170 T2 MOSCOW RUS. Операция по карте ****3258
03.12.2026 13:04 Прочие операции +113 455,51 122 094,35
03.12.2026 659303 VKLAD-KARTA. Операция по счету ****8491
01.12.2026 13:39 Перевод на карту +5 500,00 8 638,84
01.12.2026 528513 Перевод от Б. Юрий Викторович. Операция по счету
****8491
Дата формирования документа 08.12.2026
"""


def test_real_borderless_sberbank_statement_parses_verifies_and_categorizes_without_llm() -> None:
    cats = _real_db_categories()
    resp, quality = parse_deterministic(REAL_SBER_TEXT, categories=cats, fallback_currency="BYN")
    cat_stats = categorize_operations(resp.operations, cats, llm_categorizer=None)

    assert resp.bank_name == BANK_SBER
    assert resp.currency == "RUB"
    assert resp.summary.opening_balance == 3138.84
    assert resp.summary.closing_balance == 5403.52
    assert resp.summary.total_income == 769005.51
    assert resp.summary.total_expense == 767614.18
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True
    assert len(resp.operations) == 42

    by_merchant = {op.merchant: op for op in resp.operations if op.merchant}
    # Проверяем конкретные категории даже при полном отсутствии LLM (offline/503)
    assert by_merchant["Vkusnoitochka_29086"].suggested_category_id == 44  # Фастфуд
    assert by_merchant["Drinkit Ostankinsk G"].suggested_category_id == 42  # Кофейни
    assert by_merchant["BURGER HEROES"].suggested_category_id == 43  # Рестораны
    assert by_merchant["PEREKRESTOK STOLICA GRAD"].suggested_category_id == 12  # Продукты питания
    assert by_merchant["SCHASTE"].suggested_category_id == 12  # Продукты питания (из operation_kind "Супермаркеты")
    assert by_merchant["TSUM TH"].suggested_category_id == 57  # Одежда
    assert by_merchant["Mos.Transport"].suggested_category_id == 47  # Общественный транспорт
    assert by_merchant["YANDEX*5942*CHIT-GOROD"].suggested_category_id == 54  # Книги
    assert by_merchant["NEO-FARM"].suggested_category_id == 80  # Медикаменты
    assert by_merchant["T2"].suggested_category_id == 25  # Услуги связи
    assert by_merchant["MAGAZIN"].suggested_category_id == 16  # Развлечения (из operation_kind "Отдых и развлечения")

    # Переводы корректно классифицированы и без категории
    assert by_merchant["KARTA-VKLAD"].type == OperationType.TRANSFER
    assert by_merchant["KARTA-VKLAD"].transfer_direction == TransferDirection.OUTGOING
    assert by_merchant["KARTA-VKLAD"].suggested_category_id is None
    assert by_merchant["VKLAD-KARTA"].type == OperationType.TRANSFER
    assert by_merchant["VKLAD-KARTA"].transfer_direction == TransferDirection.INCOMING

    non_transfers = [op for op in resp.operations if op.type != OperationType.TRANSFER]
    categorized = [op for op in non_transfers if op.suggested_category_id is not None]
    # Более 90% не-переводов должны быть категоризированы детерминированно без единого LLM-вызова
    assert len(categorized) / len(non_transfers) >= 0.90
    assert cat_stats["categorizer_llm_calls"] == 0


def test_categorizer_flags_llm_failure_to_prevent_cache_poisoning() -> None:
    cats = _real_db_categories()
    resp, _ = parse_deterministic(
        "ОАО «БНБ-Банк»\nДата | Описание | Сумма\n10.11.2026 | Mystery Brand XYZ | -15.00 BYN\n",
        categories=cats,
        fallback_currency="BYN",
    )
    stats = categorize_operations(resp.operations, cats, llm_categorizer=lambda _g, _c: {})
    assert stats["categorizer_llm_calls"] == 1
    assert stats["categorizer_llm_failed"] is True


def test_belinvest_oplati_transfers_salary_and_local_merchants() -> None:
    from app.normalization.transfer_classifier import classify_transfer
    from app.schemas import ParsedOperation

    cats = _real_db_categories()

    # Зарплата и отпускные через пополнение кошелька НЕ должны классифицироваться как переводы
    t_salary, d_salary = classify_transfer(
        OperationType.INCOME,
        None,
        "1539.40",
        'Пополнение электронного кошелька с текущего счета , ЗАЧИСЛЕНИЕ ЗАРАБОТНОЙ ПЛАТЫ 2026',
        None,
        None,
    )
    assert t_salary == OperationType.INCOME
    assert d_salary is None

    t_vac, d_vac = classify_transfer(
        OperationType.INCOME,
        None,
        "295.00",
        'Пополнение электронного кошелька с текущего счета , ОТПУСКНЫЕ 2026',
        None,
        None,
    )
    assert t_vac == OperationType.INCOME
    assert d_vac is None

    # Обычное пополнение кошелька, вывод средств и P2P-переводы — TRANSFER
    t_topup, d_topup = classify_transfer(
        OperationType.INCOME,
        None,
        "30.00",
        "Пополнение электронного кошелька с текущего счета , Пополнение электронного кошелька: 30 р.",
        None,
        None,
    )
    assert t_topup == OperationType.TRANSFER
    assert d_topup == TransferDirection.INCOMING

    t_out, d_out = classify_transfer(
        OperationType.EXPENSE,
        None,
        "-17.00",
        "Вывод средств",
        None,
        None,
    )
    assert t_out == OperationType.TRANSFER
    assert d_out == TransferDirection.OUTGOING

    t_p2p, d_p2p = classify_transfer(
        OperationType.EXPENSE,
        None,
        "-15.00",
        "СМОТРИН ДМИТРИЙ АЛЕКСАНДРОВИЧ",
        None,
        None,
        operation_kind="Перевод",
    )
    assert t_p2p == OperationType.TRANSFER
    assert d_p2p == TransferDirection.OUTGOING

    # Детерминированная категоризация реальных мерчантов Белинвестбанка, Альфы, Revolut и Сбера
    ops = [
        ParsedOperation(
            date_time="2026-09-10T13:17:00+03:00",
            amount=1539.4,
            currency="BYN",
            type=OperationType.INCOME,
            merchant='Пополнение электронного кошелька с текущего счета , ЗАЧИСЛЕНИЕ ЗАРАБОТНОЙ ПЛАТЫ',
        ),
        ParsedOperation(
            date_time="2026-10-29T11:42:00+03:00",
            amount=295.0,
            currency="BYN",
            type=OperationType.INCOME,
            merchant='Пополнение электронного кошелька с текущего счета , ОТПУСКНЫЕ 2026',
        ),
        ParsedOperation(
            date_time="2026-09-03T17:18:00+03:00",
            amount=34.99,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant='Оплата товаров/услуг Общество с дополнительной ответственностью "АСТОТРЕЙДИНГ"',
        ),
        ParsedOperation(
            date_time="2026-10-22T10:27:00+03:00",
            amount=30.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant='Оплата товаров/услуг Закрытое акционерное общество "Белорусская сеть телекоммуникаций"',
        ),
        ParsedOperation(
            date_time="2026-10-26T22:38:00+03:00",
            amount=2.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant='Оплата товаров/услуг Государственное учреждение "Парковки столицы"',
        ),
        ParsedOperation(
            date_time="2026-11-03T15:47:00+03:00",
            amount=1.15,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant='Оплата товаров/услуг Коммунальное транспортное унитарное предприятие "МИНСКИЙ МЕТРОПОЛИТЕН"',
        ),
        ParsedOperation(
            date_time="2026-10-15T12:00:00+03:00",
            amount=19.90,
            currency="PLN",
            type=OperationType.EXPENSE,
            merchant="Żabka",
        ),
        ParsedOperation(
            date_time="2026-10-16T12:00:00+03:00",
            amount=45.0,
            currency="PLN",
            type=OperationType.EXPENSE,
            merchant="Super-Pharm",
        ),
        ParsedOperation(
            date_time="2026-10-17T12:00:00+03:00",
            amount=12.0,
            currency="EUR",
            type=OperationType.EXPENSE,
            merchant="Elevenlabs",
        ),
        ParsedOperation(
            date_time="2026-10-18T12:00:00+03:00",
            amount=25.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="PIZZERIYA",
        ),
        ParsedOperation(
            date_time="2026-10-19T12:00:00+03:00",
            amount=50.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant='MP "DZYAKUY" BAPB',
        ),
        ParsedOperation(
            date_time="2026-10-20T12:00:00+03:00",
            amount=350.0,
            currency="RUB",
            type=OperationType.EXPENSE,
            merchant="KRASNOE&BELOE",
        ),
    ]
    categorize_operations(ops, cats, llm_categorizer=None)
    assert ops[0].suggested_category_id == 3  # Зарплата
    assert ops[1].suggested_category_id == 3  # Зарплата (отпускные)
    assert ops[2].suggested_category_id == 68  # Топливо (АСТОТРЕЙДИНГ / А-100)
    assert ops[3].suggested_category_id == 25  # Услуги связи (Белорусская сеть телекоммуникаций)
    assert ops[4].suggested_category_id == 66  # Парковка (Парковки столицы)
    assert ops[5].suggested_category_id == 47  # Общественный транспорт (МИНСКИЙ МЕТРОПОЛИТЕН)
    assert ops[6].suggested_category_id == 12  # Продукты питания (Żabka — польская диакритика)
    assert ops[7].suggested_category_id == 80  # Медикаменты (Super-Pharm)
    assert ops[8].suggested_category_id == 95  # Сервисы и подписки (Elevenlabs)
    assert ops[9].suggested_category_id == 43  # Рестораны (PIZZERIYA)
    assert ops[10].suggested_category_id == 68  # Топливо (DZYAKUY)
    assert ops[11].suggested_category_id == 12  # Продукты питания (KRASNOE&BELOE fallback при отсутствии отдельной "Алкоголь")


