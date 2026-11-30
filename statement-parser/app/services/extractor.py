import io
import re
from dataclasses import dataclass, field
from pathlib import Path

import pdfplumber
import pymupdf
import pytesseract
from PIL import Image, ImageDraw, ImageFilter, ImageOps

OCR_CHAR_THRESHOLD = 50
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"}

OCR_REPLACEMENTS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:ВУМ|ВУN|BYM|BУN|ВYN|ВУН)\b"), "BYN"),
    (re.compile(r"\b(?:RUВ|RUV|РУВ|RПB)\b"), "RUB"),
]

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
    re.compile(r"\d{1,4}\*{4,}\d{4}"),
)


@dataclass
class ExtractedDocument:
    pages: list[str]
    used_ocr: bool
    page_count: int
    file_kind: str  # "pdf" | "csv" | "image"
    page_images: list[bytes] = field(default_factory=list)
    visual_pii_redacted: int = 0

    @property
    def full_text(self) -> str:
        return "\n\n".join(self.pages)


def _clean_cell(value: str | None) -> str:
    if not value:
        return ""
    return " ".join(str(value).split())


def _preprocess_ocr_image(img: Image.Image) -> Image.Image:
    gray = ImageOps.grayscale(img)
    contrasted = ImageOps.autocontrast(gray)
    return contrasted.filter(ImageFilter.SHARPEN)


def _normalize_ocr_text(text: str) -> str:
    cleaned = text
    for pattern, repl in OCR_REPLACEMENTS:
        cleaned = pattern.sub(repl, cleaned)
    return cleaned.strip()


def _run_ocr(img: Image.Image) -> str:
    prepared = _preprocess_ocr_image(img)
    raw = pytesseract.image_to_string(prepared, lang="rus+eng", config="--oem 3 --psm 6")
    return _normalize_ocr_text(raw)


def _redact_header_pii_and_encode(img: Image.Image, max_width: int = 2000) -> tuple[bytes, int]:
    """Закрашивает персональные данные в верхней шапке (35% листа) перед отправкой в Vision LLM."""
    work = img.convert("RGB")
    header_h = int(work.height * 0.35)
    redacted_count = 0

    if header_h > 40:
        header_crop = _preprocess_ocr_image(work.crop((0, 0, work.width, header_h)))
        data = pytesseract.image_to_data(
            header_crop,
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

        draw = ImageDraw.Draw(work)
        pad = 4
        for words in lines.values():
            line_text = " ".join(w[0] for w in words).lower()
            if any(kw in line_text for kw in VISUAL_PII_LINE_KEYWORDS):
                x0 = min(w[1] for w in words) - pad
                y0 = min(w[2] for w in words) - pad
                x1 = max(w[1] + w[3] for w in words) + pad
                y1 = max(w[2] + w[4] for w in words) + pad
                draw.rectangle([max(0, x0), max(0, y0), x1, y1], fill="white")
                redacted_count += 1
                continue

            for text, x, y, w, h in words:
                if any(pat.search(text) for pat in VISUAL_PII_TOKEN_PATTERNS):
                    draw.rectangle([max(0, x - pad), max(0, y - pad), x + w + pad, y + h + pad], fill="white")
                    redacted_count += 1

    if work.width > max_width:
        ratio = max_width / work.width
        work = work.resize((max_width, int(work.height * ratio)), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    work.save(buf, format="JPEG", quality=88)
    return buf.getvalue(), redacted_count


def _extract_digital_page(page: pdfplumber.page.Page) -> str:
    tables = page.find_tables()
    if not tables:
        return (page.extract_text() or "").strip()

    parts: list[str] = []
    top_y = min(t.bbox[1] for t in tables)
    if top_y > 10:
        header_text = (page.crop((0, 0, page.width, top_y)).extract_text() or "").strip()
        if header_text:
            parts.append(header_text)

    for table in tables:
        rows = table.extract() or []
        for row in rows:
            cleaned = [_clean_cell(c) for c in row]
            if any(cleaned):
                parts.append(" | ".join(cleaned))

    return "\n".join(parts).strip()


def _render_pdf_page(pdf_bytes: bytes, page_index: int, dpi: int) -> Image.Image:
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        page = doc[page_index]
        pix = page.get_pixmap(dpi=dpi)
        return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    finally:
        doc.close()


def extract_document(
    file_bytes: bytes,
    filename: str,
    include_ocr_text: bool = True,
) -> ExtractedDocument:
    suffix = Path(filename).suffix.lower()

    if suffix == ".csv":
        text = file_bytes.decode("utf-8-sig", errors="replace")
        return ExtractedDocument(pages=[text], used_ocr=False, page_count=1, file_kind="csv")

    if suffix in IMAGE_EXTENSIONS:
        img = Image.open(io.BytesIO(file_bytes)).convert("RGB")
        jpeg_bytes, redacted = _redact_header_pii_and_encode(img)
        page_text = _run_ocr(img) if include_ocr_text else ""
        return ExtractedDocument(
            pages=[page_text],
            used_ocr=True,
            page_count=1,
            file_kind="image",
            page_images=[jpeg_bytes],
            visual_pii_redacted=redacted,
        )

    if suffix != ".pdf":
        raise ValueError(f"Неподдерживаемый формат файла: {suffix}")

    pages_text: list[str] = []
    images_by_idx: dict[int, bytes] = {}
    digital_page_indices: list[int] = []
    used_ocr = False
    total_redacted = 0

    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        total_pages = len(pdf.pages)
        for idx, page in enumerate(pdf.pages):
            raw_text = (page.extract_text() or "").strip()
            if len(raw_text) < OCR_CHAR_THRESHOLD:
                used_ocr = True
                dpi = 300 if include_ocr_text else 240
                img = _render_pdf_page(file_bytes, idx, dpi=dpi)
                jpeg_bytes, redacted = _redact_header_pii_and_encode(img)
                images_by_idx[idx] = jpeg_bytes
                total_redacted += redacted
                pages_text.append(_run_ocr(img) if include_ocr_text else "")
            else:
                digital_page_indices.append(idx)
                pages_text.append(_extract_digital_page(page))

    # Для смешанных PDF (цифровые страницы + сканы) рендерим и текстовые страницы,
    # чтобы Vision LLM получил полный документ без потери страниц.
    if used_ocr and digital_page_indices:
        for idx in digital_page_indices:
            img = _render_pdf_page(file_bytes, idx, dpi=240)
            jpeg_bytes, redacted = _redact_header_pii_and_encode(img)
            images_by_idx[idx] = jpeg_bytes
            total_redacted += redacted

    page_images = [images_by_idx[i] for i in range(total_pages) if i in images_by_idx]

    return ExtractedDocument(
        pages=pages_text,
        used_ocr=used_ocr,
        page_count=total_pages,
        file_kind="pdf",
        page_images=page_images,
        visual_pii_redacted=total_redacted,
    )
