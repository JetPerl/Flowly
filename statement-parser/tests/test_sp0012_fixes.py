import pymupdf

from app.banks.moneyflow_csv import parse_money_flow_csv
from app.ingestion.document_extractor import extract_document
from app.schemas import OperationType, TransferDirection


def test_csv_parser_counts_incoming_transfer_in_total_income():
    csv_text = (
        "Дата,Сумма,Валюта,Счёт,Перевод: Счёт,Категория,Метки,Примечание,Контрагент\n"
        "2026-11-10T10:00:00,150.00,BYN,Основной,Наличные,,,,\n"
        "2026-11-11T12:00:00,-40.00,BYN,Основной,Копилка,,,,\n"
    )

    result = parse_money_flow_csv(csv_text, categories=[], fallback_currency="BYN")

    assert len(result.operations) == 2
    assert result.operations[0].type == OperationType.TRANSFER
    assert result.operations[0].transfer_direction == TransferDirection.INCOMING
    assert result.operations[1].type == OperationType.TRANSFER
    assert result.operations[1].transfer_direction == TransferDirection.OUTGOING
    assert result.summary.total_income == 150.0
    assert result.summary.total_expense == 40.0


def test_mixed_pdf_renders_all_pages_for_vision():
    import io

    from PIL import Image

    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text(
        (50, 72),
        "Digital bank statement page with enough text to stay above the OCR threshold 1234567890",
    )
    p2 = doc.new_page()  # Скан-страница с растровым изображением без текстового слоя
    buf = io.BytesIO()
    Image.new("RGB", (200, 100), color="white").save(buf, format="PNG")
    p2.insert_image(pymupdf.Rect(20, 20, 220, 120), stream=buf.getvalue())
    pdf_bytes = doc.tobytes()
    doc.close()

    extracted = extract_document(pdf_bytes, "mixed_statement.pdf", include_ocr_text=False)

    assert extracted.used_ocr is True
    assert extracted.page_count == 2
    assert len(extracted.page_images) == 2
