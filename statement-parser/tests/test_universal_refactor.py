import io
import time
from datetime import date, datetime
from decimal import Decimal
from unittest.mock import MagicMock, patch

import jwt
import pymupdf
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from openpyxl import Workbook
from PIL import Image

from app.banks.csv_parser import parse_tabular_csv
from app.banks.detector import detect_bank_and_currency, detect_statement_timezone
from app.banks.normalizers import (
    SBER_AUTH_CODE_RE,
    repair_sber_broken_thousands,
    split_header_and_operation_lines,
)
from app.banks.registry import parse_deterministic
from app.core.auth import reset_jwks_cache
from app.core.config import settings
from app.core.currency import is_valid_iso_currency, normalize_currency
from app.core.dates import has_textual_date, parse_flexible_datetime_with_precision
from app.core.money import extract_symbol_amounts, parse_amount
from app.domain.models import PageContent, RawTxn, SignSource
from app.enrichment.categorizer import categorize_operations, merchant_category_cache
from app.ingestion.document_extractor import (
    ExtractedDocument,
    StatementValidationError,
    extract_document,
)
from app.llm.extractor import LLMStatementParser
from app.llm.resilience import (
    CircuitBreaker,
    get_concurrency_limiter,
    reset_all_resilience_state,
)
from app.llm.schemas import (
    RawFullStatementExtraction,
    RawOperationItem,
    RawStatementHeader,
)
from app.main import app
from app.normalization.normalizer import normalize_and_validate
from app.normalization.transfer_classifier import classify_transfer
from app.orchestration.cache import statement_cache
from app.orchestration.pipeline import parse_statement_bytes
from app.privacy.pii_masker import mask_pii
from app.privacy.visual_pii import _redact_grouped_lines
from app.schemas import CategoryInput, OperationType, ParsedOperation, TransferDirection
from app.validation.quality import verify_running_balance_chain


def _sample_cats() -> list[CategoryInput]:
    return [
        CategoryInput(id=1, name="Одежда", type=OperationType.EXPENSE),
        CategoryInput(id=2, name="Рестораны", type=OperationType.EXPENSE),
        CategoryInput(id=3, name="Аптека", type=OperationType.EXPENSE),
        CategoryInput(id=4, name="Услуги связи", type=OperationType.EXPENSE),
        CategoryInput(id=5, name="Коммунальные платежи", type=OperationType.EXPENSE),
        CategoryInput(id=6, name="Продукты питания", type=OperationType.EXPENSE),
    ]


# --- 1. Core Primitives (Money, Currency, Dates) ---


def test_money_word_boundaries_unicode_minus_drcr_and_swiss_apostrophe() -> None:
    # No false currency matches from word endings (PASTRY -> TRY, BAGEL -> GEL, FRAUD -> AUD)
    for text in ("PASTRY 12.50", "BAGEL 8.90", "COUNTRY 15.00", "PATRON 20.00", "FRAUD 100.00"):
        amts = extract_symbol_amounts(text)
        assert len(amts) == 1
        assert amts[0].currency is None

    # Legitimate prefix/suffix currencies still work
    assert extract_symbol_amounts("PLN 43.00")[0].currency == "PLN"
    assert extract_symbol_amounts("€10.50")[0].currency == "EUR"
    assert extract_symbol_amounts("19,90 zł")[0].currency == "PLN"

    # Unicode minus, DR/CR, and Swiss apostrophe thousand separators
    assert parse_amount("1'234.56") == Decimal("1234.56")
    assert parse_amount("100.00 DR") == Decimal("-100.00")
    assert parse_amount("250.50 CR") == Decimal("250.50")
    assert parse_amount("1.234", dot_thousands=True) == Decimal(1234)

    # Unicode minus in deterministic parser preserves EXPENSE sign
    text = (
        "Some Global Bank\n"
        "Opening balance: 100.00 EUR\n"
        "Closing balance: 85.00 EUR\n"
        "Date | Description | Amount\n"
        "10.12.2026 | Coffee Shop | \u221215.00 EUR\n"
    )
    resp, quality = parse_deterministic(text, categories=[], fallback_currency="EUR")
    assert len(resp.operations) == 1
    assert resp.operations[0].type == OperationType.EXPENSE
    assert resp.operations[0].amount == 15.0
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True


def test_currency_validation_rejects_garbage() -> None:
    assert normalize_currency("YES", "BYN") == "BYN"
    assert normalize_currency(None, "12345") == "BYN"
    assert is_valid_iso_currency("USD") is True
    assert is_valid_iso_currency("CHF") is True
    assert is_valid_iso_currency("INR") is True
    assert is_valid_iso_currency("YES") is False
    assert is_valid_iso_currency("123") is False


def test_textual_dates_have_no_false_positives_and_support_us_and_2digit_years() -> None:
    for non_date in ("SHOP 3 МАРКЕТ", "15 Decathlon", "5 Market St", "Market 15", "Nova 3", "10 Marks & Spencer"):
        assert has_textual_date(non_date) is False

    assert has_textual_date("15 июл. 2026г.") is True
    assert has_textual_date("10 lip 2026") is True
    assert has_textual_date("Jul 15, 2026") is True
    assert has_textual_date("12 févr. 2026") is True

    # 2-digit year, US MM/DD/YYYY, and UTC Z timezone preservation
    d_2y = parse_flexible_datetime_with_precision("15.07.26")
    assert d_2y is not None and d_2y.value.date() == date(2026, 7, 15) and d_2y.has_time is False

    d_us = parse_flexible_datetime_with_precision("05/21/2026")
    assert d_us is not None and d_us.value.date() == date(2026, 5, 21)

    d_us_pref = parse_flexible_datetime_with_precision("05/07/2026 02:15 PM", prefer_us_dates=True)
    assert d_us_pref is not None and d_us_pref.value == datetime(2026, 5, 7, 14, 15)

    d_utc = parse_flexible_datetime_with_precision("2026-05-01T20:30:00Z")
    assert d_utc is not None and d_utc.tz_name == "UTC"


# --- 2. Universal Unknown Banks on Tier 0 Fast-Path ---


def test_unknown_bank_accepted_on_tier0_fast_path_when_balance_verified() -> None:
    """Any bank (Priorbank, Wise, German/Swiss/US) with separate Currency/DR-CR/running balance passes Tier 0!"""
    german_bank = (
        "Deutsche Sparkasse Berlin\n"
        "Opening balance: 1'000.00 CHF\n"
        "Closing balance: 850.00 CHF\n"
        "Datum | Verwendungszweck | Betrag | Währung | D/C | Saldo\n"
        "10.12.26 | Coop Supermarket | 200.00 | CHF | DR | 800.00\n"
        " | Zurich Branch 12 | | | |\n"
        "11.12.26 | Refund Migros | 50.00 | CHF | CR | 850.00\n"
    )
    resp, quality = parse_deterministic(german_bank, categories=[], fallback_currency="EUR")
    assert resp.bank_name is None  # Unknown bank!
    assert resp.currency == "CHF"
    assert resp.summary.is_balance_verified is True
    assert quality.accepted_for_fast_path is True
    assert len(resp.operations) == 2
    assert resp.operations[0].type == OperationType.EXPENSE
    assert resp.operations[0].amount == 200.0
    assert resp.operations[0].currency == "CHF"
    assert "Zurich Branch 12" in (resp.operations[0].merchant or "")
    assert resp.operations[1].type == OperationType.INCOME
    assert resp.operations[1].amount == 50.0


def test_headerless_table_uses_data_driven_profiling_and_running_balance_sign_proof() -> None:
    # No column header row at all, unsigned amounts, running balance proves direction!
    text = (
        "Nordic Bank\n"
        "Opening balance: 500.00 EUR\n"
        "Closing balance: 530.00 EUR\n"
        "10.12.2026 | Coffee House | 20.00 | EUR | 480.00\n"
        "11.12.2026 | Client Payment | 50.00 | EUR | 530.00\n"
    )
    resp, quality = parse_deterministic(text, categories=[], fallback_currency="EUR")
    assert len(resp.operations) == 2
    assert resp.operations[0].type == OperationType.EXPENSE
    assert resp.operations[1].type == OperationType.INCOME
    assert resp.summary.is_balance_verified is True
    assert quality.running_balance_verified is True
    assert quality.accepted_for_fast_path is True


def test_unknown_bank_not_hijacked_by_alfaby2x_in_transfer_body() -> None:
    text = (
        "Priorbank OJSC Statement\n"
        + (" " * 2300)
        + "\n10.12.2026 | Transfer to ALFABY2X ЗАО «Альфа-Банк» | -100.00 BYN\n"
    )
    bank, _cur = detect_bank_and_currency(text, fallback_currency="BYN")
    assert bank is None


def test_universal_timezone_detection_from_header() -> None:
    assert detect_statement_timezone(None, "Statement generated in UTC") == "UTC"
    assert detect_statement_timezone(None, "Timezone: Europe/Warsaw") == "Europe/Warsaw"
    assert detect_statement_timezone(None, "Время операций (МСК)") == "Europe/Moscow"


def test_sberbank_six_digit_dot_amount_broken_thousands_and_mid_doc_header_fixed() -> None:
    assert "150000.50" in SBER_AUTH_CODE_RE.sub("", "07.12.2026 12:00 Перевод 150000.50 200000.00")
    assert repair_sber_broken_thousands("07.12.2026 12:00 Кафе 295,00 10") == "07.12.2026 12:00 Кафе 295,00 10"
    assert "5 019,00" in repair_sber_broken_thousands("03.01.2026 | ... | 019,00 5 | 4 851,94")

    # Mid-document "Дата формирования:" must NOT break/truncate subsequent pages
    text = (
        "ПАО Сбербанк\n"
        "Валюта Российский рубль\n"
        "Расшифровка операций\n"
        "07.12.2026 21:40 Супермаркеты 200,00 800,00\n"
        "Дата формирования выписки 08.12.2026\n"
        "06.12.2026 15:00 Рестораны и кафе 300,00 1 000,00\n"
    )
    resp, _ = parse_deterministic(text, categories=[], fallback_currency="RUB")
    assert len(resp.operations) == 2


def test_structural_table_header_preserved_for_unknown_bank_llm_chunks() -> None:
    page = (
        "Monzo Bank UK\n"
        "Account Statement\n"
        "Date | Counterparty | Debit | Credit | Balance\n"
        "10.12.2026 | Tesco | 25.00 GBP | | 975.00 GBP\n"
    )
    _hdr, table_header, op_lines = split_header_and_operation_lines([page])
    assert "Counterparty" in table_header and "Debit" in table_header
    assert len(op_lines) == 1
    assert "Counterparty: Tesco" in op_lines[0]


# --- 3. XLSX, CSV Preamble, CSV -> LLM Fallback, and Malformed Files ---


def test_xlsx_extraction_with_preamble_and_corrupted_xlsx_returns_validation_error() -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Statement"
    ws.append(["Priorbank Statement"])
    ws.append(["Opening balance", "1000.00 BYN"])
    ws.append(["Closing balance", "950.00 BYN"])
    ws.append(["Date", "Description", "Amount", "Currency"])
    ws.append([datetime(2026, 12, 10), "Lidl Market", -50.0, "BYN"])
    buf = io.BytesIO()
    wb.save(buf)
    xlsx_bytes = buf.getvalue()

    extracted = extract_document(xlsx_bytes, "priorbank.xlsx")
    assert extracted.file_kind == "xlsx"
    assert extracted.page_count == 1

    resp, qual, recognized = parse_tabular_csv(extracted.pages[0], categories=[], fallback_currency="BYN")
    assert recognized is True
    assert len(resp.operations) == 1
    assert resp.operations[0].amount == 50.0
    assert resp.operations[0].type == OperationType.EXPENSE
    assert resp.summary.is_balance_verified is True
    assert qual.accepted_for_fast_path is True

    # Corrupted XLSX -> StatementValidationError (HTTP 400), NOT 500
    with pytest.raises(StatementValidationError):
        extract_document(b"PK\x03\x04corrupted_xlsx_data", "bad.xlsx")


def test_unrecognized_csv_escalates_to_llm_in_hybrid_mode() -> None:
    reset_all_resilience_state()
    statement_cache.clear()
    weird_csv = b"ColA,ColB,ColC\n2026-12-10,Coffee Shop,-5.50 EUR\n"

    llm_parser = LLMStatementParser(base_url="http://csv-fb.local/v1", api_key="k", model="m", max_retries=1)
    llm_ok = RawFullStatementExtraction(
        header=RawStatementHeader(bank_name="Custom CSV Bank", currency="EUR"),
        operations=[RawOperationItem(date_time="2026-12-10", amount=5.5, currency="EUR", type="EXPENSE", merchant="Coffee Shop")],
    )
    choice = MagicMock()
    choice.message.parsed = llm_ok
    comp = MagicMock()
    comp.choices = [choice]

    with patch.object(llm_parser.client.chat.completions, "parse", return_value=comp):
        resp, meta = parse_statement_bytes(
            file_bytes=weird_csv,
            filename="weird.csv",
            categories=[],
            account_currency="EUR",
            mode="hybrid",
            llm_parser=llm_parser,
            use_cache=False,
        )

    assert len(resp.operations) == 1
    assert resp.operations[0].amount == 5.5
    assert meta["tier"] == 1


def test_corrupted_pdf_encrypted_pdf_and_truncated_png_return_400() -> None:
    client = TestClient(app)

    # Corrupted PDF
    r_bad_pdf = client.post(
        "/api/v1/parse/statement",
        files={"file": ("bad.pdf", b"%PDF-1.7 broken", "application/pdf")},
        data={"account_currency": "BYN"},
    )
    assert r_bad_pdf.status_code == 400

    # Password-protected PDF
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((50, 50), "Secret statement")
    enc_bytes = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="secret123", owner_pw="owner123")
    doc.close()
    r_enc = client.post(
        "/api/v1/parse/statement",
        files={"file": ("locked.pdf", enc_bytes, "application/pdf")},
        data={"account_currency": "BYN"},
    )
    assert r_enc.status_code == 400
    assert "парол" in r_enc.json()["detail"].lower()

    # Truncated PNG
    r_png = client.post(
        "/api/v1/parse/statement",
        files={"file": ("broken.png", b"\x89PNG\r\n\x1a\n garbage", "image/png")},
        data={"account_currency": "BYN"},
    )
    assert r_png.status_code == 400

    # Invalid account_currency -> 422
    r_cur = client.post(
        "/api/v1/parse/statement",
        files={"file": ("ok.csv", b"Date,Amount\n2026-12-10,-5\n", "text/csv")},
        data={"account_currency": "INVALID"},
    )
    assert r_cur.status_code == 422


def test_blank_page_with_decorative_frame_stays_digital() -> None:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text((50, 72), "Digital statement page 1 with enough characters to pass threshold 1234567890")
    p2 = doc.new_page()
    p2.draw_rect(pymupdf.Rect(20, 20, 550, 800))  # Decorative border only, no text, no images
    pdf_bytes = doc.tobytes()
    doc.close()

    extracted = extract_document(pdf_bytes, "framed.pdf", include_ocr_text=False)
    assert extracted.used_ocr is False
    assert all(not p.is_scanned for p in extracted.page_contents)


# --- 4. Resilience, Quality, and Tier Selection ---


def test_circuit_breaker_half_open_never_deadlocks_on_abort() -> None:
    cb = CircuitBreaker(failure_threshold=1, cooldown_seconds=1.0)
    cb.record_transient_failure()
    cb._opened_until = 0.001  # cooldown expired

    # Simulate probe aborting (deadline_exceeded / BadRequestError) without calling record_*
    with cb.probe() as allowed:
        assert allowed is True

    # Must NOT be wedged! Next probe MUST be allowed
    with cb.probe() as allowed2:
        assert allowed2 is True
        cb.record_success()

    assert cb.is_open() is False


def test_aimd_limiter_is_isolated_per_provider() -> None:
    reset_all_resilience_state()
    lim1 = get_concurrency_limiter("https://provider1.example/v1", "model-a")
    lim2 = get_concurrency_limiter("https://provider2.example/v1", "model-b")
    lim1.on_overload()
    lim1.on_overload()
    assert lim1.current_limit == 1
    assert lim2.current_limit == settings.llm_max_concurrency


def test_running_balance_chain_rejects_truncated_statement() -> None:
    # Opening=100, Closing=0, but only first 2 ops parsed (leaving balance at 70 instead of 0)
    rows = [
        (Decimal("90.00"), Decimal("-10.00"), False),
        (Decimal("70.00"), Decimal("-20.00"), False),
    ]
    assert verify_running_balance_chain(rows, opening_balance=100.0, closing_balance=0.0) is False
    assert verify_running_balance_chain(rows, opening_balance=100.0, closing_balance=70.0) is True


def test_clean_llm_beats_rejected_tier0_and_tier2_uses_fallback_parser_for_categorization() -> None:
    reset_all_resilience_state()
    statement_cache.clear()

    # Unknown bank without balances: Tier 0 extracts 2 ops (rejected fast-path: unverified_unknown_bank)
    unknown_text = (
        "Priorbank Mini\n"
        "Date | Description | Amount\n"
        "10.12.2026 | Shop A | -10.00 BYN\n"
        "11.12.2026 | Shop B | -20.00 BYN\n"
    )
    extracted = ExtractedDocument(
        pages=[unknown_text],
        used_ocr=False,
        page_count=1,
        file_kind="pdf",
        page_contents=[PageContent(page_index=0, text=unknown_text, is_scanned=False)],
    )

    primary = LLMStatementParser(base_url="http://t1-inv.local/v1", api_key="k", model="t1", max_retries=1)
    primary.breaker.record_transient_failure(trip_immediately=True)
    fallback = LLMStatementParser(base_url="http://t2-inv.local/v1", api_key="k", model="t2", max_retries=1)

    t2_ok = RawFullStatementExtraction(
        header=RawStatementHeader(bank_name="Priorbank", currency="BYN"),
        operations=[
            RawOperationItem(date_time="2026-12-10", amount=10.0, currency="BYN", type="EXPENSE", merchant="Mystery X"),
            RawOperationItem(date_time="2026-12-11", amount=20.0, currency="BYN", type="EXPENSE", merchant="Mystery Y"),
            RawOperationItem(date_time="2026-12-12", amount=30.0, currency="BYN", type="EXPENSE", merchant="Mystery Z"),
        ],
    )
    choice = MagicMock()
    choice.message.parsed = t2_ok
    comp = MagicMock()
    comp.choices = [choice]

    with (
        patch("app.orchestration.pipeline.extract_document", return_value=extracted),
        patch.object(fallback.client.chat.completions, "parse", return_value=comp),
        patch.object(fallback, "categorize_merchant_groups", return_value={}) as mock_fb_cat,
        patch.object(primary, "categorize_merchant_groups") as mock_t1_cat,
    ):
        resp, meta = parse_statement_bytes(
            file_bytes=b"%PDF-1.7 no-inversion",
            filename="prior.pdf",
            categories=_sample_cats(),
            account_currency="BYN",
            mode="hybrid",
            llm_parser=primary,
            fallback_llm_parser=fallback,
            use_cache=False,
        )

    assert len(resp.operations) == 3  # Clean Tier 2 LLM won over rejected Tier 0!
    assert meta["tier"] == 2
    assert mock_fb_cat.call_count == 1  # Categorization used healthy fallback parser!
    assert mock_t1_cat.call_count == 0


# --- 5. Privacy (PII), Categorization, Transfers, and Normalizer ---


def test_pii_masker_covers_sber_53147_423_cards_visual_eu_iban_and_categorizer_payload() -> None:
    merchant_category_cache.clear()
    raw = "Счет 40817 810 0 1234 5678901, вклад 42307810000001234567, карта 4276380012345678, карта ****4896"
    masked = mask_pii(raw).masked_text
    for secret in ("40817 810 0 1234 5678901", "42307810000001234567", "4276380012345678", "****4896"):
        assert secret not in masked

    # Visual redaction catches space-separated EU IBAN across multiple words on one line
    img = Image.new("RGB", (500, 100), color="black")
    grouped = {
        (1, 1, 1): [
            ("IBAN:", 10, 10, 40, 15),
            ("LT60", 60, 10, 40, 15),
            ("3250", 110, 10, 40, 15),
            ("0987", 160, 10, 40, 15),
            ("6543", 210, 10, 40, 15),
            ("2109", 260, 10, 40, 15),
        ]
    }
    redacted = _redact_grouped_lines(img, grouped)
    assert redacted >= 5

    # Categorizer MUST mask PII in merchant/note before calling external LLM
    op = ParsedOperation(
        date_time=datetime(2026, 12, 10),
        amount=100.0,
        currency="BYN",
        type=OperationType.EXPENSE,
        merchant="Оплата ИП +375291234567",
        note="BY55ALFA30143012345600001122 test@example.com",
    )
    captured: list[dict] = []

    def spy_cat(groups: list[dict], _cats: list[CategoryInput]) -> dict[str, int | None]:
        captured.extend(groups)
        return {g["group_key"]: 6 for g in groups}

    categorize_operations([op], _sample_cats(), llm_categorizer=spy_cat, use_merchant_cache=False)
    assert len(captured) == 1
    assert "+375291234567" not in captured[0]["merchant"]
    assert "BY55ALFA30143012345600001122" not in captured[0]["note"]
    assert "test@example.com" not in captured[0]["note"]


def test_mcc_beats_keywords_aggregator_immune_to_majority_vote_and_transfer_note_safe() -> None:
    cats = _sample_cats()

    # Steak House with MCC 5812 -> Restaurants (id=2), NOT Clothing (id=1)!
    steak = ParsedOperation(
        date_time=datetime(2026, 12, 1),
        amount=50.0,
        currency="BYN",
        type=OperationType.EXPENSE,
        merchant="Steak House",
        mcc="5812",
    )
    # ERIP payments with different notes must NOT be collapsed by majority vote
    erip1 = ParsedOperation(
        date_time=datetime(2026, 12, 1), amount=20.0, currency="BYN", type=OperationType.EXPENSE,
        merchant="ЕРИП", note="МТС мобильная связь",
    )
    erip2 = ParsedOperation(
        date_time=datetime(2026, 12, 2), amount=20.0, currency="BYN", type=OperationType.EXPENSE,
        merchant="ЕРИП", note="МТС мобильная связь",
    )
    erip3 = ParsedOperation(
        date_time=datetime(2026, 12, 3), amount=80.0, currency="BYN", type=OperationType.EXPENSE,
        merchant="ЕРИП", note="Коммунальные платежи",
        suggested_category_id=5,
    )
    categorize_operations([steak, erip1, erip2, erip3], cats, llm_categorizer=None, use_merchant_cache=False)
    assert steak.suggested_category_id == 2
    assert erip1.suggested_category_id == 4
    assert erip3.suggested_category_id == 5  # NOT overwritten to 4!

    # Transfer with note "возврат долга" stays TRANSFER
    op_type, direction = classify_transfer(
        op_type=OperationType.TRANSFER,
        raw_direction="INCOMING",
        raw_amount="50.00",
        merchant="Перевод от Алексея",
        note="возврат долга",
        mcc=None,
        sign_source=SignSource.EXPLICIT_SIGN,
    )
    assert op_type == OperationType.TRANSFER
    assert direction == TransferDirection.INCOMING

    # Same-currency original_amount is cleared by normalizer
    resp, _ = normalize_and_validate(
        raw_operations=[
            RawTxn(
                date_time="2026-12-10",
                amount="-10.00",
                currency="EUR",
                original_amount="10.00",
                original_currency="EUR",
                raw_type="EXPENSE",
                sign_source=SignSource.EXPLICIT_SIGN,
            )
        ],
        categories=[],
        fallback_currency="EUR",
    )
    assert resp.operations[0].original_amount is None
    assert resp.operations[0].original_currency is None


# --- 6. Keycloak M2M JWT Verification ---


def test_keycloak_m2m_jwt_verification_blocks_missing_and_human_tokens_allows_service_account(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reset_jwks_cache()
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    issuer = "http://localhost:8180/realms/flowly"

    monkeypatch.setattr(settings, "keycloak_issuer_uri", issuer)
    monkeypatch.setattr(settings, "keycloak_allowed_client_id", "flowly-backend")
    monkeypatch.setattr(settings, "keycloak_require_service_account", True)

    fake_jwk = MagicMock()
    fake_jwk.key = public_key
    fake_client = MagicMock()
    fake_client.get_signing_key_from_jwt.return_value = fake_jwk

    client = TestClient(app)
    csv_files = {"file": ("s.csv", b"Date,Description,Amount\n2026-12-10,Shop,-5.00\n", "text/csv")}

    with patch("app.core.auth._get_jwks_client", return_value=fake_client):
        # 1) Missing Authorization header -> 401
        r_no_auth = client.post("/api/v1/parse/statement", files=csv_files, data={"account_currency": "EUR"})
        assert r_no_auth.status_code == 401

        # 2) Regular end-user JWT (same azp, NOT a service account!) -> 403
        user_token = jwt.encode(
            {
                "iss": issuer,
                "azp": "flowly-backend",
                "preferred_username": "human@example.com",
                "exp": int(time.time()) + 300,
            },
            private_key,
            algorithm="RS256",
        )
        r_user = client.post(
            "/api/v1/parse/statement",
            headers={"Authorization": f"Bearer {user_token}"},
            files=csv_files,
            data={"account_currency": "EUR"},
        )
        assert r_user.status_code == 403

        # 3) Valid Keycloak client_credentials service-account JWT -> 200
        svc_token = jwt.encode(
            {
                "iss": issuer,
                "azp": "flowly-backend",
                "preferred_username": "service-account-flowly-backend",
                "client_id": "flowly-backend",
                "exp": int(time.time()) + 300,
            },
            private_key,
            algorithm="RS256",
        )
        r_ok = client.post(
            "/api/v1/parse/statement",
            headers={"Authorization": f"Bearer {svc_token}"},
            files=csv_files,
            data={"account_currency": "EUR"},
        )
        assert r_ok.status_code == 200
        assert len(r_ok.json()["operations"]) == 1

        # 4) /health remains publicly accessible for Docker healthchecks
        assert client.get("/health").status_code == 200
