import io
import re

import pymupdf
import pytesseract
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from app.core.currency import normalize_currency_homoglyphs

VISUAL_PII_LINE_KEYWORDS = (
    "клиент",
    "владелец",
    "паспорт",
    "удостоверяющ",
    "адрес",
)

VISUAL_PII_TOKEN_PATTERNS = (
    re.compile(r"BY\d{2}[A-Z0-9]{10,}", re.IGNORECASE),
    re.compile(r"408\d{6,}"),
    re.compile(r"\d{7}[A-ZА-Я]\d{3}", re.IGNORECASE),
    re.compile(r"(?:MP|MC|KB|BM|HB|KH|AB|МР|МС|КВ)\d{5,}", re.IGNORECASE),
    re.compile(r"\d{1,6}\*{3,}\d{4}"),
)


def preprocess_ocr_image(img: Image.Image) -> Image.Image:
    gray = ImageOps.grayscale(img)
    contrasted = ImageOps.autocontrast(gray)
    return contrasted.filter(ImageFilter.SHARPEN)


def _encode_jpeg(work: Image.Image, max_width: int) -> bytes:
    if work.width > max_width:
        ratio = max_width / work.width
        work = work.resize((max_width, int(work.height * ratio)), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="JPEG", quality=88)
    return buf.getvalue()


def _redact_grouped_lines(
    work: Image.Image,
    grouped_lines: dict[tuple[int, int, int], list[tuple[str, int, int, int, int]]],
    scale_x: float = 1.0,
    scale_y: float = 1.0,
) -> int:
    draw = ImageDraw.Draw(work)
    pad = 4
    redacted_count = 0

    for words in grouped_lines.values():
        line_text = " ".join(w[0] for w in words).lower()
        if any(kw in line_text for kw in VISUAL_PII_LINE_KEYWORDS):
            x0 = int(min(w[1] for w in words) * scale_x) - pad
            y0 = int(min(w[2] for w in words) * scale_y) - pad
            x1 = int(max(w[1] + w[3] for w in words) * scale_x) + pad
            y1 = int(max(w[2] + w[4] for w in words) * scale_y) + pad
            draw.rectangle([max(0, x0), max(0, y0), x1, y1], fill="white")
            redacted_count += 1
            continue

        for text, x, y, w, h in words:
            if any(pat.search(text) for pat in VISUAL_PII_TOKEN_PATTERNS):
                rx0 = max(0, int(x * scale_x) - pad)
                ry0 = max(0, int(y * scale_y) - pad)
                rx1 = int((x + w) * scale_x) + pad
                ry1 = int((y + h) * scale_y) + pad
                draw.rectangle([rx0, ry0, rx1, ry1], fill="white")
                redacted_count += 1

    return redacted_count


def _reconstruct_ocr_text(
    grouped_lines: dict[tuple[int, int, int], list[tuple[str, int, int, int, int]]],
) -> str:
    raw_lines = [" ".join(word[0] for word in words) for words in grouped_lines.values() if words]
    return normalize_currency_homoglyphs("\n".join(raw_lines)).strip()


def analyze_and_redact_image(
    img: Image.Image,
    *,
    need_image: bool = True,
    need_text: bool = False,
    max_width: int = 2000,
    max_ocr_width: int = 1200,
) -> tuple[bytes | None, int, str]:
    """
    Выполняет не более одного запуска Tesseract на страницу:
    - need_text=True, need_image=False: быстрый image_to_string без JPEG-кодирования и закрашивания;
    - need_image=True, need_text=False: image_to_data на пониженном масштабе + редакция PII + JPEG;
    - need_image=True, need_text=True: один проход image_to_data даёт И текст, И координаты для редакции PII.
    """
    if not need_image and not need_text:
        return None, 0, ""

    work = img.convert("RGB")

    if need_text and not need_image:
        prepared = preprocess_ocr_image(work)
        raw = pytesseract.image_to_string(prepared, lang="rus+eng", config="--oem 3 --psm 6")
        return None, 0, normalize_currency_homoglyphs(raw).strip()

    # Если нужен и текст, и картинка — сохраняем полное разрешение для качества OCR;
    # если только редакция PII для Vision — уменьшаем до max_ocr_width для ускорения.
    if not need_text and work.width > max_ocr_width:
        ocr_scale = max_ocr_width / work.width
        ocr_img = work.resize((max_ocr_width, int(work.height * ocr_scale)), Image.Resampling.BILINEAR)
        inv_scale_x = work.width / ocr_img.width
        inv_scale_y = work.height / ocr_img.height
    else:
        ocr_img = work
        inv_scale_x = 1.0
        inv_scale_y = 1.0

    prepared = preprocess_ocr_image(ocr_img)
    data = pytesseract.image_to_data(
        prepared,
        lang="rus+eng",
        config="--oem 3 --psm 6",
        output_type=pytesseract.Output.DICT,
    )

    lines: dict[tuple[int, int, int], list[tuple[str, int, int, int, int]]] = {}
    for i, word in enumerate(data["text"]):
        text = (word or "").strip()
        if not text:
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        lines.setdefault(key, []).append(
            (text, data["left"][i], data["top"][i], data["width"][i], data["height"][i])
        )

    redacted = _redact_grouped_lines(work, lines, scale_x=inv_scale_x, scale_y=inv_scale_y)
    jpeg_bytes = _encode_jpeg(work, max_width=max_width)
    ocr_text = _reconstruct_ocr_text(lines) if need_text else ""
    return jpeg_bytes, redacted, ocr_text


def redact_image_pii_and_encode(
    img: Image.Image,
    max_width: int = 2000,
    max_ocr_width: int = 1200,
) -> tuple[bytes, int]:
    """Закрашивает персональные данные по всей странице изображения на пониженном масштабе OCR."""
    jpeg_bytes, redacted, _text = analyze_and_redact_image(
        img,
        need_image=True,
        need_text=False,
        max_width=max_width,
        max_ocr_width=max_ocr_width,
    )
    assert jpeg_bytes is not None
    return jpeg_bytes, redacted


def redact_pdf_page_pii_and_encode(
    img: Image.Image,
    pdf_page: pymupdf.Page,
    max_width: int = 2000,
) -> tuple[bytes, int]:
    """Быстрая редакция PII для цифровой страницы смешанного PDF по координатам слов PyMuPDF."""
    work = img.convert("RGB")
    page_rect = pdf_page.rect
    scale_x = work.width / page_rect.width if page_rect.width > 0 else 1.0
    scale_y = work.height / page_rect.height if page_rect.height > 0 else 1.0

    words_raw = pdf_page.get_text("words") or []
    lines: dict[tuple[int, int, int], list[tuple[str, int, int, int, int]]] = {}
    for x0, y0, x1, y1, word, block_no, line_no, _word_no in words_raw:
        text = (word or "").strip()
        if not text:
            continue
        key = (int(block_no), 0, int(line_no))
        lines.setdefault(key, []).append(
            (text, int(x0), int(y0), max(1, int(x1 - x0)), max(1, int(y1 - y0)))
        )

    redacted = _redact_grouped_lines(work, lines, scale_x=scale_x, scale_y=scale_y)
    return _encode_jpeg(work, max_width=max_width), redacted

