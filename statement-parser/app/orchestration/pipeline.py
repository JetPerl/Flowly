import json
import logging
import time
from dataclasses import dataclass
from typing import Literal

from app.banks.common import extract_opening_and_closing_balances, extract_period
from app.banks.csv_parser import parse_tabular_csv
from app.banks.detector import detect_bank_and_currency, detect_statement_timezone
from app.banks.registry import parse_deterministic
from app.core.config import settings
from app.domain.models import QualityReport, RawTxn, SignSource
from app.enrichment.categorizer import categorize_operations
from app.ingestion.document_extractor import ExtractedDocument, extract_document
from app.llm.extractor import LLMStatementParser, model_supports_vision
from app.normalization.normalizer import normalize_and_validate
from app.orchestration.cache import build_cache_key, single_flight, statement_cache
from app.privacy.pii_masker import mask_pii
from app.schemas import (
    CategoryInput,
    NoticeSeverity,
    ParseDiagnostics,
    ParsedOperation,
    ParseNotice,
    StatementParseResponse,
)
from app.validation.quality import compute_effective_score

logger = logging.getLogger("statement-parser.pipeline")

# Completeness-weighted scores used ONLY when comparing degraded/partial candidates
TIER_WEIGHT_DETERMINISTIC = 1.00
TIER_WEIGHT_PRIMARY_LLM = 0.85
TIER_WEIGHT_FALLBACK_LLM = 0.75
TIER_WEIGHT_PARTIAL_LLM = 0.50


@dataclass
class _TierCandidate:
    tier: int
    route: str
    response: StatementParseResponse
    quality: QualityReport
    effective_score: float
    degraded: bool
    llm_calls: int
    chunks_total: int
    chunks_ok: int
    internal_errors: list[str]
    extra: dict
    parser: LLMStatementParser | None = None


def _mask_pages_for_llm(pages: list[str]) -> tuple[list[str], dict[str, int]]:
    masked_pages: list[str] = []
    pii_totals: dict[str, int] = {}
    for page_text in pages:
        masked = mask_pii(page_text)
        masked_pages.append(masked.masked_text)
        for key, count in masked.counts.items():
            pii_totals[key] = pii_totals.get(key, 0) + count
    return masked_pages, pii_totals


def _add_calm_review_notice(response: StatementParseResponse) -> None:
    if any(n.code == "PARTIAL_REVIEW_RECOMMENDED" for n in response.notices):
        return
    notice = ParseNotice(
        code="PARTIAL_REVIEW_RECOMMENDED",
        severity=NoticeSeverity.INFO,
        message="Проверьте список операций перед импортом — часть данных может требовать уточнения",
    )
    response.notices.append(notice)
    if notice.message not in response.warnings:
        response.warnings.append(notice.message)


def _build_meta(
    extracted: ExtractedDocument,
    *,
    mode: str,
    route: str,
    tier: int,
    quality: QualityReport,
    llm_calls: int,
    pii_masked: dict[str, int],
    json_validity_rate: float = 1.0,
    degraded: bool = False,
    extra: dict | None = None,
) -> dict:
    return {
        "used_ocr": extracted.used_ocr,
        "page_count": extracted.page_count,
        "file_kind": extracted.file_kind,
        "mode": mode,
        "route": route,
        "tier": tier,
        "quality_score": quality.score,
        "degraded": degraded,
        "pii_masked": pii_masked,
        "json_validity_rate": json_validity_rate,
        **(extra or {}),
        "llm_calls": llm_calls,
    }


def _create_fallback_parser() -> LLMStatementParser | None:
    if not settings.llm_fallback_model and not settings.llm_fallback_base_url:
        return None
    base_url = settings.llm_fallback_base_url or settings.llm_base_url
    api_key = settings.llm_fallback_api_key or settings.llm_api_key
    model = settings.llm_fallback_model or settings.llm_model
    if base_url == settings.llm_base_url and model == settings.llm_model:
        return None
    return LLMStatementParser(base_url=base_url, api_key=api_key, model=model)


def _parsed_op_to_raw_txn(op: ParsedOperation) -> RawTxn:
    return RawTxn(
        date_time=op.date_time,
        amount=op.amount,
        currency=op.currency,
        original_amount=op.original_amount,
        original_currency=op.original_currency,
        raw_type=op.type.value,
        sign_source=SignSource.EXPLICIT_SIGN,
        transfer_direction=op.transfer_direction.value if op.transfer_direction else None,
        merchant=op.merchant,
        operation_kind=op.operation_kind,
        city=op.city,
        mcc=op.mcc,
        note=op.note,
        suggested_category_id=op.suggested_category_id,
        is_pending=op.is_pending,
        confidence=op.confidence,
        has_time=op.has_time,
    )


def _select_best_candidate(candidates: list[_TierCandidate]) -> _TierCandidate:
    """
    Principled tier selection:
    1) Clean (non-degraded) LLM candidates ALWAYS beat a rejected Tier 0 rescue candidate
       (fixes tier inversion where rejected deterministic Tier 0 overwrote a clean LLM parse!),
       unless the rescue candidate had a verified balance match that LLM failed to match.
    2) When all LLM candidates are degraded/partial, completeness-weighted effective_score
       selects the most complete parse (preventing a 1/6 chunk LLM from overwriting a full rescue).
    """
    clean_llm = [c for c in candidates if c.tier in {1, 2} and not c.degraded and c.quality.total_ops > 0]
    rescue = next((c for c in candidates if c.tier == 3), None)

    if clean_llm:
        best_llm = max(clean_llm, key=lambda c: (c.quality.balance_verified, c.quality.score, len(c.response.operations), -c.tier))
        if (
            rescue is not None
            and rescue.quality.balance_verified
            and not best_llm.quality.balance_verified
            and len(rescue.response.operations) >= len(best_llm.response.operations)
        ):
            return rescue
        return best_llm

    return max(candidates, key=lambda c: (c.effective_score, len(c.response.operations), -c.tier))


def parse_statement_bytes(
    file_bytes: bytes,
    filename: str,
    categories: list[CategoryInput],
    account_currency: str = "BYN",
    mode: Literal["hybrid", "llm", "baseline"] = "hybrid",
    prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
    chunk_size: int = 75,
    llm_parser: LLMStatementParser | None = None,
    fallback_llm_parser: LLMStatementParser | None = None,
    use_cache: bool | None = None,
) -> tuple[StatementParseResponse, dict]:
    cache_enabled = settings.cache_enabled if use_cache is None else use_cache
    model_name = llm_parser.model if llm_parser is not None else settings.llm_model
    base_url = llm_parser.base_url if llm_parser is not None else settings.llm_base_url
    fallback_model = (
        fallback_llm_parser.model
        if fallback_llm_parser is not None
        else (settings.llm_fallback_model or "")
    )
    cache_key: str | None = None

    if cache_enabled:
        cache_key = build_cache_key(
            file_bytes=file_bytes,
            account_currency=account_currency,
            categories=categories,
            mode=mode,
            prompt_strategy=prompt_strategy,
            model_name=model_name,
            base_url=base_url,
            chunk_size=chunk_size,
            filename=filename,
            fallback_model=fallback_model,
        )
        cached = statement_cache.get(cache_key)
        if cached is not None:
            return cached

    def _execute() -> tuple[StatementParseResponse, dict]:
        # Re-check cache inside single-flight leader to avoid TOCTOU duplicate execution
        if cache_key is not None:
            cached_inside = statement_cache.get(cache_key)
            if cached_inside is not None:
                return cached_inside
        return _parse_statement_uncached(
            file_bytes=file_bytes,
            filename=filename,
            categories=categories,
            account_currency=account_currency,
            mode=mode,
            prompt_strategy=prompt_strategy,
            chunk_size=chunk_size,
            llm_parser=llm_parser,
            fallback_llm_parser=fallback_llm_parser,
            cache_key=cache_key,
        )

    if cache_key is not None:
        return single_flight.do(cache_key, _execute)
    return _execute()


def _parse_statement_uncached(
    *,
    file_bytes: bytes,
    filename: str,
    categories: list[CategoryInput],
    account_currency: str,
    mode: Literal["hybrid", "llm", "baseline"],
    prompt_strategy: Literal["few_shot", "zero_shot"],
    chunk_size: int,
    llm_parser: LLMStatementParser | None,
    fallback_llm_parser: LLMStatementParser | None,
    cache_key: str | None,
) -> tuple[StatementParseResponse, dict]:
    model_name = llm_parser.model if llm_parser is not None else settings.llm_model
    base_url = llm_parser.base_url if llm_parser is not None else settings.llm_base_url

    def _finalize(
        response: StatementParseResponse,
        *,
        route: str,
        tier: int,
        quality: QualityReport,
        meta: dict,
        degraded: bool = False,
        chunks_total: int = 0,
        chunks_ok: int = 0,
        fallback_reason: str | None = None,
        internal_errors: list[str] | None = None,
        suppress_review_notice: bool = False,
    ) -> tuple[StatementParseResponse, dict]:
        response.parse_route = route
        response.quality_score = quality.score
        response.diagnostics = ParseDiagnostics(
            route=route,
            tier=tier,
            degraded=degraded,
            quality_score=quality.score,
            llm_calls=int(meta.get("llm_calls", 0)),
            chunks_total=chunks_total,
            chunks_ok=chunks_ok,
            fallback_reason=fallback_reason,
            internal_errors=list(internal_errors or []),
        )
        if degraded and response.operations and not suppress_review_notice:
            _add_calm_review_notice(response)

        if cache_key is not None and not degraded:
            statement_cache.set(cache_key, response, meta)
        return response, {**meta, "cache_hit": False, "cache_skipped": degraded}

    parser_holder: list[LLMStatementParser | None] = [llm_parser]
    fallback_holder: list[LLMStatementParser | None] = [fallback_llm_parser]
    fallback_initialized = fallback_llm_parser is not None

    def _get_parser() -> LLMStatementParser:
        if parser_holder[0] is None:
            parser_holder[0] = LLMStatementParser()
        return parser_holder[0]

    def _get_fallback_parser() -> LLMStatementParser | None:
        nonlocal fallback_initialized
        if not fallback_initialized:
            fallback_initialized = True
            fallback_holder[0] = _create_fallback_parser()
        return fallback_holder[0]

    deadline_monotonic = time.monotonic() + max(25, settings.llm_timeout_seconds)

    def _make_llm_categorizer(active_parser: LLMStatementParser | None = None):
        if mode not in {"hybrid", "llm"}:
            return None

        def _cat(groups: list[dict], cats: list[CategoryInput]) -> dict[str, int | None]:
            p = active_parser or _get_parser()
            if p.is_circuit_open:
                fb = _get_fallback_parser()
                if fb is not None and not fb.is_circuit_open:
                    p = fb
                else:
                    return {}
            return p.categorize_merchant_groups(groups, cats, deadline_monotonic=deadline_monotonic)

        return _cat

    use_vision_for_scans = mode in {"hybrid", "llm"} and (
        llm_parser.supports_vision if llm_parser is not None else model_supports_vision(model_name, base_url)
    )
    include_ocr_text = mode == "baseline" or not use_vision_for_scans

    # Per-page hybrid for mixed PDFs: do NOT render digital pages into JPEG!
    extracted = extract_document(
        file_bytes,
        filename,
        include_ocr_text=include_ocr_text,
        render_images=use_vision_for_scans,
        render_digital_in_mixed=False,
    )

    # 1) Tier 0: Tabular fast-path (CSV + XLSX) with automatic LLM fallback when layout is unrecognized!
    if extracted.file_kind in {"csv", "xlsx"}:
        best_tab: tuple[StatementParseResponse, QualityReport, bool] | None = None
        for sheet_text in extracted.pages:
            resp_s, qual_s, recognized_s = parse_tabular_csv(
                sheet_text,
                categories=categories,
                fallback_currency=account_currency,
            )
            if recognized_s and resp_s.operations:
                best_tab = (resp_s, qual_s, True)
                break
            if best_tab is None:
                best_tab = (resp_s, qual_s, recognized_s)

        assert best_tab is not None
        tab_resp, tab_qual, tab_recognized = best_tab
        tab_route = "xlsx_deterministic" if extracted.file_kind == "xlsx" else "csv_deterministic"

        if tab_recognized or mode == "baseline":
            cat_stats = categorize_operations(
                tab_resp.operations,
                categories,
                llm_categorizer=_make_llm_categorizer() if settings.fast_path_llm_categorize and mode == "hybrid" else None,
            )
            meta = _build_meta(
                extracted,
                mode=mode,
                route=tab_route,
                tier=0,
                quality=tab_qual,
                llm_calls=int(cat_stats["categorizer_llm_calls"]),
                pii_masked={},
                extra=cat_stats,
            )
            return _finalize(tab_resp, route=tab_route, tier=0, quality=tab_qual, meta=meta)
        # Unrecognized CSV/XLSX in hybrid/llm mode -> fall through to PII-masked Tier 1/2 LLM!

    # 2) Tier 2 (Vision) for scanned PDFs/images AND per-page hybrid for mixed PDFs
    if extracted.used_ocr and use_vision_for_scans and extracted.page_images:
        digital_pages_text = [p.text for p in extracted.digital_pages if p.text.strip()]
        digital_header_hint = "\n".join(digital_pages_text[:2]) if digital_pages_text else ""

        primary = _get_parser()
        winning_parser = primary
        response, quality, llm_stats = primary.parse_images_with_quality(
            page_images=extracted.page_images,
            categories=categories,
            fallback_currency=account_currency,
            prompt_strategy=prompt_strategy,
            deadline_monotonic=deadline_monotonic,
            extra_header_text=digital_header_hint,
        )
        total_chunks = int(llm_stats.get("total_chunks", 0))
        valid_chunks = int(llm_stats.get("valid_chunks", 0))
        internal_errors = list(llm_stats.get("internal_errors") or [])
        total_llm_calls = int(llm_stats.get("llm_calls", 0))
        vision_failed = total_chunks > 0 and valid_chunks < total_chunks

        # Failover to Tier 2 fallback Vision model if configured and primary failed/degraded
        if vision_failed:
            fb_parser = _get_fallback_parser()
            if fb_parser is not None and fb_parser.supports_vision and not fb_parser.is_circuit_open:
                fb_resp, fb_qual, fb_stats = fb_parser.parse_images_with_quality(
                    page_images=extracted.page_images,
                    categories=categories,
                    fallback_currency=account_currency,
                    prompt_strategy=prompt_strategy,
                    deadline_monotonic=deadline_monotonic,
                    extra_header_text=digital_header_hint,
                )
                total_llm_calls += int(fb_stats.get("llm_calls", 0))
                internal_errors.extend(fb_stats.get("internal_errors") or [])
                fb_total = int(fb_stats.get("total_chunks", 0))
                fb_valid = int(fb_stats.get("valid_chunks", 0))
                primary_eff = compute_effective_score(
                    quality, tier_weight=TIER_WEIGHT_PRIMARY_LLM, valid_chunks=valid_chunks, total_chunks=max(1, total_chunks)
                )
                fb_eff = compute_effective_score(
                    fb_qual, tier_weight=TIER_WEIGHT_FALLBACK_LLM, valid_chunks=fb_valid, total_chunks=max(1, fb_total)
                )
                if fb_eff > primary_eff:
                    response, quality, llm_stats = fb_resp, fb_qual, fb_stats
                    winning_parser = fb_parser
                    total_chunks, valid_chunks = fb_total, fb_valid
                    vision_failed = total_chunks > 0 and valid_chunks < total_chunks

        # Per-page hybrid merge for mixed PDFs: parse digital pages deterministically (or via text LLM)
        # without ever rendering those digital pages to JPEG!
        route_name = "llm_vision"
        if extracted.is_mixed_pdf and digital_pages_text:
            digital_full = "\n\n".join(digital_pages_text)
            dig_resp, _dig_qual = parse_deterministic(
                digital_full,
                categories=categories,
                fallback_currency=account_currency,
            )
            if not dig_resp.operations and not winning_parser.is_circuit_open and (deadline_monotonic - time.monotonic()) > 10.0:
                masked_dig, _ = _mask_pages_for_llm(digital_pages_text)
                dig_llm_resp, _dig_llm_q, dig_stats = winning_parser.parse_pages_with_quality(
                    pages=masked_dig,
                    categories=categories,
                    fallback_currency=account_currency,
                    chunk_size=chunk_size,
                    prompt_strategy=prompt_strategy,
                    deadline_monotonic=deadline_monotonic,
                )
                total_llm_calls += int(dig_stats.get("llm_calls", 0))
                if dig_llm_resp.operations:
                    dig_resp = dig_llm_resp

            if dig_resp.operations:
                route_name = "mixed_hybrid_vision"
                combined_raw = [_parsed_op_to_raw_txn(op) for op in dig_resp.operations] + [
                    _parsed_op_to_raw_txn(op) for op in response.operations
                ]
                det_bank, det_cur = detect_bank_and_currency(digital_full, account_currency)
                det_open, det_close = extract_opening_and_closing_balances(digital_full)
                det_p_from, det_p_to = extract_period(digital_full)
                merged_bank = det_bank or dig_resp.bank_name or response.bank_name
                merged_cur = dig_resp.currency or response.currency or det_cur
                merged_tz = detect_statement_timezone(merged_bank, digital_full) or response.statement_timezone
                response, quality = normalize_and_validate(
                    raw_operations=combined_raw,
                    categories=categories,
                    fallback_currency=account_currency,
                    bank_name=merged_bank,
                    header_currency=merged_cur,
                    statement_timezone=merged_tz,
                    period_from=det_p_from or (str(response.period_from) if response.period_from else None),
                    period_to=det_p_to or (str(response.period_to) if response.period_to else None),
                    opening_balance=det_open if det_open is not None else response.summary.opening_balance,
                    closing_balance=det_close if det_close is not None else response.summary.closing_balance,
                )

        # Tier 3 local OCR + deterministic / text-LLM rescue if Vision returned 0 ops (respecting deadline!)
        if len(response.operations) == 0 and vision_failed and (deadline_monotonic - time.monotonic()) > 6.0:
            ocr_doc = extract_document(file_bytes, filename, include_ocr_text=True, render_images=False)
            ocr_resp, ocr_qual = parse_deterministic(
                ocr_doc.full_text, categories=categories, fallback_currency=account_currency
            )
            if ocr_resp.operations:
                cat_stats = categorize_operations(ocr_resp.operations, categories, llm_categorizer=None)
                meta = _build_meta(
                    extracted,
                    mode=mode,
                    route="ocr_deterministic_rescue",
                    tier=3,
                    quality=ocr_qual,
                    llm_calls=total_llm_calls,
                    pii_masked={"VISUAL_HEADER_REDACTIONS": extracted.visual_pii_redacted},
                    json_validity_rate=0.0,
                    degraded=True,
                    extra=cat_stats,
                )
                return _finalize(
                    ocr_resp,
                    route="ocr_deterministic_rescue",
                    tier=3,
                    quality=ocr_qual,
                    meta=meta,
                    degraded=True,
                    chunks_total=total_chunks,
                    chunks_ok=valid_chunks,
                    fallback_reason="vision_unavailable_ocr_rescue",
                    internal_errors=internal_errors,
                )

            # If local OCR+regex found 0 ops, try a text-only fallback LLM on PII-masked OCR text!
            fb_text_parser = _get_fallback_parser()
            if (
                fb_text_parser is not None
                and not fb_text_parser.is_circuit_open
                and (deadline_monotonic - time.monotonic()) > 8.0
            ):
                masked_ocr, ocr_pii = _mask_pages_for_llm(ocr_doc.pages)
                t_resp, t_qual, t_stats = fb_text_parser.parse_pages_with_quality(
                    pages=masked_ocr,
                    categories=categories,
                    fallback_currency=account_currency,
                    chunk_size=chunk_size,
                    prompt_strategy=prompt_strategy,
                    deadline_monotonic=deadline_monotonic,
                )
                total_llm_calls += int(t_stats.get("llm_calls", 0))
                internal_errors.extend(t_stats.get("internal_errors") or [])
                if t_resp.operations:
                    cat_stats = categorize_operations(
                        t_resp.operations, categories, llm_categorizer=_make_llm_categorizer(fb_text_parser)
                    )
                    total_llm_calls += int(cat_stats["categorizer_llm_calls"])
                    meta = _build_meta(
                        extracted,
                        mode=mode,
                        route="ocr_llm_fallback",
                        tier=2,
                        quality=t_qual,
                        llm_calls=total_llm_calls,
                        pii_masked={**ocr_pii, "VISUAL_HEADER_REDACTIONS": extracted.visual_pii_redacted},
                        json_validity_rate=float(t_stats.get("json_validity_rate", 1.0)),
                        degraded=True,
                        extra={**t_stats, **cat_stats},
                    )
                    return _finalize(
                        t_resp,
                        route="ocr_llm_fallback",
                        tier=2,
                        quality=t_qual,
                        meta=meta,
                        degraded=True,
                        chunks_total=int(t_stats.get("total_chunks", 0)),
                        chunks_ok=int(t_stats.get("valid_chunks", 0)),
                        fallback_reason="vision_failed_ocr_text_llm",
                        internal_errors=internal_errors,
                    )

        cat_fn = None if vision_failed else _make_llm_categorizer(winning_parser)
        cat_stats = categorize_operations(response.operations, categories, llm_categorizer=cat_fn)
        total_llm_calls += int(cat_stats["categorizer_llm_calls"])
        degraded = vision_failed or bool(cat_stats.get("categorizer_llm_failed", False))

        meta = _build_meta(
            extracted,
            mode=mode,
            route=route_name,
            tier=2,
            quality=quality,
            llm_calls=total_llm_calls,
            pii_masked={"VISUAL_HEADER_REDACTIONS": extracted.visual_pii_redacted},
            json_validity_rate=float(llm_stats.get("json_validity_rate", 1.0)),
            degraded=degraded,
            extra={**llm_stats, **cat_stats},
        )
        return _finalize(
            response,
            route=route_name,
            tier=2,
            quality=quality,
            meta=meta,
            degraded=degraded,
            chunks_total=total_chunks,
            chunks_ok=valid_chunks,
            fallback_reason="vision_partial" if vision_failed else None,
            internal_errors=internal_errors,
        )

    # 3) Explicit baseline mode (offline deterministic)
    if mode == "baseline":
        response, quality = parse_deterministic(
            extracted.full_text,
            categories=categories,
            fallback_currency=account_currency,
        )
        cat_stats = categorize_operations(response.operations, categories, llm_categorizer=None)
        meta = _build_meta(
            extracted,
            mode="baseline",
            route="regex_baseline",
            tier=0,
            quality=quality,
            llm_calls=0,
            pii_masked={},
            extra=cat_stats,
        )
        return _finalize(response, route="regex_baseline", tier=0, quality=quality, meta=meta)

    # 4) Tier 0: Universal Deterministic Fast-Path (0 ms LLM extraction, unmasked local text)
    candidates: list[_TierCandidate] = []
    fast_response: StatementParseResponse | None = None
    fast_quality: QualityReport | None = None

    if mode == "hybrid" and not extracted.used_ocr and extracted.file_kind == "pdf":
        fast_response, fast_quality = parse_deterministic(
            extracted.full_text,
            categories=categories,
            fallback_currency=account_currency,
        )
        if fast_quality.accepted_for_fast_path:
            fast_llm_cat = _make_llm_categorizer() if settings.fast_path_llm_categorize else None
            cat_stats = categorize_operations(
                fast_response.operations,
                categories,
                llm_categorizer=fast_llm_cat,
            )
            cat_failed = bool(cat_stats.get("categorizer_llm_failed", False))
            meta = _build_meta(
                extracted,
                mode="hybrid",
                route="regex_fast_path",
                tier=0,
                quality=fast_quality,
                llm_calls=int(cat_stats["categorizer_llm_calls"]),
                pii_masked={},
                degraded=cat_failed,
                extra=cat_stats,
            )
            return _finalize(
                fast_response,
                route="regex_fast_path",
                tier=0,
                quality=fast_quality,
                meta=meta,
                degraded=cat_failed,
                fallback_reason="categorizer_skipped" if cat_failed else None,
                suppress_review_notice=True,
            )

        if fast_response.operations:
            candidates.append(
                _TierCandidate(
                    tier=3,
                    route="regex_fallback_on_llm_error",
                    response=fast_response,
                    quality=fast_quality,
                    effective_score=compute_effective_score(fast_quality, tier_weight=TIER_WEIGHT_DETERMINISTIC),
                    degraded=True,
                    llm_calls=0,
                    chunks_total=0,
                    chunks_ok=0,
                    internal_errors=[],
                    extra={},
                    parser=None,
                )
            )

        logger.info(
            json.dumps(
                {
                    "event": "fast_path_skipped",
                    "filename": filename,
                    "bank_name": fast_response.bank_name,
                    "ops_count": len(fast_response.operations),
                    "quality_score": fast_quality.score,
                    "reasons": fast_quality.reasons,
                    "verified": fast_response.summary.is_balance_verified,
                },
                ensure_ascii=False,
            )
        )

    # 5) Mask PII strictly before sending text to external LLMs
    masked_pages, pii_totals = _mask_pages_for_llm(extracted.pages)
    all_internal_errors: list[str] = []
    total_llm_calls = 0

    # 6) Tier 1: Primary Text LLM
    primary_parser = _get_parser()
    primary_had_errors = True
    primary_total_chunks = 0
    primary_valid_chunks = 0

    if not primary_parser.is_circuit_open:
        t1_resp, t1_qual, t1_stats = primary_parser.parse_pages_with_quality(
            pages=masked_pages,
            categories=categories,
            fallback_currency=account_currency,
            chunk_size=chunk_size,
            prompt_strategy=prompt_strategy,
            deadline_monotonic=deadline_monotonic,
        )
        primary_total_chunks = int(t1_stats.get("total_chunks", 0))
        primary_valid_chunks = int(t1_stats.get("valid_chunks", 0))
        total_llm_calls += int(t1_stats.get("llm_calls", 0))
        t1_errs = list(t1_stats.get("internal_errors") or [])
        all_internal_errors.extend(t1_errs)
        primary_had_errors = primary_total_chunks > 0 and primary_valid_chunks < primary_total_chunks
        t1_route = "ocr_llm_fallback" if extracted.used_ocr else ("llm_text_fallback" if mode == "hybrid" else "llm_text")

        candidates.append(
            _TierCandidate(
                tier=1,
                route=t1_route,
                response=t1_resp,
                quality=t1_qual,
                effective_score=compute_effective_score(
                    t1_qual,
                    tier_weight=TIER_WEIGHT_PARTIAL_LLM if primary_had_errors else TIER_WEIGHT_PRIMARY_LLM,
                    valid_chunks=primary_valid_chunks,
                    total_chunks=max(1, primary_total_chunks),
                ),
                degraded=primary_had_errors,
                llm_calls=int(t1_stats.get("llm_calls", 0)),
                chunks_total=primary_total_chunks,
                chunks_ok=primary_valid_chunks,
                internal_errors=t1_errs,
                extra=t1_stats,
                parser=primary_parser,
            )
        )
    else:
        all_internal_errors.append("tier1_circuit_open")

    # 7) Tier 2: Secondary / Fallback Text LLM when Tier 1 circuit is open, errored, or low-quality
    need_tier2 = primary_had_errors or (
        candidates and candidates[-1].tier == 1 and candidates[-1].quality.score < 0.70
    )
    if need_tier2:
        fb_parser = _get_fallback_parser()
        if fb_parser is not None and not fb_parser.is_circuit_open:
            t2_resp, t2_qual, t2_stats = fb_parser.parse_pages_with_quality(
                pages=masked_pages,
                categories=categories,
                fallback_currency=account_currency,
                chunk_size=chunk_size,
                prompt_strategy=prompt_strategy,
                deadline_monotonic=deadline_monotonic,
            )
            t2_total = int(t2_stats.get("total_chunks", 0))
            t2_valid = int(t2_stats.get("valid_chunks", 0))
            total_llm_calls += int(t2_stats.get("llm_calls", 0))
            t2_errs = list(t2_stats.get("internal_errors") or [])
            all_internal_errors.extend(t2_errs)
            t2_had_errors = t2_total > 0 and t2_valid < t2_total

            candidates.append(
                _TierCandidate(
                    tier=2,
                    route="llm_fallback_model",
                    response=t2_resp,
                    quality=t2_qual,
                    effective_score=compute_effective_score(
                        t2_qual,
                        tier_weight=TIER_WEIGHT_PARTIAL_LLM if t2_had_errors else TIER_WEIGHT_FALLBACK_LLM,
                        valid_chunks=t2_valid,
                        total_chunks=max(1, t2_total),
                    ),
                    degraded=t2_had_errors,
                    llm_calls=int(t2_stats.get("llm_calls", 0)),
                    chunks_total=t2_total,
                    chunks_ok=t2_valid,
                    internal_errors=t2_errs,
                    extra=t2_stats,
                    parser=fb_parser,
                )
            )

    # 8) Select best candidate (clean LLM beats rejected Tier 0; degraded tiers compare by completeness)
    if not candidates:
        empty_resp, empty_qual = parse_deterministic("", categories=categories, fallback_currency=account_currency)
        meta = _build_meta(
            extracted,
            mode=mode,
            route="llm_unavailable_empty",
            tier=3,
            quality=empty_qual,
            llm_calls=total_llm_calls,
            pii_masked=pii_totals,
            json_validity_rate=0.0,
            degraded=True,
        )
        return _finalize(
            empty_resp,
            route="llm_unavailable_empty",
            tier=3,
            quality=empty_qual,
            meta=meta,
            degraded=True,
            fallback_reason="all_tiers_unavailable",
            internal_errors=all_internal_errors,
        )

    best = _select_best_candidate(candidates)

    # Pass the WINNING healthy parser (e.g., fb_parser on Tier 2 failover!) to categorizer
    allow_llm_cat = (best.tier in {1, 2}) and not best.degraded
    cat_stats = categorize_operations(
        best.response.operations,
        categories,
        llm_categorizer=_make_llm_categorizer(best.parser) if allow_llm_cat else None,
    )
    total_llm_calls += int(cat_stats["categorizer_llm_calls"])
    final_degraded = best.degraded or bool(cat_stats.get("categorizer_llm_failed", False))

    fallback_reason: str | None = None
    if best.tier == 3:
        fallback_reason = "deterministic_rescue_on_llm_error"
    elif best.tier == 2:
        fallback_reason = "secondary_model_failover"
    elif best.degraded:
        fallback_reason = "partial_llm_chunks"

    meta = _build_meta(
        extracted,
        mode=mode,
        route=best.route,
        tier=best.tier,
        quality=best.quality,
        llm_calls=total_llm_calls,
        pii_masked=pii_totals,
        json_validity_rate=float(best.extra.get("json_validity_rate", 0.0 if best.tier == 3 else 1.0)),
        degraded=final_degraded,
        extra={**best.extra, **cat_stats},
    )
    return _finalize(
        best.response,
        route=best.route,
        tier=best.tier,
        quality=best.quality,
        meta=meta,
        degraded=final_degraded,
        chunks_total=best.chunks_total or primary_total_chunks,
        chunks_ok=best.chunks_ok or primary_valid_chunks,
        fallback_reason=fallback_reason,
        internal_errors=all_internal_errors,
    )
