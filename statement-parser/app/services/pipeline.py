from typing import Literal

from app.schemas import CategoryInput, StatementParseResponse
from app.services.csv_parser import parse_money_flow_csv
from app.services.extractor import extract_document
from app.services.llm_parser import LLMStatementParser
from app.services.pii_masker import mask_pii
from app.services.regex_baseline import parse_with_regex_baseline


def parse_statement_bytes(
    file_bytes: bytes,
    filename: str,
    categories: list[CategoryInput],
    account_currency: str = "BYN",
    mode: Literal["hybrid", "llm", "baseline"] = "hybrid",
    prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
    chunk_size: int = 40,
    llm_parser: LLMStatementParser | None = None,
) -> tuple[StatementParseResponse, dict]:
    parser = llm_parser or (LLMStatementParser() if mode in {"hybrid", "llm"} else None)
    use_vision_for_scans = parser is not None and parser.supports_vision
    include_ocr_text = mode == "baseline" or not use_vision_for_scans

    extracted = extract_document(file_bytes, filename, include_ocr_text=include_ocr_text)

    if extracted.file_kind == "csv":
        response = parse_money_flow_csv(
            extracted.full_text,
            categories=categories,
            fallback_currency=account_currency,
        )
        return response, {
            "used_ocr": False,
            "page_count": 1,
            "file_kind": "csv",
            "mode": mode,
            "route": "csv_deterministic",
            "llm_calls": 0,
            "pii_masked": {},
            "json_validity_rate": 1.0,
        }

    # Vision-контур для растровых сканов и фото (минуя шумный текстовый Tesseract OCR)
    if extracted.used_ocr and use_vision_for_scans and extracted.page_images and parser is not None:
        response, llm_stats = parser.parse_images(
            page_images=extracted.page_images,
            categories=categories,
            fallback_currency=account_currency,
            prompt_strategy=prompt_strategy,
        )
        return response, {
            "used_ocr": True,
            "page_count": extracted.page_count,
            "file_kind": extracted.file_kind,
            "mode": mode,
            "route": "llm_vision",
            "pii_masked": {"VISUAL_HEADER_REDACTIONS": extracted.visual_pii_redacted},
            **llm_stats,
        }

    masked_pages: list[str] = []
    pii_totals: dict[str, int] = {}
    for page_text in extracted.pages:
        masked = mask_pii(page_text)
        masked_pages.append(masked.masked_text)
        for key, count in masked.counts.items():
            pii_totals[key] = pii_totals.get(key, 0) + count

    if mode == "baseline":
        response = parse_with_regex_baseline(
            "\n\n".join(masked_pages),
            categories=categories,
            file_kind=extracted.file_kind,
            fallback_currency=account_currency,
        )
        if extracted.used_ocr:
            response.warnings.append("Использован fallback-контур Tesseract OCR")
        return response, {
            "used_ocr": extracted.used_ocr,
            "page_count": extracted.page_count,
            "file_kind": extracted.file_kind,
            "mode": "baseline",
            "route": "regex_baseline",
            "llm_calls": 0,
            "pii_masked": pii_totals,
            "json_validity_rate": 1.0,
        }

    # Гибридный Fast-Path: пробуем детерминированный парсер на цифровых PDF и проверяем баланс
    if mode == "hybrid" and not extracted.used_ocr:
        fast_response = parse_with_regex_baseline(
            "\n\n".join(masked_pages),
            categories=categories,
            file_kind=extracted.file_kind,
            fallback_currency=account_currency,
        )
        if (
            fast_response.summary.is_balance_verified
            and len(fast_response.operations) > 0
            and fast_response.bank_name is not None
        ):
            return fast_response, {
                "used_ocr": False,
                "page_count": extracted.page_count,
                "file_kind": extracted.file_kind,
                "mode": "hybrid",
                "route": "regex_fast_path",
                "llm_calls": 0,
                "pii_masked": pii_totals,
                "json_validity_rate": 1.0,
            }

    assert parser is not None
    response, llm_stats = parser.parse_pages(
        pages=masked_pages,
        categories=categories,
        fallback_currency=account_currency,
        chunk_size=chunk_size,
        prompt_strategy=prompt_strategy,
    )
    if extracted.used_ocr:
        response.warnings.append("Использован fallback-контур Tesseract OCR")

    route = "ocr_llm_fallback" if extracted.used_ocr else ("llm_text_fallback" if mode == "hybrid" else "llm_text")
    return response, {
        "used_ocr": extracted.used_ocr,
        "page_count": extracted.page_count,
        "file_kind": extracted.file_kind,
        "mode": mode,
        "route": route,
        "pii_masked": pii_totals,
        **llm_stats,
    }
