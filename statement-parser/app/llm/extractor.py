import base64
import json
import logging
import threading
import time
from collections.abc import Callable
from concurrent.futures import as_completed
from typing import Any, Literal

from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    BadRequestError,
    InternalServerError,
    OpenAI,
    OpenAIError,
    PermissionDeniedError,
    RateLimitError,
)
from pydantic import BaseModel, ValidationError

from app.banks.common import extract_opening_and_closing_balances, extract_period
from app.banks.detector import detect_bank_and_currency, detect_statement_timezone
from app.banks.normalizers import split_header_and_operation_lines
from app.core.config import settings
from app.core.dates import detect_us_date_order
from app.domain.models import QualityReport, SignSource
from app.enrichment.rules import GENERIC_CATEGORY_NAMES
from app.llm.chunker import chunk_lines, deduplicate_boundary_operations
from app.llm.prompts import (
    build_categorization_prompt,
    build_extraction_prompt,
    build_vision_user_prompt,
)
from app.llm.resilience import (
    compute_backoff_seconds,
    get_circuit_breaker,
    get_concurrency_limiter,
    get_shared_llm_executor,
    parse_retry_after_seconds,
)
from app.llm.schemas import (
    RawChunkExtraction,
    RawFullStatementExtraction,
    RawMerchantCategorizationBatch,
    RawStatementHeader,
)
from app.normalization.normalizer import normalize_and_validate
from app.schemas import CategoryInput, StatementParseResponse

logger = logging.getLogger("statement-parser.llm")

_CLIENT_POOL: dict[tuple[str, str, int], OpenAI] = {}
_CLIENT_POOL_LOCK = threading.Lock()


def model_supports_vision(model_name: str, base_url: str) -> bool:
    """Single source of truth for Vision model capability detection."""
    if "generativelanguage.googleapis.com" in base_url.lower() or model_name.lower().startswith("gemini"):
        return True
    model_low = model_name.lower()
    return any(tag in model_low for tag in ("gpt-4o", "gpt-5", "claude-3", "claude-4", "vl", "vision"))


def _get_shared_client(base_url: str, api_key: str, timeout: int) -> OpenAI:
    effective_timeout = max(10, int(timeout))
    key = (base_url, api_key, effective_timeout)
    with _CLIENT_POOL_LOCK:
        client = _CLIENT_POOL.get(key)
        if client is None:
            client = OpenAI(base_url=base_url, api_key=api_key, timeout=effective_timeout, max_retries=0)
            _CLIENT_POOL[key] = client
        return client


def close_shared_clients() -> None:
    """Closes pooled OpenAI/httpx clients cleanly on service shutdown."""
    with _CLIENT_POOL_LOCK:
        for client in _CLIENT_POOL.values():
            try:
                client.close()
            except Exception:
                logger.debug("Ignoring error closing OpenAI client", exc_info=True)
        _CLIENT_POOL.clear()


def _is_transient_status(exc: Exception) -> bool:
    if isinstance(exc, (InternalServerError, APITimeoutError, APIConnectionError)):
        return True
    if isinstance(exc, APIStatusError):
        return exc.status_code in {408, 429, 500, 502, 503, 504}
    return False


def _merge_chunk_results(
    results: dict[int, tuple[Any, bool, str | None]],
    total_chunks: int,
    *,
    error_prefix: str,
) -> tuple[
    list[tuple[int, dict]],
    RawStatementHeader | None,
    float | None,
    str | None,
    int,
    list[str],
]:
    """Shared aggregator for parallel text chunks and Vision page batches."""
    indexed_raw_ops: list[tuple[int, dict]] = []
    header: RawStatementHeader | None = None
    tail_closing_balance: float | None = None
    tail_period_to: str | None = None
    valid_calls = 0
    internal_errors: list[str] = []

    for idx in range(total_chunks):
        parsed_res, ok, err = results[idx]
        if not ok:
            internal_errors.append(f"{error_prefix}_{idx + 1}_of_{total_chunks}:{err}")
            continue
        valid_calls += 1
        if idx == 0 and isinstance(parsed_res, RawFullStatementExtraction):
            header = parsed_res.header
            for op in parsed_res.operations:
                indexed_raw_ops.append((idx, {**op.model_dump(), "sign_source": SignSource.LLM}))
        elif isinstance(parsed_res, RawChunkExtraction):
            for op in parsed_res.operations:
                indexed_raw_ops.append((idx, {**op.model_dump(), "sign_source": SignSource.LLM}))
            if parsed_res.closing_balance is not None:
                tail_closing_balance = parsed_res.closing_balance
            if parsed_res.period_to is not None:
                tail_period_to = parsed_res.period_to

    return indexed_raw_ops, header, tail_closing_balance, tail_period_to, valid_calls, internal_errors


class LLMStatementParser:
    def __init__(
        self,
        base_url: str | None = None,
        api_key: str | None = None,
        model: str | None = None,
        timeout: int | None = None,
        max_retries: int | None = None,
        max_concurrency: int | None = None,
    ) -> None:
        self.base_url = base_url or settings.llm_base_url
        self.api_key = api_key or settings.llm_api_key
        self.model = model or settings.llm_model
        self.timeout = int(timeout or settings.llm_timeout_seconds)
        self.max_retries = max_retries if max_retries is not None else settings.llm_max_retries
        self.max_concurrency = max(1, max_concurrency or settings.llm_max_concurrency)
        self.is_local_ollama = "11434" in self.base_url or "ollama" in self.base_url.lower()
        self.is_gemini = (
            "generativelanguage.googleapis.com" in self.base_url.lower()
            or self.model.lower().startswith("gemini")
        )
        self.client = _get_shared_client(
            base_url=self.base_url,
            api_key=self.api_key,
            timeout=self.timeout,
        )
        self.breaker = get_circuit_breaker(self.base_url, self.model)

    @property
    def supports_vision(self) -> bool:
        return model_supports_vision(self.model, self.base_url)

    @property
    def is_circuit_open(self) -> bool:
        return self.breaker.is_open()

    def _build_request_kwargs(self) -> dict[str, Any]:
        model_low = self.model.lower()
        if self.is_local_ollama:
            return {
                "temperature": 0,
                "extra_body": {"options": {"num_ctx": 4096}},
            }
        if self.is_gemini:
            kwargs: dict[str, Any] = {"temperature": 0, "max_completion_tokens": 16384}
            if any(tag in model_low for tag in ("flash", "gemini-2.5", "gemini-3", "gemini-4")):
                kwargs["reasoning_effort"] = "low"
            return kwargs

        kwargs = {"temperature": 0, "max_completion_tokens": 8192}
        if "gpt-oss" in model_low:
            kwargs["reasoning_effort"] = "low"
        elif "qwen3" in model_low and "groq" in self.base_url.lower():
            kwargs["reasoning_effort"] = "none"
        return kwargs

    def _call_structured(
        self,
        system_prompt: str,
        user_content: str | list[dict[str, Any]],
        response_model: type[BaseModel],
        max_attempts: int | None = None,
        request_timeout: float | None = None,
        deadline_monotonic: float | None = None,
    ) -> tuple[BaseModel | None, bool, str | None]:
        with self.breaker.probe() as allowed:
            if not allowed:
                return None, False, "circuit_open"
            return self._call_structured_inner(
                system_prompt=system_prompt,
                user_content=user_content,
                response_model=response_model,
                max_attempts=max_attempts,
                request_timeout=request_timeout,
                deadline_monotonic=deadline_monotonic,
            )

    def _call_structured_inner(
        self,
        system_prompt: str,
        user_content: str | list[dict[str, Any]],
        response_model: type[BaseModel],
        max_attempts: int | None = None,
        request_timeout: float | None = None,
        deadline_monotonic: float | None = None,
    ) -> tuple[BaseModel | None, bool, str | None]:
        last_error: str | None = None
        extra_kwargs = self._build_request_kwargs()
        attempts = max(1, max_attempts if max_attempts is not None else self.max_retries)
        limiter = get_concurrency_limiter(self.base_url, self.model)
        per_req_cap = request_timeout or float(settings.llm_request_timeout_seconds)

        for attempt in range(1, attempts + 1):
            remaining_timeout = per_req_cap
            if deadline_monotonic is not None:
                remaining = deadline_monotonic - time.monotonic()
                if remaining <= 1.5:
                    return None, False, "deadline_exceeded"
                remaining_timeout = min(remaining_timeout, remaining)

            try:
                call_kwargs = dict(extra_kwargs)
                call_kwargs["timeout"] = remaining_timeout

                with limiter.acquire(deadline_monotonic=deadline_monotonic) as granted:
                    if not granted:
                        return None, False, "deadline_exceeded"
                    completion = self.client.chat.completions.parse(
                        model=self.model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_content},
                        ],
                        response_format=response_model,
                        **call_kwargs,
                    )

                parsed = completion.choices[0].message.parsed
                if parsed is not None:
                    self.breaker.record_success()
                    limiter.on_success()
                    return parsed, True, None
                last_error = "empty_parsed_response"
            except (PermissionDeniedError, AuthenticationError) as exc:
                last_error = f"{type(exc).__name__}"
                self.breaker.record_transient_failure(trip_immediately=True)
                logger.error("LLM auth/access error (%s) on %s", type(exc).__name__, self.model)
                return None, False, last_error
            except BadRequestError as exc:
                last_error = f"BadRequestError: {exc}"
                logger.warning("LLM bad request on %s: %s", self.model, exc)
                return None, False, last_error
            except RateLimitError as exc:
                err_low = str(exc).lower()
                limiter.on_overload()
                if "tokens per day" in err_low or "tpd" in err_low or "perday" in err_low:
                    self.breaker.record_transient_failure(trip_immediately=True)
                    logger.error("LLM daily quota exhausted on %s", self.model)
                    return None, False, "daily_rate_limit"
                self.breaker.record_transient_failure()
                last_error = "rate_limit_429"
                if attempt < attempts and not self.breaker.is_open():
                    wait_sec = compute_backoff_seconds(
                        attempt, base=2.0, cap=10.0, retry_after=parse_retry_after_seconds(exc)
                    )
                    if deadline_monotonic is not None and (deadline_monotonic - time.monotonic()) <= wait_sec + 2.0:
                        return None, False, last_error
                    logger.warning("LLM 429 on %s, backing off %.2fs (%d/%d)", self.model, wait_sec, attempt, attempts)
                    time.sleep(wait_sec)
            except (OpenAIError, ValidationError, ValueError) as exc:
                last_error = f"{type(exc).__name__}"
                transient = _is_transient_status(exc)
                if transient:
                    limiter.on_overload()
                    self.breaker.record_transient_failure()
                logger.warning("LLM attempt %d/%d failed on %s (%s): %s", attempt, attempts, self.model, last_error, exc)
                if not transient or attempt >= attempts or self.breaker.is_open():
                    return None, False, last_error
                wait_sec = compute_backoff_seconds(
                    attempt, base=1.2, cap=8.0, retry_after=parse_retry_after_seconds(exc)
                )
                if deadline_monotonic is not None and (deadline_monotonic - time.monotonic()) <= wait_sec + 2.0:
                    return None, False, last_error
                time.sleep(wait_sec)

        return None, False, last_error

    def _run_parallel_batches(
        self,
        items: list[Any],
        worker_fn: Callable[[Any], tuple[Any, bool, str | None]],
    ) -> dict[int, tuple[Any, bool, str | None]]:
        if len(items) <= 1 or self.is_local_ollama:
            results: dict[int, tuple[Any, bool, str | None]] = {}
            for idx, item in enumerate(items):
                if self.breaker.is_open():
                    results[idx] = (None, False, "circuit_open")
                    continue
                try:
                    results[idx] = worker_fn(item)
                except (OpenAIError, ValidationError, ValueError, RuntimeError) as exc:
                    results[idx] = (None, False, type(exc).__name__)
            return results

        executor = get_shared_llm_executor()
        results = {}
        future_to_idx = {executor.submit(worker_fn, item): idx for idx, item in enumerate(items)}
        for future in as_completed(future_to_idx):
            idx = future_to_idx[future]
            try:
                results[idx] = future.result()
            except (OpenAIError, ValidationError, ValueError, RuntimeError) as exc:
                results[idx] = (None, False, type(exc).__name__)
        return results

    def categorize_merchant_groups(
        self,
        groups: list[dict],
        categories: list[CategoryInput],
        deadline_monotonic: float | None = None,
    ) -> dict[str, int | None]:
        if not groups or not categories or self.breaker.is_open():
            return {}
        if deadline_monotonic is not None and (deadline_monotonic - time.monotonic()) < 3.0:
            return {}

        specific_categories = [
            c for c in categories if c.name.strip().lower() not in GENERIC_CATEGORY_NAMES
        ]
        prompt_categories = specific_categories or categories
        system_prompt = build_categorization_prompt(prompt_categories)
        user_prompt = json.dumps(groups, ensure_ascii=False)

        parsed, ok, err = self._call_structured(
            system_prompt,
            user_prompt,
            RawMerchantCategorizationBatch,
            max_attempts=2,
            request_timeout=float(settings.llm_categorize_timeout_seconds),
            deadline_monotonic=deadline_monotonic,
        )
        if not ok or not isinstance(parsed, RawMerchantCategorizationBatch):
            logger.warning("Merchant batch categorization skipped/failed (%s)", err)
            return {}
        return {item.group_key: item.category_id for item in parsed.assignments}

    def parse_pages_with_quality(
        self,
        pages: list[str],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        chunk_size: int = 75,
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        max_chunk_chars: int = 2800,
        deadline_monotonic: float | None = None,
    ) -> tuple[StatementParseResponse, QualityReport, dict]:
        header_text, table_header, op_lines = split_header_and_operation_lines(pages)
        full_doc = "\n".join(pages)
        detected_bank, detected_cur = detect_bank_and_currency(full_doc, fallback_currency)
        statement_tz = detect_statement_timezone(detected_bank, full_doc)
        det_open, det_close = extract_opening_and_closing_balances(full_doc)
        det_p_from, det_p_to = extract_period(full_doc)
        prefer_us_dates = detect_us_date_order(op_lines)
        effective_currency = detected_cur or fallback_currency

        if self.is_local_ollama:
            effective_chunk = min(chunk_size, 10)
            effective_max_chars = max_chunk_chars
        elif self.is_gemini:
            effective_chunk = max(chunk_size, 80)
            effective_max_chars = max(max_chunk_chars, 26000)
        else:
            effective_chunk = min(max(chunk_size, 40), 60)
            effective_max_chars = max(max_chunk_chars, 12000)

        chunks = chunk_lines(op_lines, chunk_size=effective_chunk, max_chunk_chars=effective_max_chars)
        indexed_raw_ops: list[tuple[int, dict]] = []
        header: RawStatementHeader | None = None
        tail_closing_balance: float | None = None
        tail_period_to: str | None = None
        valid_calls = 0
        total_calls = 0
        internal_errors: list[str] = []

        if not chunks:
            if header_text.strip():
                total_calls = 1
                parsed, ok, err = self._call_structured(
                    build_extraction_prompt(prompt_strategy, include_header_rules=True),
                    f"Statement text:\n{header_text}",
                    RawFullStatementExtraction,
                    deadline_monotonic=deadline_monotonic,
                )
                if ok and isinstance(parsed, RawFullStatementExtraction):
                    valid_calls += 1
                    header = parsed.header
                    for op in parsed.operations:
                        indexed_raw_ops.append((0, {**op.model_dump(), "sign_source": SignSource.LLM}))
                else:
                    internal_errors.append(f"header_chunk_failed:{err}")
        else:
            full_prompt = build_extraction_prompt(prompt_strategy, include_header_rules=True)
            chunk_prompt = build_extraction_prompt(prompt_strategy, include_header_rules=False)
            hdr_hint = f" | Columns: {table_header}" if table_header else ""

            def _process_indexed_chunk(item: tuple[int, list[str]]) -> tuple[Any, bool, str | None]:
                idx, lines_batch = item
                if idx == 0:
                    user_prompt = (
                        f"Bank: {detected_bank or 'unknown'} | Default currency: {effective_currency}{hdr_hint}\n"
                        f"Header:\n{header_text}\n\n"
                        "Transactions:\n" + "\n".join(lines_batch)
                    )
                    parsed, ok, err = self._call_structured(
                        full_prompt,
                        user_prompt,
                        RawFullStatementExtraction,
                        deadline_monotonic=deadline_monotonic,
                    )
                    if ok and isinstance(parsed, RawFullStatementExtraction):
                        return parsed, True, None
                    return None, False, err

                user_prompt = (
                    f"Bank: {detected_bank or 'unknown'} | Account currency: {effective_currency}{hdr_hint}\n"
                    + "\n".join(lines_batch)
                )
                parsed, ok, err = self._call_structured(
                    chunk_prompt,
                    user_prompt,
                    RawChunkExtraction,
                    deadline_monotonic=deadline_monotonic,
                )
                if ok and isinstance(parsed, RawChunkExtraction):
                    return parsed, True, None
                return None, False, err

            total_calls = len(chunks)
            results = self._run_parallel_batches(list(enumerate(chunks)), _process_indexed_chunk)
            (
                indexed_raw_ops,
                header,
                tail_closing_balance,
                tail_period_to,
                valid_calls,
                internal_errors,
            ) = _merge_chunk_results(results, len(chunks), error_prefix="chunk")

        # Text chunks are strictly disjoint atomic blocks: do NOT drop legitimate identical same-day purchases
        raw_ops = [op for _, op in indexed_raw_ops]

        doc_currency = (header.currency if header and header.currency else effective_currency).upper()
        bank_name = detected_bank or (header.bank_name if header else None)
        opening_balance = (
            header.opening_balance if header and header.opening_balance is not None else det_open
        )
        # On multi-chunk statements, the final chunk's closing_balance is authoritative over chunk 0
        if len(chunks) > 1 and tail_closing_balance is not None:
            closing_balance: float | None = tail_closing_balance
        elif header and header.closing_balance is not None:
            closing_balance = header.closing_balance
        else:
            closing_balance = tail_closing_balance if tail_closing_balance is not None else det_close

        period_from = (header.period_from if header and header.period_from else det_p_from)
        if len(chunks) > 1 and tail_period_to:
            period_to: str | None = tail_period_to
        elif header and header.period_to:
            period_to = header.period_to
        else:
            period_to = tail_period_to or det_p_to

        response, quality = normalize_and_validate(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=effective_currency,
            bank_name=bank_name,
            header_currency=doc_currency,
            statement_timezone=statement_tz,
            period_from=period_from,
            period_to=period_to,
            opening_balance=opening_balance,
            closing_balance=closing_balance,
            prefer_us_dates=prefer_us_dates,
        )

        stats = {
            "total_chunks": len(chunks),
            "llm_calls": total_calls,
            "valid_chunks": valid_calls,
            "json_validity_rate": round(valid_calls / total_calls, 4) if total_calls > 0 else 1.0,
            "model": self.model,
            "prompt_strategy": prompt_strategy,
            "internal_errors": internal_errors,
        }
        return response, quality, stats

    def parse_images_with_quality(
        self,
        page_images: list[bytes],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        pages_per_call: int = 3,
        deadline_monotonic: float | None = None,
        extra_header_text: str = "",
    ) -> tuple[StatementParseResponse, QualityReport, dict]:
        batches = [page_images[i : i + pages_per_call] for i in range(0, len(page_images), pages_per_call)]
        if not batches:
            response, quality = normalize_and_validate([], categories, fallback_currency)
            return response, quality, {
                "total_chunks": 0,
                "llm_calls": 0,
                "valid_chunks": 0,
                "json_validity_rate": 1.0,
                "model": self.model,
                "prompt_strategy": prompt_strategy,
                "vision_pages": 0,
                "internal_errors": [],
            }

        full_prompt = build_extraction_prompt(prompt_strategy, include_header_rules=True)
        chunk_prompt = build_extraction_prompt(prompt_strategy, include_header_rules=False)

        def _make_image_parts(batch: list[bytes]) -> list[dict[str, Any]]:
            return [
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{base64.b64encode(img).decode('ascii')}"},
                }
                for img in batch
            ]

        def _process_vision_batch(item: tuple[int, list[bytes]]) -> tuple[Any, bool, str | None]:
            idx, batch = item
            text_part = build_vision_user_prompt(
                is_first_batch=(idx == 0),
                fallback_currency=fallback_currency,
                header_hint=extra_header_text if idx == 0 else "",
            )
            if idx == 0:
                parsed, ok, err = self._call_structured(
                    full_prompt,
                    [{"type": "text", "text": text_part}, *_make_image_parts(batch)],
                    RawFullStatementExtraction,
                    deadline_monotonic=deadline_monotonic,
                )
                if ok and isinstance(parsed, RawFullStatementExtraction):
                    return parsed, True, None
                return None, False, err

            parsed, ok, err = self._call_structured(
                chunk_prompt,
                [{"type": "text", "text": text_part}, *_make_image_parts(batch)],
                RawChunkExtraction,
                deadline_monotonic=deadline_monotonic,
            )
            if ok and isinstance(parsed, RawChunkExtraction):
                return parsed, True, None
            return None, False, err

        total_calls = len(batches)
        results = self._run_parallel_batches(list(enumerate(batches)), _process_vision_batch)
        (
            indexed_raw_ops,
            header,
            tail_closing_balance,
            tail_period_to,
            valid_calls,
            internal_errors,
        ) = _merge_chunk_results(results, len(batches), error_prefix="vision_batch")

        raw_ops = deduplicate_boundary_operations(indexed_raw_ops, boundary_window=1)

        det_bank, det_cur = (
            detect_bank_and_currency(extra_header_text, fallback_currency)
            if extra_header_text.strip()
            else (None, fallback_currency)
        )
        det_open, det_close = (
            extract_opening_and_closing_balances(extra_header_text)
            if extra_header_text.strip()
            else (None, None)
        )
        det_p_from, det_p_to = extract_period(extra_header_text) if extra_header_text.strip() else (None, None)

        doc_currency = (header.currency if header and header.currency else det_cur).upper()
        bank_name = det_bank or (header.bank_name if header else None)
        statement_tz = detect_statement_timezone(bank_name, extra_header_text)

        opening_balance = (
            header.opening_balance if header and header.opening_balance is not None else det_open
        )
        if len(batches) > 1 and tail_closing_balance is not None:
            closing_balance: float | None = tail_closing_balance
        elif header and header.closing_balance is not None:
            closing_balance = header.closing_balance
        else:
            closing_balance = tail_closing_balance if tail_closing_balance is not None else det_close

        period_from = (header.period_from if header and header.period_from else det_p_from)
        if len(batches) > 1 and tail_period_to:
            period_to: str | None = tail_period_to
        elif header and header.period_to:
            period_to = header.period_to
        else:
            period_to = tail_period_to or det_p_to

        response, quality = normalize_and_validate(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=bank_name,
            header_currency=doc_currency,
            statement_timezone=statement_tz,
            period_from=period_from,
            period_to=period_to,
            opening_balance=opening_balance,
            closing_balance=closing_balance,
        )

        stats = {
            "total_chunks": len(batches),
            "llm_calls": total_calls,
            "valid_chunks": valid_calls,
            "json_validity_rate": round(valid_calls / total_calls, 4) if total_calls > 0 else 1.0,
            "model": self.model,
            "prompt_strategy": prompt_strategy,
            "vision_pages": len(page_images),
            "internal_errors": internal_errors,
        }
        return response, quality, stats


__all__ = ["LLMStatementParser", "close_shared_clients", "model_supports_vision"]
