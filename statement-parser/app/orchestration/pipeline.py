import json
import logging
import time
from dataclasses import dataclass
from typing import Literal

from app.banks.moneyflow_csv import parse_money_flow_csv_with_quality
from app.banks.registry import parse_deterministic
from app.core.config import settings
from app.domain.models import QualityReport
from app.enrichment.categorizer import categorize_operations
from app.ingestion.document_extractor import ExtractedDocument, extract_document
from app.llm.extractor import LLMStatementParser, model_supports_vision
from app.orchestration.cache import build_cache_key, single_flight, statement_cache
from app.privacy.pii_masker import mask_pii
from app.schemas import (
    CategoryInput,
    NoticeSeverity,
    ParseDiagnostics,
    ParseNotice,
    StatementParseResponse,
)
from app.validation.quality import compute_effective_score

logger = logging.getLogger("statement-parser.pipeline")

# Explicit tier routing weights (Tier 0 -> Tier 1 -> Tier 2 -> Tier 3)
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
        )
        cached = statement_cache.get(cache_key)
        if cached is not None:
            return cached

    def _execute() -> tuple[StatementParseResponse, dict]:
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
        if degraded and response.operations:
            _add_calm_review_notice(response)

        # Never cache degraded/partial parses so transient 503s do not poison the cache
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

    extracted = extract_document(
        file_bytes,
        filename,
        include_ocr_text=include_ocr_text,
        render_images=use_vision_for_scans,
    )

    # 1) Tier 0: CSV fast-path (Money Flow + universal bank CSV)
    if extracted.file_kind == "csv":
        response, quality = parse_money_flow_csv_with_quality(
            extracted.full_text,
            categories=categories,
            fallback_currency=account_currency,
        )
        cat_stats = categorize_operations(
            response.operations,
            categories,
            llm_categorizer=_make_llm_categorizer() if settings.fast_path_llm_categorize and mode == "hybrid" else None,
        )
        meta = _build_meta(
            extracted,
            mode=mode,
            route="csv_deterministic",
            tier=0,
            quality=quality,
            llm_calls=int(cat_stats["categorizer_llm_calls"]),
            pii_masked={},
            extra=cat_stats,
        )
        return _finalize(response, route="csv_deterministic", tier=0, quality=quality, meta=meta)

    # 2) Tier 2 (Vision) for truly scanned PDFs/images, with Tier 3 OCR rescue on failure
    if extracted.used_ocr and use_vision_for_scans and extracted.page_images:
        primary = _get_parser()
        response, quality, llm_stats = primary.parse_images_with_quality(
            page_images=extracted.page_images,
            categories=categories,
            fallback_currency=account_currency,
            prompt_strategy=prompt_strategy,
            deadline_monotonic=deadline_monotonic,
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
                    total_chunks, valid_chunks = fb_total, fb_valid
                    vision_failed = total_chunks > 0 and valid_chunks < total_chunks

        # Tier 3 local OCR + deterministic rescue if Vision returned 0 operations
        if len(response.operations) == 0 and vision_failed:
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

        cat_fn = None if vision_failed else _make_llm_categorizer(primary)
        cat_stats = categorize_operations(response.operations, categories, llm_categorizer=cat_fn)
        total_llm_calls += int(cat_stats["categorizer_llm_calls"])
        degraded = vision_failed or bool(cat_stats.get("categorizer_llm_failed", False))

        meta = _build_meta(
            extracted,
            mode=mode,
            route="llm_vision",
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
            route="llm_vision",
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

    # 4) Tier 0: Hybrid Deterministic Fast-Path (0 ms LLM extraction, unmasked local text)
    candidates: list[_TierCandidate] = []
    fast_response: StatementParseResponse | None = None
    fast_quality: QualityReport | None = None

    if mode == "hybrid" and not extracted.used_ocr:
        fast_response, fast_quality = parse_deterministic(
            extracted.full_text,
            categories=categories,
            fallback_currency=account_currency,
        )
        if fast_quality.accepted_for_fast_path:
            # Optional best-effort LLM categorization for unknown merchants; never fails/degrades fast-path parse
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
            # Do not attach alarming review notice on a verified Tier 0 parse just because optional categorizer skipped
            fast_response.parse_route = "regex_fast_path"
            fast_response.quality_score = fast_quality.score
            fast_response.diagnostics = ParseDiagnostics(
                route="regex_fast_path",
                tier=0,
                degraded=cat_failed,
                quality_score=fast_quality.score,
                llm_calls=int(cat_stats["categorizer_llm_calls"]),
                fallback_reason="categorizer_skipped" if cat_failed else None,
            )
            if cache_key is not None and not cat_failed:
                statement_cache.set(cache_key, fast_response, meta)
            return fast_response, {**meta, "cache_hit": False, "cache_skipped": cat_failed}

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
                )
            )

    # 8) Select best candidate using completeness-weighted score (fixes partial 1/6 LLM overwriting complete Tier 0)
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

    best = max(candidates, key=lambda c: (c.effective_score, len(c.response.operations), -c.tier))

    # Avoid hammering a dead/degraded LLM with categorization calls right after extraction failed
    allow_llm_cat = (best.tier in {1, 2}) and not best.degraded
    cat_stats = categorize_operations(
        best.response.operations,
        categories,
        llm_categorizer=_make_llm_categorizer() if allow_llm_cat else None,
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
