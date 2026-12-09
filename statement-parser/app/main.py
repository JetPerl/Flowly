import json
import logging
import time
from typing import Annotated, Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.ingestion.document_extractor import StatementValidationError
from app.orchestration.pipeline import parse_statement_bytes
from app.schemas import CategoryInput, HealthResponse, StatementParseResponse

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("statement-parser")

app = FastAPI(
    title="Flowly Statement Parser",
    version="0.4.0",
    description="Hybrid bank statement extraction service (Deterministic Fast-Path + Resilient Multi-Tier LLM/Vision)",
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - start) * 1000, 2)

    logger.info(
        json.dumps(
            {
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
                "model": settings.llm_model,
            },
            ensure_ascii=False,
        )
    )
    return response


@app.get("/health", response_model=HealthResponse, tags=["system"])
async def health_check() -> HealthResponse:
    return HealthResponse(status="ok", llm_model=settings.llm_model)


@app.post("/api/v1/parse/statement", response_model=StatementParseResponse, tags=["parser"])
async def parse_statement(
    file: Annotated[UploadFile, File(description="Bank statement file (PDF, CSV, or image)")],
    account_currency: Annotated[str, Form()] = "BYN",
    categories_json: Annotated[str, Form()] = "[]",
    mode: Annotated[Literal["hybrid", "llm", "baseline"], Form()] = "hybrid",
    prompt_strategy: Annotated[Literal["few_shot", "zero_shot"], Form()] = "zero_shot",
) -> StatementParseResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Файл выписки не передан")

    # Enforce upload size limit without reading unbounded memory
    chunks: list[bytes] = []
    total_size = 0
    max_bytes = settings.max_upload_bytes
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            raise HTTPException(status_code=413, detail="Размер файла превышает допустимый предел (20 МБ)")
        chunks.append(chunk)
    file_bytes = b"".join(chunks)

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Передан пустой файл")

    try:
        raw_categories = json.loads(categories_json)
        categories = [CategoryInput.model_validate(item) for item in raw_categories]
    except (json.JSONDecodeError, ValidationError, TypeError) as exc:
        logger.warning("Invalid categories_json payload: %s", exc)
        raise HTTPException(status_code=422, detail="Некорректный список категорий") from exc

    try:
        response, meta = await run_in_threadpool(
            parse_statement_bytes,
            file_bytes=file_bytes,
            filename=file.filename,
            categories=categories,
            account_currency=account_currency,
            mode=mode,
            prompt_strategy=prompt_strategy,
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
