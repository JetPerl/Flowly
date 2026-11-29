import json
import logging
import time
from typing import Annotated, Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from pydantic import ValidationError

from app.config import settings
from app.schemas import CategoryInput, HealthResponse, StatementParseResponse
from app.services.pipeline import parse_statement_bytes

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("statement-parser")

app = FastAPI(
    title="Flowly Statement Parser",
    version="0.3.0",
    description="Гибридный сервис извлечения операций из банковских выписок (Fast-Path + LLM/Vision + Structured Output)",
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
    file: Annotated[UploadFile, File(description="Выписка в формате PDF, CSV или изображение")],
    account_currency: Annotated[str, Form()] = "BYN",
    categories_json: Annotated[str, Form()] = "[]",
    mode: Annotated[Literal["hybrid", "llm", "baseline"], Form()] = "hybrid",
    prompt_strategy: Annotated[Literal["few_shot", "zero_shot"], Form()] = "zero_shot",
) -> StatementParseResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Файл не передан")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Передан пустой файл")

    try:
        raw_categories = json.loads(categories_json)
        categories = [CategoryInput.model_validate(item) for item in raw_categories]
    except (json.JSONDecodeError, ValidationError, TypeError) as exc:
        raise HTTPException(status_code=422, detail=f"Некорректный categories_json: {exc}") from exc

    try:
        response, meta = parse_statement_bytes(
            file_bytes=file_bytes,
            filename=file.filename,
            categories=categories,
            account_currency=account_currency,
            mode=mode,
            prompt_strategy=prompt_strategy,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    logger.info(json.dumps({"event": "statement_parsed", "filename": file.filename, **meta}, ensure_ascii=False))
    return response
