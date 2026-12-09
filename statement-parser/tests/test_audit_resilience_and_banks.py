import threading
import time
from datetime import date
from unittest.mock import MagicMock, patch

from openai import InternalServerError

from app.banks.detector import BANK_REVOLUT, BANK_SBER, detect_bank_and_currency
from app.banks.moneyflow_csv import parse_money_flow_csv_with_quality
from app.banks.normalizers import preprocess_sberbank_lines
from app.banks.registry import parse_deterministic
from app.domain.models import PageContent
from app.enrichment.categorizer import categorize_operations, merchant_category_cache
from app.ingestion.document_extractor import ExtractedDocument
from app.llm.chunker import chunk_lines, deduplicate_boundary_operations
from app.llm.extractor import LLMStatementParser
from app.llm.prompts import build_extraction_prompt
from app.llm.resilience import AIMDConcurrencyLimiter, reset_all_resilience_state
from app.llm.schemas import (
    RawFullStatementExtraction,
    RawOperationItem,
    RawStatementHeader,
)
from app.orchestration.cache import statement_cache
from app.orchestration.pipeline import parse_statement_bytes
from app.privacy.pii_masker import mask_pii
from app.schemas import CategoryInput, OperationType, ParsedOperation, TransferDirection


def _sample_cats() -> list[CategoryInput]:
    return [
        CategoryInput(id=1, name="Без категории", type=OperationType.EXPENSE),
        CategoryInput(id=2, name="Без категории", type=OperationType.INCOME),
        CategoryInput(id=12, name="Продукты питания", type=OperationType.EXPENSE),
        CategoryInput(id=43, name="Рестораны", type=OperationType.EXPENSE),
        CategoryInput(id=46, name="Каршеринг", type=OperationType.EXPENSE),
        CategoryInput(id=95, name="Сервисы и подписки", type=OperationType.EXPENSE),
    ]


def test_sberbank_inline_summary_line2_merge_and_timezone() -> None:
    text = (
        "ПАО Сбербанк\n"
        "Выписка по платёжному счёту\n"
        "Валюта Российский рубль\n"
        "Остаток на 01.12.2026 1 000,00 | Пополнение 500,00 | Списание 200,00 | Остаток на 08.12.2026 1 350,00\n"
        "Расшифровка операций\n"
        "07.12.2026 21:40 Супермаркеты 200,00 800,00\n"
        "07.12.2026 219917 PEREKRESTOK MOSCOW RUS. Операция по карте ****4896\n"
        "07.12.2026 19:56 Перевод на карту +500,00 1 300,00\n"
        "07.12.2026 544364 Перевод от И. Иван Иванович. Операция по счету ****8491\n"
    )
    resp, quality = parse_deterministic(text, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.bank_name == BANK_SBER
    assert resp.currency == "RUB"
    assert resp.statement_timezone == "Europe/Moscow"
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True
    assert len(resp.operations) == 2

    # Verify Line 2 with date + 6-digit auth stays merged with Line 1 for LLM chunking
    merged = preprocess_sberbank_lines(
        [
            "07.12.2026 21:40 Супермаркеты 200,00 800,00",
            "07.12.2026 219917 PEREKRESTOK MOSCOW RUS. Операция по карте ****4896",
        ]
    )
    assert len(merged) == 1
    assert "PEREKRESTOK" in merged[0]

    chunks = chunk_lines(
        [
            "07.12.2026 21:40 Супермаркеты 200,00 800,00",
            "07.12.2026 219917 PEREKRESTOK MOSCOW RUS.",
            "07.12.2026 19:56 Перевод на карту +500,00 1 300,00",
            "07.12.2026 544364 Перевод от И. Иван Иванович.",
        ],
        chunk_size=1,
        max_chunk_chars=2000,
    )
    assert len(chunks) == 2
    assert len(chunks[0]) == 2
    assert len(chunks[1]) == 2


def test_revolut_english_eur_statement_prefix_symbols_fx_fees_and_no_pln_misclassification() -> None:
    text = (
        "Revolut Bank UAB\n"
        "EUR Statement\n"
        "Generated on 01 Aug 2026\n"
        "Balance summary\n"
        "Product | Opening balance | Money out | Money in | Closing balance\n"
        "Account (Current Account) | €100.00 | €25.50 | €50.00 | €124.50\n"
        "Account transactions from 1 Jul 2026 to 31 Jul 2026\n"
        "Date | Description | Money out | Money in | Balance\n"
        "5 Jul 2026 | Top-up by *1234 | | €50.00 | €150.00\n"
        "10 Jul 2026 | Zabka Warsaw | €10.50 | | €139.50\n"
        " | Revolut rate €1.00 = PLN 4.30 | PLN 45.15 | | \n"
        " | Fee: €0.10 | €10.40 | | \n"
        "12 Jul 2026 | Exchange to PLN | €15.00 | | €124.50\n"
        " | Revolut rate €1.00 = PLN 4.32 | PLN 64.80 | | \n"
        "Reverted\n"
        "15 Jul 2026 | Declined Merchant | €99.00 | | \n"
    )
    bank, cur = detect_bank_and_currency(text, fallback_currency="BYN")
    assert bank == BANK_REVOLUT
    assert cur == "EUR"

    resp, quality = parse_deterministic(text, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.currency == "EUR"
    assert resp.summary.opening_balance == 100.0
    assert resp.summary.closing_balance == 124.5
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True
    assert len(resp.operations) == 3

    topup, zabka, fx = resp.operations
    assert topup.type == OperationType.TRANSFER
    assert topup.transfer_direction == TransferDirection.INCOMING
    assert topup.amount == 50.0
    assert topup.has_time is False

    assert zabka.type == OperationType.EXPENSE
    assert zabka.merchant == "Zabka Warsaw"
    assert zabka.amount == 10.5
    assert zabka.original_amount == 45.15
    assert zabka.original_currency == "PLN"
    assert zabka.note == "Fee: €0.10"

    assert fx.type == OperationType.TRANSFER
    assert fx.transfer_direction == TransferDirection.OUTGOING
    assert fx.amount == 15.0
    assert fx.original_amount == 64.8
    assert fx.original_currency == "PLN"


def test_revolut_polish_pln_statement_and_running_balance_sign_proof() -> None:
    text = (
        "Revolut Bank UAB\n"
        "Wyciąg dla PLN\n"
        "Podsumowanie salda\n"
        "Produkt | Saldo początkowe | Wypływy | Wpływy | Saldo końcowe\n"
        "Konto (bieżące) | 200,00 zł | 39,90 zł | 100,00 zł | 260,10 zł\n"
        "Transakcje na koncie od 1 lipca 2026 r. do 31 lipca 2026 r.\n"
        "Data | Opis | Wypływy | Wpływy | Saldo\n"
        "10 lip 2026 | Żabka | 39,90 zł | | 160,10 zł\n"
        " | Opłata: 0,50 zł | | | \n"
        "12 lip 2026 | Przelew od JAN KOWALSKI | | 100,00 zł | 260,10 zł\n"
    )
    resp, quality = parse_deterministic(text, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.bank_name == BANK_REVOLUT
    assert resp.currency == "PLN"
    assert resp.summary.opening_balance == 200.0
    assert resp.summary.closing_balance == 260.1
    assert resp.summary.is_balance_verified is True
    assert quality.running_balance_verified is True
    assert quality.accepted_for_fast_path is True
    assert len(resp.operations) == 2
    assert resp.operations[0].date_time.date() == date(2026, 7, 10)
    assert resp.operations[0].type == OperationType.EXPENSE
    assert resp.operations[1].type == OperationType.TRANSFER
    assert resp.operations[1].transfer_direction == TransferDirection.INCOMING


def test_revolut_csv_export_parses_deterministically() -> None:
    csv_text = (
        "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n"
        "TOPUP,Current,2026-07-01 10:00:00,2026-07-01 10:00:01,Apple Pay Top-Up,100.00,0.00,EUR,COMPLETED,100.00\n"
        "CARD_PAYMENT,Current,2026-07-02 12:30:00,2026-07-03 08:00:00,Lidl,-24.50,0.00,EUR,COMPLETED,75.50\n"
        "CARD_PAYMENT,Current,2026-07-04 12:30:00,,Failed Shop,-10.00,0.00,EUR,REVERTED,75.50\n"
    )
    resp, quality = parse_money_flow_csv_with_quality(csv_text, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.bank_name == "Revolut Bank UAB"
    assert resp.currency == "EUR"
    assert len(resp.operations) == 2
    assert resp.operations[0].type == OperationType.TRANSFER
    assert resp.operations[0].transfer_direction == TransferDirection.INCOMING
    assert resp.operations[1].type == OperationType.EXPENSE
    assert resp.operations[1].amount == 24.5
    assert quality.running_balance_verified is True


def test_503_circuit_breaker_prevents_partial_llm_overwrite_and_never_leaks_raw_errors() -> None:
    reset_all_resilience_state()
    statement_cache.clear()

    # Statement with a balance discrepancy and no running balances so Tier 0 escalates to Tier 1 LLM
    alfa_text = (
        'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
        "Баланс на начало периода | 1000.00 BYN\n"
        "Баланс на конец периода | 500.00 BYN\n"
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "07.12.2026 | 20261207 MINSK Покупка Green | -100.00 BYN | -100.00 BYN\n"
        "06.12.2026 | 20261206 MINSK Покупка Euroopt | -150.00 BYN | -150.00 BYN\n"
        "05.12.2026 | 20261205 MINSK Покупка Korona | -50.00 BYN | -50.00 BYN\n"
    )
    extracted = ExtractedDocument(
        pages=[alfa_text],
        used_ocr=False,
        page_count=1,
        file_kind="pdf",
        page_contents=[PageContent(page_index=0, text=alfa_text, is_scanned=False)],
    )

    primary = LLMStatementParser(
        base_url="http://primary.local/v1", api_key="k", model="primary-m", max_retries=1
    )
    primary.is_local_ollama = True  # Force chunk_size=1 deterministic multi-chunk behavior
    mock_resp = MagicMock()
    mock_resp.status_code = 503
    mock_resp.headers = {}
    err_503 = InternalServerError("Error code: 503 - model overloaded", response=mock_resp, body=None)

    # Simulate chunk 0 succeeding (1 op, no balances) and chunk 1 + 2 failing with 503
    partial_ok = RawFullStatementExtraction(
        header=RawStatementHeader(bank_name="ЗАО «Альфа-Банк»", currency="BYN"),
        operations=[RawOperationItem(date_time="2026-12-07", amount=100.0, currency="BYN", type="EXPENSE", merchant="Green")],
    )
    call_count = 0

    def fake_parse(*_args, **_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            choice = MagicMock()
            choice.message.parsed = partial_ok
            comp = MagicMock()
            comp.choices = [choice]
            return comp
        raise err_503

    with (
        patch("app.orchestration.pipeline.extract_document", return_value=extracted),
        patch.object(primary.client.chat.completions, "parse", side_effect=fake_parse),
    ):
        resp, meta = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 sber-503-test",
            filename="alfa.pdf",
            categories=_sample_cats(),
            account_currency="BYN",
            mode="hybrid",
            chunk_size=1,
            llm_parser=primary,
            use_cache=False,
        )

    # Completeness-weighted selection MUST prefer complete Tier 0 rescue (3 ops) over 1/3 partial LLM (1 op)!
    assert len(resp.operations) == 3
    assert resp.parse_route == "regex_fallback_on_llm_error"
    assert meta["tier"] == 3
    assert resp.diagnostics is not None
    assert resp.diagnostics.degraded is True
    assert any("InternalServerError" in e for e in resp.diagnostics.internal_errors)

    # Strict UX contract: ZERO raw exceptions, HTTP codes, or chunk indices in user warnings/notices!
    joined_user_text = " ".join(resp.warnings + [n.message for n in resp.notices])
    for forbidden in ("503", "InternalServerError", "Чанк", "LLM", "детерминированный", "Tesseract"):
        assert forbidden not in joined_user_text


def test_tier2_failover_succeeds_when_tier1_circuit_is_open() -> None:
    reset_all_resilience_state()
    statement_cache.clear()

    unknown_text = "Unknown Local Bank\nDate | Desc | Amount\n10.12.2026 | Mystery Store | -25.00 EUR\n"
    extracted = ExtractedDocument(
        pages=[unknown_text],
        used_ocr=False,
        page_count=1,
        file_kind="pdf",
        page_contents=[PageContent(page_index=0, text=unknown_text, is_scanned=False)],
    )

    primary = LLMStatementParser(base_url="http://tier1.local/v1", api_key="k", model="tier1-m", max_retries=1)
    primary.breaker.record_transient_failure(trip_immediately=True)
    assert primary.is_circuit_open is True

    fallback = LLMStatementParser(base_url="http://tier2.local/v1", api_key="k", model="tier2-m", max_retries=1)
    t2_ok = RawFullStatementExtraction(
        header=RawStatementHeader(bank_name="Unknown Local Bank", currency="EUR", opening_balance=100.0, closing_balance=75.0),
        operations=[RawOperationItem(date_time="2026-12-10", amount=25.0, currency="EUR", type="EXPENSE", merchant="Mystery Store")],
    )
    choice = MagicMock()
    choice.message.parsed = t2_ok
    comp = MagicMock()
    comp.choices = [choice]

    with (
        patch("app.orchestration.pipeline.extract_document", return_value=extracted),
        patch.object(primary.client.chat.completions, "parse") as mock_t1,
        patch.object(fallback.client.chat.completions, "parse", return_value=comp) as mock_t2,
    ):
        resp, meta = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 tier2-failover",
            filename="unknown.pdf",
            categories=[],
            account_currency="EUR",
            mode="hybrid",
            llm_parser=primary,
            fallback_llm_parser=fallback,
            use_cache=False,
        )

    assert mock_t1.call_count == 0
    assert mock_t2.call_count == 1
    assert meta["route"] == "llm_fallback_model"
    assert meta["tier"] == 2
    assert len(resp.operations) == 1
    assert resp.operations[0].amount == 25.0


def test_alfa_embedded_date_keeps_has_time_false() -> None:
    text = (
        'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | 20261126 MINSK Покупка товара / получение услуг WILDBERRIES | -50.00 BYN | -50.00 BYN\n"
    )
    resp, _ = parse_deterministic(text, categories=[], fallback_currency="BYN")
    assert len(resp.operations) == 1
    assert resp.operations[0].date_time.date() == date(2026, 11, 26)
    assert resp.operations[0].has_time is False


def test_adjacent_only_boundary_dedup_preserves_non_adjacent_identical_purchases() -> None:
    op = {"date_time": "2026-11-10", "amount": 2.5, "currency": "EUR", "type": "EXPENSE", "merchant": "Metro"}
    other = {"date_time": "2026-11-10", "amount": 10.0, "currency": "EUR", "type": "EXPENSE", "merchant": "Cafe"}
    # Adjacent boundary duplicate (tail of chunk 0 == head of chunk 1) is dropped,
    # but identical transaction in chunk 2 (non-adjacent to chunk 0) is preserved!
    deduped = deduplicate_boundary_operations([(0, op), (1, op), (1, other), (2, op)])
    assert len(deduped) == 3


def test_categorizer_precision_cache_and_english_prompts() -> None:
    merchant_category_cache.clear()
    cats = _sample_cats()
    # "HelloFresh" must NOT collide with "hello" carsharing!
    op_hellofresh = ParsedOperation(
        date_time="2026-11-10T12:00:00",
        amount=45.0,
        currency="EUR",
        type=OperationType.EXPENSE,
        merchant="HelloFresh",
    )
    op_hello_car = ParsedOperation(
        date_time="2026-11-10T12:00:00",
        amount=7.0,
        currency="BYN",
        type=OperationType.EXPENSE,
        merchant="Hello",
    )
    llm_calls = 0

    def fake_cat(groups: list[dict], _cats: list[CategoryInput]) -> dict[str, int | None]:
        nonlocal llm_calls
        llm_calls += 1
        return {g["group_key"]: 12 for g in groups}

    categorize_operations([op_hellofresh, op_hello_car], cats, llm_categorizer=fake_cat)
    assert op_hello_car.suggested_category_id == 46  # Carsharing
    assert op_hellofresh.suggested_category_id == 12  # Resolved via LLM, not false-matched to carsharing
    assert llm_calls == 1

    # Second run for HelloFresh hits merchant LRU cache (0 LLM calls!)
    op_hellofresh_2 = ParsedOperation(
        date_time="2026-11-12T12:00:00",
        amount=49.0,
        currency="EUR",
        type=OperationType.EXPENSE,
        merchant="HelloFresh",
    )
    stats2 = categorize_operations([op_hellofresh_2], cats, llm_categorizer=fake_cat)
    assert op_hellofresh_2.suggested_category_id == 12
    assert stats2["merchant_cache_hits"] == 1
    assert stats2["categorizer_llm_calls"] == 0

    # Verify extraction prompt is English-first and omits category dump
    prompt = build_extraction_prompt("zero_shot")
    assert "Extract EVERY non-zero" in prompt
    assert "EXPENSE=[" not in prompt


def test_aimd_limiter_and_universal_pii_masking() -> None:
    limiter = AIMDConcurrencyLimiter(max_concurrency=4, recovery_successes=2)
    assert limiter.current_limit == 4
    limiter.on_overload()
    assert limiter.current_limit == 2
    limiter.on_overload()
    assert limiter.current_limit == 1
    limiter.on_success()
    limiter.on_success()
    assert limiter.current_limit == 2

    masked = mask_pii(
        "Account holder: Jan Kowalski\n"
        "IBAN: LT603250098765432109\n"
        "Contact: jan@example.com +48 512 345 678\n"
    )
    assert "[CLIENT_NAME]" in masked.masked_text
    assert "[IBAN]" in masked.masked_text
    assert "[EMAIL]" in masked.masked_text
    assert "[PHONE]" in masked.masked_text
    assert "LT603250098765432109" not in masked.masked_text


def test_sberbank_2column_page1_box_and_split_amount_line_parsed_deterministically() -> None:
    import pymupdf

    from app.ingestion.document_extractor import extract_document

    # Build a real PDF mimicking Sberbank Page 1: left bordered account box + right summary at same Y
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((40, 40), "900 www.sberbank.ru")
    page.insert_text((40, 65), "SBERBANK STATEMENT")
    # Left bordered box (detected by pdfplumber as a partial-width table)
    box = pymupdf.Rect(40, 100, 310, 220)
    page.draw_rect(box)
    page.draw_line((40, 140), (310, 140))
    page.draw_line((160, 100), (160, 220))
    page.insert_text((48, 125), "Account")
    page.insert_text((170, 125), "40820 810 5 5517 1498491")
    page.insert_text((48, 170), "Currency")
    page.insert_text((170, 170), "RUB")
    # Right side-by-side summary at exact same Y=[100..220]
    page.insert_text((340, 125), "Opening balance 2173.70 RUB")
    page.insert_text((340, 155), "Closing balance 3138.84 RUB")
    pdf_bytes = doc.tobytes()
    doc.close()

    extracted = extract_document(pdf_bytes, "sber_2col.pdf", include_ocr_text=False, render_images=False)
    assert "Opening balance 2173.70 RUB" in extracted.full_text
    assert "Closing balance 3138.84 RUB" in extracted.full_text

    # Also test Sberbank rows with split Line 1 (date+category on one line, amounts on next) + G. SANKT-PETE city
    split_sber = (
        "ПАО Сбербанк\n"
        "Выписка по платёжному счёту\n"
        "Валюта Российский рубль\n"
        "Номер счёта 40820 810 5 5517 1498491 Остаток на 28.11.2025 2 173,70\n"
        "Карты МИР Пополнение 1 000,00\n"
        "3258 Списание 500,00\n"
        "МИР 8022 Остаток на 28.11.2026 2 673,70\n"
        "Расшифровка операций\n"
        "08.05.2026 09:02 Транспорт\n"
        "500,00 1 789,77\n"
        "10.05.2026 045613 Moskovskaya-1 N 2033 G. SANKT-PETE RUS. Операция по\n"
        "карте ****3258\n"
        "08.05.2026 17:45 Перевод на карту +1 000,00 2 673,70\n"
        "08.05.2026 845984 Перевод от Б. Юрий Викторович. Операция по счету\n"
        "****8491\n"
    )
    resp, q = parse_deterministic(split_sber, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.bank_name == BANK_SBER
    assert resp.currency == "RUB"
    assert resp.summary.opening_balance == 2173.7
    assert resp.summary.closing_balance == 2673.7
    assert resp.summary.is_balance_verified is True
    assert q.accepted_for_fast_path is True
    assert len(resp.operations) == 2
    assert resp.operations[0].merchant == "Moskovskaya-1 N 2033"
    assert resp.operations[0].city == "SANKT-PETE"
    assert resp.operations[1].type == OperationType.TRANSFER
    assert resp.operations[1].transfer_direction == TransferDirection.INCOMING


def test_single_flight_coalesces_concurrent_identical_uploads() -> None:
    statement_cache.clear()
    csv_bytes = (
        b"Date,Description,Amount,Currency\n"
        b"2026-07-01,Lidl,-12.50,EUR\n"
    )

    started = threading.Event()
    release = threading.Event()
    exec_count = 0

    from app.orchestration import pipeline as pipe_mod

    orig_extract = pipe_mod.extract_document

    def slow_extract(*args, **kwargs):
        nonlocal exec_count
        exec_count += 1
        started.set()
        release.wait(timeout=3.0)
        return orig_extract(*args, **kwargs)

    results: list[tuple] = []

    def worker():
        res = parse_statement_bytes(csv_bytes, "revolut.csv", categories=[], account_currency="EUR", use_cache=True)
        results.append(res)

    with patch.object(pipe_mod, "extract_document", side_effect=slow_extract):
        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        assert started.wait(timeout=2.0)
        t2.start()
        time.sleep(0.1)
        release.set()
        t1.join(timeout=5.0)
        t2.join(timeout=5.0)

    assert len(results) == 2
    assert exec_count == 1
    assert len(results[0][0].operations) == 1
    assert len(results[1][0].operations) == 1


def test_digital_pdf_clamps_out_of_bounds_table_bbox_without_crashing() -> None:
    """Regression test for Alfa-Bank PDFs whose table.bbox slightly exceeds page.bbox (e.g., top=-1.045)."""
    from app.ingestion.digital_pdf import extract_digital_page

    page_bbox = (0.0, 0.0, 612.0, 792.0)

    class FakeCroppedPage:
        def __init__(self, bbox: tuple[float, float, float, float]) -> None:
            self.bbox = bbox

        def extract_words(self, **_kwargs):
            return []

        def extract_text(self, **_kwargs) -> str:
            return ""

    class FakeTable:
        bbox = (42.375, -1.044999999999959, 560.0, 795.25)

        def extract(self):
            return [
                ["Дата", "Примечание", "Сумма"],
                ["01.12.2026", "Покупка товара", "-10.00 BYN"],
            ]

    class FakePage:
        bbox = page_bbox
        width = 612.0
        height = 792.0

        def __init__(self) -> None:
            self.crop_calls: list[tuple[float, float, float, float]] = []

        def find_tables(self):
            return [FakeTable()]

        def crop(self, bbox):
            x0, top, x1, bottom = bbox
            px0, ptop, px1, pbottom = self.bbox
            if x0 < px0 or top < ptop or x1 > px1 or bottom > pbottom:
                raise ValueError(f"Bounding box {bbox} is not fully within parent page bounding box {self.bbox}")
            self.crop_calls.append(bbox)
            return FakeCroppedPage(bbox)

    page = FakePage()
    text = extract_digital_page(page)  # type: ignore[arg-type]
    assert "01.12.2026 | Покупка товара | -10.00 BYN" in text
    assert page.crop_calls
    for x0, top, x1, bottom in page.crop_calls:
        assert 0.0 <= x0 < x1 <= 612.0
        assert 0.0 <= top < bottom <= 792.0


def test_main_does_not_leak_internal_value_error_as_http_400() -> None:
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app)
    with patch("app.main.parse_statement_bytes", side_effect=ValueError("Bounding box (0, -1.045) invalid")):
        resp = client.post(
            "/api/v1/parse/statement",
            files={"file": ("alfa.pdf", b"%PDF-1.7 dummy", "application/pdf")},
            data={"account_currency": "BYN", "categories_json": "[]"},
        )
    assert resp.status_code == 500
    assert "Bounding box" not in resp.text


def test_revolut_uber_pending_domain_does_not_mark_subsequent_rows_pending_and_extracts_continuation_fx() -> None:
    text = (
        "Выписка для PLN\n"
        "Revolut Bank UAB\n"
        "Сведения о балансе\n"
        "Продукт | Начальный баланс | Списания | Пополнения | Конечный баланс\n"
        "Счет (текущий счет) | 250,01 PLN | 40,30 PLN | 415,91 PLN | 625,62 PLN\n"
        "Операции по счету с 1 июля 2023г. по 7 августа 2023г.\n"
        "Дата | Описание | Списания | Пополнения | Остаток средств\n"
        "1 июл. 2023г. | Uber | 12,83 PLN | | 237,18 PLN\n"
        "| Получатель: Ubr* Pending.uber.com, Amsterdam | | |\n"
        "1 июл. 2023г. | Żabka | 27,47 PLN | | 209,71 PLN\n"
        "| Получатель: Zabka Z9046 K.1, Warszawa | | |\n"
        "7 авг. 2023г. | Agt Cy | | 415,91 PLN | 625,62 PLN\n"
        "| | | 10 165,00 RUB |\n"
        "| Отправитель: Agt Cy, Larnaca | | |\n"
    )
    resp, q = parse_deterministic(text, categories=_sample_cats(), fallback_currency="BYN")
    assert resp.bank_name == BANK_REVOLUT
    assert resp.currency == "PLN"
    assert resp.summary.is_balance_verified is True
    assert q.accepted_for_fast_path is True
    assert len(resp.operations) == 3

    uber, zabka, agt = resp.operations
    assert uber.is_pending is False
    assert uber.city == "Amsterdam"
    assert zabka.is_pending is False
    assert zabka.merchant == "Żabka"
    assert zabka.city == "Warszawa"
    assert agt.is_pending is False
    assert agt.type == OperationType.INCOME
    assert agt.original_amount == 10165.0
    assert agt.original_currency == "RUB"
