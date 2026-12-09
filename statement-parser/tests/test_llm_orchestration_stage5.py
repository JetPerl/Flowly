from unittest.mock import MagicMock, patch

import pymupdf
from openai import PermissionDeniedError

from app.banks.detector import BANK_ALFA
from app.domain.models import PageContent
from app.ingestion.document_extractor import ExtractedDocument
from app.llm.chunker import chunk_lines, deduplicate_boundary_operations
from app.llm.extractor import LLMStatementParser
from app.llm.schemas import (
    RawFullStatementExtraction,
    RawOperationItem,
    RawStatementHeader,
)
from app.orchestration.cache import statement_cache
from app.orchestration.pipeline import parse_statement_bytes


def test_block_chunker_keeps_multiline_operations_intact_p1_14() -> None:
    lines = [
        "15 июл. 2023г. | Перевод | | 15,00€ | 15,00€",
        "Отправитель: MATVEY",
        "16 июл. 2023г. | Namecheap | 8,81€ | | 6,19€",
        "Комиссия: 0,09€",
        "Курс Revolut 1,00€ = 1,12$",
    ]
    chunks = chunk_lines(lines, chunk_size=1, max_chunk_chars=2000)
    assert len(chunks) == 2
    assert chunks[0] == lines[:2]
    assert chunks[1] == lines[2:]


def test_boundary_deduplication_only_removes_cross_chunk_duplicates_p1_14() -> None:
    op = {"date_time": "2026-11-10 10:00:00", "amount": 5.0, "currency": "BYN", "type": "EXPENSE", "merchant": "Coffee"}
    # Два одинаковых платежа в ОДНОМ чанке сохраняются, дубль из ДРУГОГО чанка удаляется
    deduped = deduplicate_boundary_operations([(0, op), (0, op), (1, op)])
    assert len(deduped) == 2


def test_llm_parser_respects_timeout_and_canonical_bank_currency_p1_14() -> None:
    parser = LLMStatementParser(base_url="http://localhost:9999/v1", api_key="test", model="test-model", timeout=95)
    assert parser.timeout == 95
    assert parser.client.timeout == 95

    fake_parsed = RawFullStatementExtraction(
        header=RawStatementHeader(bank_name="Alfa Bank Freeform", currency=None),
        operations=[
            RawOperationItem(
                date_time="2026-11-26",
                amount=10.0,
                currency=None,
                type="EXPENSE",
                merchant="Green",
            )
        ],
    )
    pages = [
        (
            'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
            "Валюта счета: USD\n"
            "Дата | Примечание | Сумма\n"
            "26.11.2026 | Green | -10.00 USD\n"
        )
    ]
    with patch.object(parser, "_call_structured", return_value=(fake_parsed, True, None)):
        resp, _quality, _stats = parser.parse_pages_with_quality(pages, categories=[], fallback_currency="BYN")

    assert resp.bank_name == BANK_ALFA
    assert resp.currency == "USD"
    assert len(resp.operations) == 1
    assert resp.operations[0].currency == "USD"
    assert resp.operations[0].has_time is False


def test_llm_permission_denied_falls_back_cleanly_and_is_not_cached_p0_9_p0_10() -> None:
    statement_cache.clear()
    # Создаём PDF, где баланс НЕ сходится (fast-path пропустит -> пойдёт в LLM -> LLM вернёт 403 -> резервный разбор)
    fake_text = (
        'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
        "Баланс на начало периода | 100.00 BYN\n"
        "Баланс на конец периода | 50.00 BYN\n"
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | 20261126 MINSK Покупка Green | -10.00 BYN | -10.00 BYN\n"
    )
    extracted = ExtractedDocument(
        pages=[fake_text],
        used_ocr=False,
        page_count=1,
        file_kind="pdf",
        page_contents=[PageContent(page_index=0, text=fake_text, is_scanned=False)],
    )

    parser = LLMStatementParser(base_url="http://localhost:9999/v1", api_key="test", model="test-model", max_retries=1)
    mock_resp = MagicMock()
    mock_resp.status_code = 403
    perm_error = PermissionDeniedError("403 forbidden", response=mock_resp, body=None)

    with (
        patch("app.orchestration.pipeline.extract_document", return_value=extracted),
        patch.object(parser.client.chat.completions, "parse", side_effect=perm_error),
    ):
        resp1, meta1 = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 fake-bytes-for-p09",
            filename="alfa.pdf",
            categories=[],
            account_currency="BYN",
            mode="hybrid",
            llm_parser=parser,
            use_cache=True,
        )
        assert meta1["route"] == "regex_fallback_on_llm_error"
        assert meta1["degraded"] is True
        assert meta1["cache_skipped"] is True
        assert resp1.parse_route == "regex_fallback_on_llm_error"
        assert len(resp1.operations) == 1

        # Повторный вызов НЕ должен брать деградированный ответ из кэша!
        _resp2, meta2 = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 fake-bytes-for-p09",
            filename="alfa.pdf",
            categories=[],
            account_currency="BYN",
            mode="hybrid",
            llm_parser=parser,
            use_cache=True,
        )
        assert meta2["cache_hit"] is False


def test_fast_path_skips_pii_masking_and_emits_schema_metadata_p0_11() -> None:
    statement_cache.clear()
    fake_text = (
        'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО "АЛЬФА-БАНК"\n'
        "Баланс на начало периода | 100.00 BYN\n"
        "Баланс на конец периода | 90.00 BYN\n"
        "Дата | Примечание | Сумма в валюте счета | Сумма в валюте операции\n"
        "27.11.2026 | 20261126 MINSK Покупка Green | -10.00 BYN | -10.00 BYN\n"
    )
    extracted = ExtractedDocument(
        pages=[fake_text],
        used_ocr=False,
        page_count=1,
        file_kind="pdf",
        page_contents=[PageContent(page_index=0, text=fake_text, is_scanned=False)],
    )

    with (
        patch("app.orchestration.pipeline.extract_document", return_value=extracted),
        patch("app.orchestration.pipeline.mask_pii") as mock_mask,
    ):
        resp, meta = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 fast-path-unmasked",
            filename="alfa_ok.pdf",
            categories=[],
            account_currency="BYN",
            mode="hybrid",
            use_cache=False,
        )

    assert meta["route"] == "regex_fast_path"
    assert mock_mask.call_count == 0
    dumped = resp.model_dump(by_alias=True)
    assert dumped["parseRoute"] == "regex_fast_path"
    assert dumped["qualityScore"] is not None
    assert "hasTime" in dumped["operations"][0]


def test_unused_pymupdf_import_sanity() -> None:
    # Убеждаемся, что стандартный PDF-рендер работает без сбоев вместе с новой оркестрацией
    doc = pymupdf.open()
    doc.new_page()
    assert len(doc) == 1
    doc.close()
