import json
import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.core.auth import verify_service_jwt
from app.core.config import settings
from app.core.currency import is_valid_iso_currency
from app.ingestion.document_extractor import (
    StatementValidationError,
    shutdown_ocr_executor,
)
from app.llm.extractor import close_shared_clients
from app.llm.resilience import shutdown_resilience_resources
from app.orchestration.pipeline import parse_statement_bytes
from app.schemas import CategoryInput, HealthResponse, StatementParseResponse

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("statement-parser")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    if not settings.keycloak_issuer_uri:
        logger.info(json.dumps({"event": "startup", "keycloak_auth": "disabled"}))
    else:
        logger.info(
            json.dumps(
                {
                    "event": "startup",
                    "keycloak_auth": "enabled",
                    "allowed_client": settings.keycloak_allowed_client_id,
                }
            )
        )
    try:
        yield
    finally:
        close_shared_clients()
        shutdown_resilience_resources()
        shutdown_ocr_executor()


app = FastAPI(
    title="Flowly Statement Parser",
    version="0.5.0",
    description="Universal hybrid bank statement extraction service (Data-Driven Tier 0 + Resilient Multi-Tier LLM/Vision)",
    lifespan=lifespan,
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        payload = {
            "method": request.method,
            "path": request.url.path,
            "status_code": status_code,
            "duration_ms": duration_ms,
        }
        if request.url.path != "/health":
            payload["model"] = settings.llm_model
        logger.info(json.dumps(payload, ensure_ascii=False))


@app.get("/health", response_model=HealthResponse, tags=["system"])
async def health_check() -> HealthResponse:
    return HealthResponse(status="ok", llm_model=settings.llm_model)


@app.post(
    "/api/v1/parse/statement",
    response_model=StatementParseResponse,
    tags=["parser"],
    dependencies=[Depends(verify_service_jwt)],
)
async def parse_statement(
    file: Annotated[UploadFile, File(description="Bank statement file (PDF, CSV, XLSX, or image)")],
    account_currency: Annotated[str, Form()] = "BYN",
    categories_json: Annotated[str, Form()] = "[]",
    mode: Annotated[Literal["hybrid", "llm", "baseline"], Form()] = "hybrid",
    prompt_strategy: Annotated[Literal["few_shot", "zero_shot"], Form()] = "zero_shot",
) -> StatementParseResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Файл выписки не передан")

    if not is_valid_iso_currency(account_currency):
        raise HTTPException(status_code=422, detail="Некорректный ISO-код валюты счёта")

    # Enforce upload size limit without reading unbounded memory
    chunks: list[bytes] = []
    total_size = 0
    max_bytes = settings.max_upload_bytes
    max_mb = max(1, round(max_bytes / (1024 * 1024)))
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Размер файла превышает допустимый предел ({max_mb} МБ)",
            )
        chunks.append(chunk)
    file_bytes = b"".join(chunks)

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Передан пустой файл")

    try:
        raw_categories = json.loads(categories_json)
        if not isinstance(raw_categories, list):
            raise TypeError("categories_json must be a JSON array")
        if len(raw_categories) > settings.max_categories:
            raise HTTPException(
                status_code=422,
                detail=f"Слишком много категорий (максимум {settings.max_categories})",
            )
        categories = [CategoryInput.model_validate(item) for item in raw_categories]
    except HTTPException:
        raise
    except (json.JSONDecodeError, ValidationError, TypeError) as exc:
        logger.warning("Invalid categories_json payload: %s", exc)
        raise HTTPException(status_code=422, detail="Некорректный список категорий") from exc

    # Lock production traffic to hybrid/zero_shot unless debug params are explicitly enabled
    effective_mode: Literal["hybrid", "llm", "baseline"] = mode if settings.allow_debug_params else "hybrid"
    effective_strategy: Literal["few_shot", "zero_shot"] = (
        prompt_strategy if settings.allow_debug_params else "zero_shot"
    )

    try:
        response, meta = await run_in_threadpool(
            parse_statement_bytes,
            file_bytes=file_bytes,
            filename=file.filename,
            categories=categories,
            account_currency=account_currency.strip().upper(),
            mode=effective_mode,
            prompt_strategy=effective_strategy,
        )
    except StatementValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unhandled error parsing statement '%s'", file.filename)
        raise HTTPException(
            status_code=500,
            detail="Не удалось обработать файл выписки. Попробуйте повторить загрузку.",
        ) from exc

    logger.info(json.dumps({"event": "statement_parsed", "filename": file.filename, **meta}, ensure_ascii=False))
    return response
