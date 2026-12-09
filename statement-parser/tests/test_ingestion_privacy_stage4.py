import io
from unittest.mock import patch

import pymupdf
from PIL import Image

from app.ingestion.document_extractor import detect_file_kind, extract_document
from app.privacy.pii_masker import mask_pii
from app.privacy.visual_pii import analyze_and_redact_image


def _png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (200, 100), color="white").save(buf, format="PNG")
    return buf.getvalue()


def test_pii_masker_does_not_corrupt_spaced_amounts_p0_11() -> None:
    text = (
        "Итого 12    3456 BYN\n"
        "Карта: 4***********2693\n"
        "Карта2: 4276 **** **** 1234\n"
        "Карта3: 4276 1234 5678 9012\n"
    )
    res = mask_pii(text)
    assert "Итого 12    3456 BYN" in res.masked_text
    assert "4***********2693" not in res.masked_text
    assert "4276 **** **** 1234" not in res.masked_text
    assert "4276 1234 5678 9012" not in res.masked_text
    assert res.counts["CARD_NUMBER"] == 3


def test_digital_pdf_with_signature_or_blank_trailing_page_stays_digital_p0_8() -> None:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text(
        (50, 72),
        "Alfa-Bank digital account statement 01.11.2026 - 30.11.2026 opening balance 100.00 BYN",
    )
    p2 = doc.new_page()
    p2.insert_text((50, 72), "Signature / Stamp")  # < 50 символов, без растровых изображений
    doc.new_page()  # Полностью пустая страница
    pdf_bytes = doc.tobytes()
    doc.close()

    extracted = extract_document(pdf_bytes, "digital_with_footer.pdf", include_ocr_text=False)

    assert extracted.used_ocr is False
    assert extracted.page_count == 3
    assert extracted.page_images == []
    assert all(not p.is_scanned for p in extracted.page_contents)
    assert "Signature / Stamp" in extracted.pages[1]


def test_mixed_pdf_tracks_per_page_scan_and_supports_lazy_rendering() -> None:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text(
        (50, 72),
        "Digital bank statement page with enough text to stay above the OCR threshold 1234567890",
    )
    p2 = doc.new_page()
    p2.insert_image(pymupdf.Rect(20, 20, 220, 120), stream=_png_bytes())
    pdf_bytes = doc.tobytes()
    doc.close()

    # Режим без рендера цифровых страниц в смешанном PDF (для Stage 5)
    extracted_lazy = extract_document(
        pdf_bytes,
        "mixed.pdf",
        include_ocr_text=False,
        render_images=True,
        render_digital_in_mixed=False,
    )
    assert extracted_lazy.used_ocr is True
    assert extracted_lazy.page_contents[0].is_scanned is False
    assert extracted_lazy.page_contents[1].is_scanned is True
    assert len(extracted_lazy.page_images) == 1
    assert extracted_lazy.page_contents[0].image_bytes is None
    assert extracted_lazy.page_contents[1].image_bytes is not None

    # Режим baseline (render_images=False): картинки вообще не рендерятся
    extracted_no_img = extract_document(
        pdf_bytes,
        "mixed.pdf",
        include_ocr_text=True,
        render_images=False,
    )
    assert extracted_no_img.used_ocr is True
    assert extracted_no_img.page_images == []


def test_single_pass_tesseract_per_image() -> None:
    img = Image.new("RGB", (200, 100), color="white")
    fake_data = {
        "text": ["10.11.2026", "100.00", "ВУМ"],
        "block_num": [1, 1, 1],
        "par_num": [1, 1, 1],
        "line_num": [1, 1, 1],
        "left": [10, 80, 140],
        "top": [10, 10, 10],
        "width": [50, 40, 30],
        "height": [12, 12, 12],
    }

    with (
        patch("app.privacy.visual_pii.pytesseract.image_to_data", return_value=fake_data) as mock_data,
        patch("app.privacy.visual_pii.pytesseract.image_to_string", return_value="10.11.2026 100.00 ВУМ") as mock_str,
    ):
        # 1) Нужны и картинка, и текст -> ОДИН вызов image_to_data, 0 вызовов image_to_string!
        jpeg, _redacted, text = analyze_and_redact_image(img, need_image=True, need_text=True)
        assert jpeg is not None
        assert "BYN" in text
        assert mock_data.call_count == 1
        assert mock_str.call_count == 0

        # 2) Нужен только текст -> ОДИН вызов image_to_string, 0 вызовов image_to_data!
        jpeg2, _redacted2, text2 = analyze_and_redact_image(img, need_image=False, need_text=True)
        assert jpeg2 is None
        assert "BYN" in text2
        assert mock_data.call_count == 1
        assert mock_str.call_count == 1


def test_detect_file_kind_uses_magic_bytes() -> None:
    assert detect_file_kind(b"%PDF-1.7\n...", "statement.unknown") == "pdf"
    assert detect_file_kind(_png_bytes(), "photo.bin") == "image"
    assert detect_file_kind(b"col1,col2\n1,2\n", "export.csv") == "csv"
