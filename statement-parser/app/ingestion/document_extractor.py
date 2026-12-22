import io
import logging
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import pdfplumber
import pymupdf
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import settings
from app.domain.models import PageContent
from app.ingestion.digital_pdf import extract_digital_page
from app.ingestion.spreadsheet_extractor import (
    SpreadsheetExtractionError,
    extract_xlsx_pages,
)
from app.privacy.visual_pii import (
    analyze_and_redact_image,
    redact_pdf_page_pii_and_encode,
)

logger = logging.getLogger(__name__)

OCR_CHAR_THRESHOLD = 50
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"}
MAX_OCR_WORKERS = 4
MIN_SCAN_IMAGE_AREA_RATIO = 0.18
MIN_VECTOR_SCAN_DRAWINGS = 150

Image.MAX_IMAGE_PIXELS = settings.max_image_pixels

_OCR_EXECUTOR: ThreadPoolExecutor | None = None
_OCR_EXECUTOR_LOCK = threading.Lock()


def _get_shared_ocr_executor() -> ThreadPoolExecutor:
    global _OCR_EXECUTOR
    with _OCR_EXECUTOR_LOCK:
        if _OCR_EXECUTOR is None:
            workers = max(1, min(MAX_OCR_WORKERS, settings.ocr_max_workers))
            _OCR_EXECUTOR = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="ocr-worker")
        return _OCR_EXECUTOR


def shutdown_ocr_executor() -> None:
    global _OCR_EXECUTOR
    with _OCR_EXECUTOR_LOCK:
        if _OCR_EXECUTOR is not None:
            _OCR_EXECUTOR.shutdown(wait=False, cancel_futures=True)
            _OCR_EXECUTOR = None


class StatementValidationError(ValueError):
    """User-facing validation error for unsupported, malformed, encrypted, or over-limit statement files."""


@dataclass
class ExtractedDocument:
    pages: list[str]
    used_ocr: bool
    page_count: int
    file_kind: str  # "pdf" | "csv" | "xlsx" | "image"
    page_images: list[bytes] = field(default_factory=list)
    visual_pii_redacted: int = 0
    page_contents: list[PageContent] = field(default_factory=list)

    @property
    def full_text(self) -> str:
        return "\n\n".join(self.pages)

    @property
    def scanned_pages(self) -> list[PageContent]:
        return [p for p in self.page_contents if p.is_scanned]

    @property
    def digital_pages(self) -> list[PageContent]:
        return [p for p in self.page_contents if not p.is_scanned]

    @property
    def is_mixed_pdf(self) -> bool:
        if self.file_kind != "pdf" or not self.page_contents:
            return False
        has_digital_text = any(not p.is_scanned and bool(p.text.strip()) for p in self.page_contents)
        has_scanned = any(p.is_scanned for p in self.page_contents)
        return has_digital_text and has_scanned


def _is_xlsx_zip(file_bytes: bytes) -> bool:
    if not file_bytes.startswith(b"PK\x03\x04"):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            return any(name.startswith("xl/") for name in zf.namelist())
    except zipfile.BadZipFile:
        return False


def detect_file_kind(file_bytes: bytes, filename: str) -> str:
    """Detects document kind from magic bytes with filename extension fallback."""
    suffix = Path(filename).suffix.lower()

    if file_bytes.startswith(b"%PDF-"):
        return "pdf"
    if (
        file_bytes.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"BM", b"II*\x00", b"MM\x00*"))
        or (file_bytes.startswith(b"RIFF") and file_bytes[8:12] == b"WEBP")
    ):
        return "image"
    if file_bytes.startswith(b"PK\x03\x04") and (suffix == ".xlsx" or _is_xlsx_zip(file_bytes)):
        return "xlsx"
    if file_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1") or suffix == ".xls":
        raise StatementValidationError(
            "Устаревший формат .xls не поддерживается. Сохраните выписку в .xlsx, .csv или .pdf."
        )

    if suffix == ".csv":
        return "csv"
    if suffix == ".xlsx":
        return "xlsx"
    if suffix in IMAGE_EXTENSIONS:
        return "image"
    if suffix == ".pdf":
        return "pdf"
    raise StatementValidationError(f"Неподдерживаемый формат файла: {suffix or 'unknown'}")


def _render_pdf_page(pdf_doc: pymupdf.Document, page_index: int, dpi: int) -> Image.Image:
    page = pdf_doc[page_index]
    pix = page.get_pixmap(dpi=dpi)
    return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)


def _decode_csv_bytes(file_bytes: bytes) -> str:
    try:
        return file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return file_bytes.decode("cp1251")
        except UnicodeDecodeError:
            return file_bytes.decode("utf-8-sig", errors="replace")


def _has_substantial_raster_image(pymupdf_page: pymupdf.Page) -> bool:
    """
    Distinguishes full-page scanned images from small embedded QR codes, bank logos, or stamp artifacts.
    """
    images = pymupdf_page.get_images()
    if not images:
        return False

    page_rect = pymupdf_page.rect
    page_area = float(page_rect.width * page_rect.height)
    if page_area <= 0:
        return True

    try:
        info_list = pymupdf_page.get_image_info(xrefs=False)
    except (RuntimeError, ValueError, TypeError):
        return True

    if not info_list:
        return True

    total_img_area = 0.0
    for info in info_list:
        bbox = info.get("bbox")
        if bbox and len(bbox) == 4:
            w = max(0.0, float(bbox[2]) - float(bbox[0]))
            h = max(0.0, float(bbox[3]) - float(bbox[1]))
            total_img_area += w * h
    return (total_img_area / page_area) >= MIN_SCAN_IMAGE_AREA_RATIO


def _classify_pdf_page(pymupdf_page: pymupdf.Page) -> tuple[bool, bool, str]:
    """
    Fast (<1 ms) page classifier via PyMuPDF:
    Returns (is_scanned, is_blank, raw_text).
    - >= 50 chars of text -> digital (is_scanned=False).
    - Short text (< 50 chars) with only small QR/stamp/logo images -> digital (not a scan).
    - Substantial raster image (>= 18% page area) and < 50 chars -> scanned.
    - Zero text, zero images, dense vector glyph paths (>= 150 drawings) -> scanned.
    - Decorative frames/borders (< 150 drawings) with zero text -> blank (never falsely triggers Vision).
    """
    raw_text = (pymupdf_page.get_text("text") or "").strip()
    if len(raw_text) >= OCR_CHAR_THRESHOLD:
        return False, False, raw_text

    if _has_substantial_raster_image(pymupdf_page):
        return True, False, raw_text

    if len(raw_text) > 0:
        return False, False, raw_text

    if pymupdf_page.get_images():
        return True, False, raw_text

    drawings = pymupdf_page.get_drawings() or []
    if len(drawings) >= MIN_VECTOR_SCAN_DRAWINGS:
        return True, False, raw_text

    return False, True, ""


def extract_document(
    file_bytes: bytes,
    filename: str,
    include_ocr_text: bool = True,
    render_images: bool = True,
    render_digital_in_mixed: bool = True,
) -> ExtractedDocument:
    file_kind = detect_file_kind(file_bytes, filename)

    if file_kind == "csv":
        decoded = _decode_csv_bytes(file_bytes)
        return ExtractedDocument(
            pages=[decoded],
            used_ocr=False,
            page_count=1,
            file_kind="csv",
            page_contents=[PageContent(page_index=0, text=decoded, is_scanned=False)],
        )

    if file_kind == "xlsx":
        try:
            xlsx_pages = extract_xlsx_pages(file_bytes)
        except SpreadsheetExtractionError as exc:
            raise StatementValidationError(str(exc)) from exc
        return ExtractedDocument(
            pages=xlsx_pages,
            used_ocr=False,
            page_count=len(xlsx_pages),
            file_kind="xlsx",
            page_contents=[
                PageContent(page_index=i, text=txt, is_scanned=False)
                for i, txt in enumerate(xlsx_pages)
            ],
        )

    if file_kind == "image":
        try:
            with Image.open(io.BytesIO(file_bytes)) as opened:
                if opened.width * opened.height > settings.max_image_pixels:
                    raise StatementValidationError(
                        "Изображение выписки слишком велико по разрешению."
                    )
                img = ImageOps.exif_transpose(opened).convert("RGB")
        except StatementValidationError:
            raise
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
            raise StatementValidationError(
                "Не удалось прочитать изображение выписки. Возможно, файл повреждён."
            ) from exc

        try:
            jpeg_bytes, redacted, page_text = analyze_and_redact_image(
                img,
                need_image=render_images,
                need_text=include_ocr_text,
            )
        finally:
            img.close()

        page_images = [jpeg_bytes] if jpeg_bytes is not None else []
        return ExtractedDocument(
            pages=[page_text],
            used_ocr=True,
            page_count=1,
            file_kind="image",
            page_images=page_images,
            visual_pii_redacted=redacted,
            page_contents=[
                PageContent(
                    page_index=0,
                    text=page_text,
                    is_scanned=True,
                    image_bytes=jpeg_bytes,
                    visual_pii_redacted=redacted,
                )
            ],
        )

    try:
        pymupdf_doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    except (pymupdf.FileDataError, RuntimeError, ValueError) as exc:
        raise StatementValidationError(
            "Не удалось открыть PDF-файл выписки. Возможно, файл повреждён."
        ) from exc

    try:
        if pymupdf_doc.is_encrypted:
            # Some bank PDFs have an owner-only restrictions password with an empty user password
            auth_ok = bool(pymupdf_doc.authenticate(""))
            if not auth_ok or pymupdf_doc.is_encrypted:
                raise StatementValidationError(
                    "PDF-файл защищён паролем. Снимите пароль и загрузите выписку повторно."
                )

        total_pages = len(pymupdf_doc)
        if total_pages == 0:
            raise StatementValidationError("PDF-файл не содержит страниц.")
        if total_pages > settings.max_pdf_pages:
            raise StatementValidationError(
                f"Документ превышает допустимый лимит страниц ({settings.max_pdf_pages})"
            )

        scanned_indices: list[int] = []
        digital_indices: list[int] = []
        raw_texts: dict[int, str] = {}

        for idx in range(total_pages):
            is_scanned, is_blank, raw_text = _classify_pdf_page(pymupdf_doc[idx])
            raw_texts[idx] = raw_text
            if is_scanned:
                scanned_indices.append(idx)
            elif not is_blank:
                digital_indices.append(idx)

        if len(scanned_indices) > settings.max_scanned_pages:
            raise StatementValidationError(
                f"Скан-документ превышает допустимый лимит страниц ({settings.max_scanned_pages})"
            )

        used_ocr = bool(scanned_indices)
        pages_text: list[str] = [""] * total_pages
        images_by_idx: dict[int, bytes] = {}
        redacted_by_idx: dict[int, int] = {}

        # 1) Digital pages: open pdfplumber only when digital pages exist.
        if digital_indices:
            try:
                with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                    for idx in digital_indices:
                        try:
                            extracted_text = extract_digital_page(pdf.pages[idx])
                        except Exception:
                            logger.warning(
                                "Digital layout extraction failed on page %d; falling back to plain text",
                                idx,
                                exc_info=True,
                            )
                            extracted_text = ""
                        pages_text[idx] = extracted_text or raw_texts[idx]
            except Exception:
                logger.warning("pdfplumber failed to open PDF; falling back to PyMuPDF plain text", exc_info=True)
                for idx in digital_indices:
                    pages_text[idx] = raw_texts[idx]

        # 2) Scanned pages: render & OCR/redact in bounded batches using the shared OCR executor.
        if scanned_indices:
            dpi = 300 if include_ocr_text else 220

            def _process_scan(item: tuple[int, Image.Image]) -> tuple[int, bytes | None, int, str]:
                p_idx, img = item
                try:
                    jpeg_b, red, txt = analyze_and_redact_image(
                        img,
                        need_image=render_images,
                        need_text=include_ocr_text,
                    )
                    return p_idx, jpeg_b, red, txt
                finally:
                    img.close()

            batch_size = max(1, min(MAX_OCR_WORKERS, settings.ocr_max_workers))
            pool = _get_shared_ocr_executor() if len(scanned_indices) > 1 and batch_size > 1 else None

            for start in range(0, len(scanned_indices), batch_size):
                batch_indices = scanned_indices[start : start + batch_size]
                rendered_batch = [(idx, _render_pdf_page(pymupdf_doc, idx, dpi=dpi)) for idx in batch_indices]
                if pool is None or len(rendered_batch) <= 1:
                    scan_results = [_process_scan(item) for item in rendered_batch]
                else:
                    futures = [pool.submit(_process_scan, item) for item in rendered_batch]
                    scan_results = [f.result() for f in futures]

                for p_idx, jpeg_b, red, txt in scan_results:
                    pages_text[p_idx] = txt
                    redacted_by_idx[p_idx] = red
                    if jpeg_b is not None:
                        images_by_idx[p_idx] = jpeg_b

        # 3) Mixed PDFs: render digital pages only when explicitly requested for full-document Vision.
        if used_ocr and render_images and render_digital_in_mixed and digital_indices:
            for idx in digital_indices:
                img = _render_pdf_page(pymupdf_doc, idx, dpi=220)
                try:
                    jpeg_b, red = redact_pdf_page_pii_and_encode(img, pymupdf_doc[idx])
                    images_by_idx[idx] = jpeg_b
                    redacted_by_idx[idx] = red
                finally:
                    img.close()
    finally:
        pymupdf_doc.close()

    scanned_set = set(scanned_indices)
    page_contents = [
        PageContent(
            page_index=i,
            text=pages_text[i],
            is_scanned=i in scanned_set,
            image_bytes=images_by_idx.get(i),
            visual_pii_redacted=redacted_by_idx.get(i, 0),
        )
        for i in range(total_pages)
    ]
    page_images = [images_by_idx[i] for i in range(total_pages) if i in images_by_idx]
    total_redacted = sum(redacted_by_idx.values())

    return ExtractedDocument(
        pages=pages_text,
        used_ocr=used_ocr,
        page_count=total_pages,
        file_kind="pdf",
        page_images=page_images,
        visual_pii_redacted=total_redacted,
        page_contents=page_contents,
    )
