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

from app.banks.detector import detect_bank_and_currency, detect_statement_timezone
from app.banks.normalizers import split_header_and_operation_lines
from app.core.config import settings
from app.domain.models import QualityReport, SignSource
from app.llm.chunker import chunk_lines, deduplicate_boundary_operations
from app.llm.prompts import (
    FEW_SHOT_EXAMPLES,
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


def _is_transient_status(exc: Exception) -> bool:
    if isinstance(exc, (InternalServerError, APITimeoutError, APIConnectionError)):
        return True
    if isinstance(exc, APIStatusError):
        return exc.status_code in {408, 429, 500, 502, 503, 504}
    return False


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
        if not self.breaker.allow_request():
            return None, False, "circuit_open"

        last_error: str | None = None
        extra_kwargs = self._build_request_kwargs()
        attempts = max(1, max_attempts if max_attempts is not None else self.max_retries)
        limiter = get_concurrency_limiter()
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
            c for c in categories if c.name.strip().lower() not in {"без категории", "uncategorized", "другое", "other"}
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
        effective_currency = detected_cur or fallback_currency
        internal_errors: list[str] = []

        if self.is_local_ollama:
            effective_chunk = min(chunk_size, 10)
            effective_max_chars = max_chunk_chars
        elif self.is_gemini:
            # Large context window: fit typical 30-80 op statements in 1 single LLM call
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

            def _process_indexed_chunk(item: tuple[int, list[str]]) -> tuple[Any, bool, str | None]:
                idx, lines_batch = item
                if idx == 0:
                    user_prompt = (
                        f"Bank: {detected_bank or 'unknown'} | Default currency: {effective_currency}\n"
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

                hdr_hint = f" | Columns: {table_header}" if table_header else ""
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

            for idx in range(len(chunks)):
                parsed_res, ok, err = results[idx]
                if not ok:
                    internal_errors.append(f"chunk_{idx + 1}_of_{len(chunks)}:{err}")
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

        raw_ops = deduplicate_boundary_operations(indexed_raw_ops)

        doc_currency = (header.currency if header and header.currency else effective_currency).upper()
        bank_name = detected_bank or (header.bank_name if header else None)
        closing_balance = (
            header.closing_balance if header and header.closing_balance is not None else tail_closing_balance
        )
        period_to = header.period_to if header and header.period_to else tail_period_to

        response, quality = normalize_and_validate(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=effective_currency,
            bank_name=bank_name,
            header_currency=doc_currency,
            statement_timezone=statement_tz,
            period_from=header.period_from if header else None,
            period_to=period_to,
            opening_balance=header.opening_balance if header else None,
            closing_balance=closing_balance,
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

    def parse_pages(
        self,
        pages: list[str],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        chunk_size: int = 75,
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        max_chunk_chars: int = 2800,
    ) -> tuple[StatementParseResponse, dict]:
        response, _quality, stats = self.parse_pages_with_quality(
            pages=pages,
            categories=categories,
            fallback_currency=fallback_currency,
            chunk_size=chunk_size,
            prompt_strategy=prompt_strategy,
            max_chunk_chars=max_chunk_chars,
        )
        return response, stats

    def parse_images_with_quality(
        self,
        page_images: list[bytes],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        pages_per_call: int = 3,
        deadline_monotonic: float | None = None,
    ) -> tuple[StatementParseResponse, QualityReport, dict]:
        internal_errors: list[str] = []
        indexed_raw_ops: list[tuple[int, dict]] = []
        header: RawStatementHeader | None = None
        tail_closing_balance: float | None = None
        tail_period_to: str | None = None
        valid_calls = 0
        total_calls = 0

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
            text_part = build_vision_user_prompt(is_first_batch=(idx == 0), fallback_currency=fallback_currency)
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

        for idx in range(len(batches)):
            parsed_res, ok, err = results[idx]
            if not ok:
                internal_errors.append(f"vision_batch_{idx + 1}_of_{len(batches)}:{err}")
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

        raw_ops = deduplicate_boundary_operations(indexed_raw_ops)
        doc_currency = (header.currency if header and header.currency else fallback_currency).upper()
        bank_name = header.bank_name if header else None
        closing_balance = (
            header.closing_balance if header and header.closing_balance is not None else tail_closing_balance
        )
        period_to = header.period_to if header and header.period_to else tail_period_to

        response, quality = normalize_and_validate(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=bank_name,
            header_currency=doc_currency,
            period_from=header.period_from if header else None,
            period_to=period_to,
            opening_balance=header.opening_balance if header else None,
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

    def parse_images(
        self,
        page_images: list[bytes],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        pages_per_call: int = 3,
    ) -> tuple[StatementParseResponse, dict]:
        response, _quality, stats = self.parse_images_with_quality(
            page_images=page_images,
            categories=categories,
            fallback_currency=fallback_currency,
            prompt_strategy=prompt_strategy,
            pages_per_call=pages_per_call,
        )
        return response, stats


__all__ = ["FEW_SHOT_EXAMPLES", "LLMStatementParser", "model_supports_vision"]
