import io
import re

import pymupdf
import pytesseract
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from app.core.currency import normalize_currency_homoglyphs
from app.privacy.pii_masker import (
    CARD_NUMBER_RE,
    EMAIL_RE,
    IBAN_RE,
    PASSPORT_RE,
    PERSONAL_ID_RE,
    PHONE_RE,
    RU_ACCOUNT_RE,
)

# Multilingual full-line PII header keywords (RU, EN, PL, DE, FR, ES)
VISUAL_PII_LINE_KEYWORDS: tuple[str, ...] = (
    "клиент",
    "владелец",
    "фио",
    "паспорт",
    "удостоверяющ",
    "адрес",
    "account holder",
    "client name",
    "customer name",
    "residential address",
    "address",
    "passport",
    "klient",
    "właściciel",
    "adres",
    "kontoinhaber",
    "adresse",
    "titulaire",
    "dirección",
)

# Line-level token patterns (supports multi-word spaced IBANs, accounts, cards, emails, phones)
VISUAL_PII_TOKEN_PATTERNS: tuple[re.Pattern[str], ...] = (
    IBAN_RE,
    RU_ACCOUNT_RE,
    PERSONAL_ID_RE,
    PASSPORT_RE,
    CARD_NUMBER_RE,
    EMAIL_RE,
    PHONE_RE,
    re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{10,}\b", re.IGNORECASE),
    re.compile(r"\b40[789]\d{6,}\b"),
    re.compile(r"\b42[36]\d{6,}\b"),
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


def _is_label_only_pii_line(line_text_low: str, word_count: int) -> bool:
    """Detects header label lines like 'Account holder:' or 'Клиент' whose PII value sits on the next line."""
    stripped = line_text_low.strip()
    return stripped.endswith(":") or word_count <= 2


def _redact_grouped_lines(
    work: Image.Image,
    grouped_lines: dict[tuple[int, int, int], list[tuple[str, int, int, int, int]]],
    scale_x: float = 1.0,
    scale_y: float = 1.0,
) -> int:
    draw = ImageDraw.Draw(work)
    pad = 4
    redacted_count = 0

    ordered_items = sorted(
        grouped_lines.items(),
        key=lambda kv: (min(w[2] for w in kv[1]), min(w[1] for w in kv[1])) if kv[1] else (0, 0),
    )
    redact_next_in_block: tuple[int, int] | None = None  # (block_num, prev_y_bottom)

    for (block_num, _par_num, _line_num), words in ordered_items:
        if not words:
            continue

        line_y0 = min(w[2] for w in words)
        line_y1 = max(w[2] + w[4] for w in words)
        line_x0 = min(w[1] for w in words)
        line_x1 = max(w[1] + w[3] for w in words)

        # If previous line was a label-only PII header (e.g., "Account holder:"), redact this value line too
        if redact_next_in_block is not None:
            prev_block, prev_y1 = redact_next_in_block
            redact_next_in_block = None
            if (block_num == prev_block or abs(line_y0 - prev_y1) <= 35) and not any(
                ch.isdigit() for ch in " ".join(w[0] for w in words)
            ):
                draw.rectangle(
                    [
                        max(0, int(line_x0 * scale_x) - pad),
                        max(0, int(line_y0 * scale_y) - pad),
                        int(line_x1 * scale_x) + pad,
                        int(line_y1 * scale_y) + pad,
                    ],
                    fill="white",
                )
                redacted_count += 1
                continue

        # Build joined line string + character span map to support multi-word spaced PII (IBAN, cards, phones)
        spans: list[tuple[int, int, int, int, int, int]] = []
        parts: list[str] = []
        cursor = 0
        for text, x, y, w, h in words:
            if parts:
                parts.append(" ")
                cursor += 1
            start = cursor
            parts.append(text)
            cursor += len(text)
            spans.append((start, cursor, x, y, w, h))

        line_str = "".join(parts)
        line_low = line_str.lower()

        if any(kw in line_low for kw in VISUAL_PII_LINE_KEYWORDS):
            draw.rectangle(
                [
                    max(0, int(line_x0 * scale_x) - pad),
                    max(0, int(line_y0 * scale_y) - pad),
                    int(line_x1 * scale_x) + pad,
                    int(line_y1 * scale_y) + pad,
                ],
                fill="white",
            )
            redacted_count += 1
            if _is_label_only_pii_line(line_low, len(words)):
                redact_next_in_block = (block_num, line_y1)
            continue

        matched_word_indices: set[int] = set()
        for pat in VISUAL_PII_TOKEN_PATTERNS:
            for m in pat.finditer(line_str):
                m_start, m_end = m.start(), m.end()
                for idx, (w_start, w_end, _x, _y, _w, _h) in enumerate(spans):
                    if w_end > m_start and w_start < m_end:
                        matched_word_indices.add(idx)

        for idx in sorted(matched_word_indices):
            _s, _e, x, y, w, h = spans[idx]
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
    Executes at most one Tesseract pass per page:
    - need_text=True, need_image=False: fast image_to_string without JPEG encoding/redaction;
    - need_image=True, need_text=False: downscaled image_to_data + PII redaction + JPEG;
    - need_image=True, need_text=True: single full-res image_to_data gives both OCR text and PII boxes.
    """
    if not need_image and not need_text:
        return None, 0, ""

    work = img.convert("RGB")

    if need_text and not need_image:
        prepared = preprocess_ocr_image(work)
        raw = pytesseract.image_to_string(prepared, lang="rus+eng", config="--oem 3 --psm 6")
        return None, 0, normalize_currency_homoglyphs(raw).strip()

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


def redact_pdf_page_pii_and_encode(
    img: Image.Image,
    pdf_page: pymupdf.Page,
    max_width: int = 2000,
) -> tuple[bytes, int]:
    """Fast visual PII redaction for digital pages using PyMuPDF word bounding boxes."""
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
