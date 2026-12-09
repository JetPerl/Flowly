from datetime import datetime

from app.banks.registry import parse_with_deterministic_router
from app.enrichment.categorizer import categorize_operations, normalize_merchant
from app.normalization.normalizer import validate_and_build_response
from app.orchestration.cache import StatementParseCache, build_cache_key
from app.schemas import CategoryInput, OperationType, ParsedOperation, TransferDirection


def _sample_categories() -> list[CategoryInput]:
    return [
        CategoryInput(id=2, name="Без категории", type=OperationType.INCOME),
        CategoryInput(id=12, name="Продукты питания", type=OperationType.EXPENSE),
        CategoryInput(id=25, name="Услуги связи", type=OperationType.EXPENSE),
        CategoryInput(id=26, name="Другое", type=OperationType.EXPENSE),
        CategoryInput(id=27, name="Алкоголь", type=OperationType.EXPENSE),
        CategoryInput(id=46, name="Каршеринг", type=OperationType.EXPENSE),
        CategoryInput(id=82, name="Медикаменты", type=OperationType.EXPENSE),
    ]


def test_validator_repairs_hallucinated_year_outside_statement_period() -> None:
    cats = _sample_categories()
    raw_ops = [
        {
            "date_time": "2025-09-25 11:21:05",
            "amount": 69.0,
            "currency": "BYN",
            "type": "EXPENSE",
            "merchant": "Optika Zolushka",
            "mcc": "8043",
        },
        {
            "date_time": "2026-10-08 20:31:54",
            "amount": 0.55,
            "currency": "BYN",
            "type": "EXPENSE",
            "merchant": "Sem Pyatnits",
            "mcc": "5921",
        },
    ]

    res = validate_and_build_response(
        raw_operations=raw_ops,
        categories=cats,
        fallback_currency="BYN",
        bank_name="ОАО «БНБ-Банк»",
        period_from="2025-11-28",
        period_to="2026-11-28",
    )

    assert res.operations[0].date_time == datetime(2026, 9, 25, 11, 21, 5)
    assert res.operations[1].date_time == datetime(2026, 10, 8, 20, 31, 54)
    # Silent year repair should not alarm users with technical warnings
    assert not any("Скорректирован год" in w for w in res.warnings)


def test_transfer_classifier_handles_cash_p2p_and_keeps_erip_as_expense() -> None:
    cats = _sample_categories()
    raw_ops = [
        {
            "date_time": "2026-11-14 15:31:03",
            "amount": 100.0,
            "currency": "BYN",
            "type": "INCOME",
            "merchant": "BNB-Bank Cash",
            "operation_kind": "Пополнение наличными",
            "mcc": "6536",
        },
        {
            "date_time": "2026-11-14 15:32:06",
            "amount": -40.0,
            "currency": "BYN",
            "type": "EXPENSE",
            "merchant": "BNB-Bank Cash",
            "operation_kind": "Выдача наличных",
            "mcc": "6011",
        },
        {
            "date_time": "2026-10-29 18:42:10",
            "amount": 0.15,
            "currency": "BYN",
            "type": "INCOME",
            "merchant": "BNB-Bank P2P (perevod na kartu)",
            "operation_kind": "Поступление Р2Р перевода",
            "mcc": "6012",
        },
        {
            "date_time": "2026-11-11 22:24:11",
            "amount": -5.0,
            "currency": "BYN",
            "type": "EXPENSE",
            "merchant": "BNB-Bank Erip (mobil'naya Svyaz')",
            "operation_kind": "Списание со счета",
            "mcc": "6012",
        },
    ]

    res = validate_and_build_response(
        raw_operations=raw_ops,
        categories=cats,
        fallback_currency="BYN",
        opening_balance=0.0,
        closing_balance=55.15,
    )

    assert res.operations[0].type == OperationType.TRANSFER
    assert res.operations[0].transfer_direction == TransferDirection.INCOMING
    assert res.operations[0].suggested_category_id is None

    assert res.operations[1].type == OperationType.TRANSFER
    assert res.operations[1].transfer_direction == TransferDirection.OUTGOING
    assert res.operations[1].suggested_category_id is None

    assert res.operations[2].type == OperationType.TRANSFER
    assert res.operations[2].transfer_direction == TransferDirection.INCOMING

    assert res.operations[3].type == OperationType.EXPENSE
    assert res.operations[3].transfer_direction is None
    assert res.summary.is_balance_verified is True


def test_categorizer_is_deterministic_and_consistent_across_merchant_variants() -> None:
    cats = _sample_categories()
    assert normalize_merchant("SHOP SEM PYATNITS") == normalize_merchant("Sem Pyatnits")

    ops = [
        ParsedOperation(
            date_time=datetime(2026, 11, 17, 14, 38),
            amount=2.69,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="Sem Pyatnits",
            mcc="5921",
            suggested_category_id=12,  # ошибочно "Продукты" от LLM
        ),
        ParsedOperation(
            date_time=datetime(2026, 11, 26, 10, 59),
            amount=0.08,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="SHOP SEM PYATNITS",
            mcc="5921",
            suggested_category_id=None,
        ),
        ParsedOperation(
            date_time=datetime(2026, 10, 1, 18, 49),
            amount=7.35,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="Hello",
            mcc="7512",
            suggested_category_id=26,  # ошибочно "Другое"
        ),
        ParsedOperation(
            date_time=datetime(2026, 11, 11, 22, 24),
            amount=5.0,
            currency="BYN",
            type=OperationType.EXPENSE,
            merchant="BNB-Bank Erip (mobil'naya Svyaz')",
            mcc="6012",
            suggested_category_id=None,
        ),
    ]

    llm_calls = []

    def fake_llm_batch(groups: list[dict], _cats: list[CategoryInput]) -> dict[str, int | None]:
        llm_calls.append(groups)
        return {}

    stats = categorize_operations(ops, cats, llm_categorizer=fake_llm_batch)

    assert ops[0].suggested_category_id == 27  # Алкоголь
    assert ops[1].suggested_category_id == 27  # Алкоголь (та же категория)
    assert ops[2].suggested_category_id == 46  # Каршеринг
    assert ops[3].suggested_category_id == 25  # Услуги связи
    assert stats["categorizer_llm_calls"] == 0
    assert len(llm_calls) == 0


def test_structured_table_fast_path_parses_bnb_statement_with_homoglyphs() -> None:
    cats = _sample_categories()
    bnb_text = """
ОАО «БНБ-Банк»
Период 28.11.2025- 28.11.2026
Остаток на начало периода
0.00 ΒΥΝ
Остаток на конец периода
88.81 ΒΥΝ
Дата и время отображения по счёту | Дата и время совершения | Тип операции | Описание | Сумма в валюте операции | Сумма в валюте счёта | Остаток после операции | Город | MCC категория
28.09.2026 15:18:23 | 25.09.2026 11:19:00 | Пополнение наличными | BNB-Bank Cash | 100.00 ΒΥΝ | 100.00 ΒΥΝ | 100.00 ΒΥΝ | BLR MINSK | 6536
05.10.2026 15:44:13 | 01.10.2026 18: 49:02 | Безналичная оплата | Hello | - 7.35 ΒΥΝ | - 7.35 ΒΥΝ | 92.65 ΒΥΝ | BLR MINSK | 7512
В обработке | 26.11.2026 10:59:28 | Безналичная оплата | SHOP SEM PYATNITS | - 3.84 ΒΥΝ | - 3.84 ΒΥΝ | 88.81 ΒΥΝ | MINSK, BLR | 5921
"""
    res = parse_with_deterministic_router(bnb_text, categories=cats, fallback_currency="BYN")
    categorize_operations(res.operations, cats)

    assert res.bank_name == "ОАО «БНБ-Банк»"
    assert res.summary.is_balance_verified is True
    assert len(res.operations) == 3
    assert res.operations[0].type == OperationType.TRANSFER
    assert res.operations[0].transfer_direction == TransferDirection.INCOMING
    assert res.operations[1].date_time == datetime(2026, 10, 1, 18, 49, 2)
    assert res.operations[1].suggested_category_id == 46
    assert res.operations[2].is_pending is True
    assert res.operations[2].suggested_category_id == 27


def test_parse_cache_returns_deep_copy_for_identical_inputs() -> None:
    cache = StatementParseCache(max_entries=4, ttl_seconds=60)
    cats = _sample_categories()
    key = build_cache_key(b"pdf-bytes", "BYN", cats, "hybrid", "zero_shot", "gemini")

    res = validate_and_build_response([], cats, "BYN", bank_name="БНБ-Банк")
    cache.set(key, res, {"route": "regex_fast_path"})

    hit = cache.get(key)
    assert hit is not None
    cached_resp, cached_meta = hit
    assert cached_meta["cache_hit"] is True
    assert cached_resp.bank_name == "БНБ-Банк"

    cached_resp.bank_name = "Мутированное имя"
    hit_again = cache.get(key)
    assert hit_again is not None
    assert hit_again[0].bank_name == "БНБ-Банк"


def test_alfabank_fast_path_parses_integer_amounts_refunds_and_erip_self_transfers() -> None:
    cats = [
        *_sample_categories(),
        CategoryInput(id=50, name="Магазин", type=OperationType.EXPENSE),
        CategoryInput(id=51, name="Промтовары", type=OperationType.EXPENSE),
        CategoryInput(id=60, name="Возвраты", type=OperationType.INCOME),
    ]
    alfa_text = """
ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"
Период | 28.11.2025 28.11.2026
Баланс на начало периода | 26.08 ΒΥΝ
Баланс на конец периода | 113.99 ΒΥΝ
Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции
27.11.2026 | 20261126 MINSK Покупка товара / получение услуг WILDBERRIES | -169.12 ΒΥΝ | -169.12 BYN
26.11.2026 | ПОПОЛНЕНИЕ КАРТСЧЕТОВ ТЕРМИНАЛ 2709 0198 | 220 ΒΥΝ | 220 BYN
23.11.2026 | БУРНОС ИЛЬЯ ЮРЬЕВИЧ ЗАЧИСЛЕНИЕ СРЕД СТВ НА ТЕКУЩИЙ СЧЕТ 301430X3ZZ001 Ч ЕРЕЗ СИСТЕМУ ЕРИП 7015113685 ЗАО БА НК ВТБ | 30 BYN | 30 BYN
26.11.2026 | БУРНОС ИЛЬЯ ЮРЬЕВИЧ Перевод через А К в рамках одного ФЛэл, . сообщ. от 26.11.2026 | -30 BYN | -30 BYN
29.06.2026 | WILDBERRIES | 37.03 ΒΥΝ | 37.03 ΒΥΝ
"""
    res = parse_with_deterministic_router(alfa_text, categories=cats, fallback_currency="BYN")
    categorize_operations(res.operations, cats)

    assert res.summary.is_balance_verified is True
    assert res.summary.discrepancy == 0.0
    assert len(res.operations) == 5

    # WILDBERRIES покупка -> EXPENSE + Промтовары
    assert res.operations[0].type == OperationType.EXPENSE
    assert res.operations[0].merchant == "WILDBERRIES"
    assert res.operations[0].suggested_category_id == 51

    # Терминал -> TRANSFER INCOMING
    assert res.operations[1].type == OperationType.TRANSFER
    assert res.operations[1].transfer_direction == TransferDirection.INCOMING
    assert res.operations[1].amount == 220.0

    # Зачисление на свой текущий счёт через ЕРИП -> TRANSFER INCOMING (НЕ Возврат долга!)
    assert res.operations[2].type == OperationType.TRANSFER
    assert res.operations[2].transfer_direction == TransferDirection.INCOMING
    assert res.operations[2].suggested_category_id is None

    # Перевод через А К в рамках одного ФЛ -> TRANSFER OUTGOING
    assert res.operations[3].type == OperationType.TRANSFER
    assert res.operations[3].transfer_direction == TransferDirection.OUTGOING

    # Возврат WILDBERRIES без минуса -> INCOME + Возвраты
    assert res.operations[4].type == OperationType.INCOME
    assert res.operations[4].amount == 37.03
    assert res.operations[4].suggested_category_id == 60


def test_sberbank_preprocessor_strips_auth_codes_and_fixes_broken_amounts() -> None:
    from app.banks.normalizers import split_header_and_operation_lines

    sber_page = """Выписка по платёжному счёту
СБЕР
ДАТА ОПЕРАЦИИ (МСК) | КАТЕГОРИЯ | СУММА В ВАЛЮТЕ СЧЁТА | ОСТАТОК СРЕДСТВ
15:37 | Прочие расходы | 102,00 | 2 482,24
361121 | Kopirka SANKT-PETERBU RUS. Операция по карте ****3258 | |
03.01.2026 | 19:56 765350 | Оплата по QR-коду СБП Kuchenland Home | 019,00 5 | 4 851,94
"""
    _, _, op_lines = split_header_and_operation_lines([sber_page])

    assert len(op_lines) == 2
    assert "361121" not in op_lines[0]
    assert "Kopirka" in op_lines[0]
    assert "102,00" in op_lines[0]
    assert "765350" not in op_lines[1]
    assert "5 019,00" in op_lines[1]
