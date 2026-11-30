import base64
import logging
import re
import time
from typing import Any, Literal

from openai import OpenAI, OpenAIError, PermissionDeniedError, RateLimitError
from pydantic import BaseModel, ValidationError

from app.config import settings
from app.schemas import CategoryInput, StatementParseResponse
from app.services.validator import validate_and_build_response

logger = logging.getLogger("statement-parser.llm")

HEADER_STOP_MARKERS = (
    "дата | примечание",
    "дата операции (мск)",
    "дата отображения | дата совершения",
    "дата и время отображения",
)

TABLE_HEADER_SUBSTRINGS = (
    "сумма в валюте счета",
    "сумма в валюте счёта",
    "остаток средств",
    "дата отображения",
    "дата операции (мск)",
)

FEW_SHOT_EXAMPLES = """
Примеры:
1) Дата: 27.11.2026 | Примечание: 20261126 MINSK Покупка WILDBERRIES.BY | Сумма в валюте счета: -169.12 BYN | Сумма в валюте операции: -169.12 BYN
-> {"date_time":"2026-11-26 00:00:00","amount":169.12,"type":"EXPENSE","merchant":"WILDBERRIES.BY","city":"MINSK","mcc":null,"category_id":10,"is_pending":false}
2) Дата: 05.01.2026 | Примечание: Перевод на копилку по механике От округлений | Сумма в валюте счета: -3.30 BYN | Сумма в валюте операции: -3.30 BYN
-> {"date_time":"2026-01-05 00:00:00","amount":3.3,"type":"TRANSFER","transfer_direction":"OUTGOING","merchant":"Копилка","city":null,"mcc":null,"category_id":null,"is_pending":false}
3) Дата отображения: 06.05.2026 14:00:00 | Дата совершения: 05.05.2026 11:26:42 | Тип операции: Безналичная оплата | Описание: Green | Сумма в вал. оп.: - 2.49 BYN | Сумма в вал. счёта: - 2.49 BYN | Остаток: 28.51 BYN | Город: BLR MINSK | MCC: 5411
-> {"date_time":"2026-05-05 11:26:42","amount":2.49,"type":"EXPENSE","merchant":"Green","city":"MINSK","mcc":"5411","category_id":1,"is_pending":false}
""".strip()


class RawStatementHeader(BaseModel):
    bank_name: str | None = None
    currency: str | None = None
    period_from: str | None = None
    period_to: str | None = None
    opening_balance: float | None = None
    closing_balance: float | None = None


class RawOperationItem(BaseModel):
    date_time: str
    amount: float
    type: Literal["EXPENSE", "INCOME", "TRANSFER"]
    transfer_direction: Literal["OUTGOING", "INCOMING"] | None = None
    merchant: str | None = None
    city: str | None = None
    mcc: str | None = None
    category_id: int | None = None
    is_pending: bool = False


class RawChunkExtraction(BaseModel):
    operations: list[RawOperationItem]


class RawFullStatementExtraction(BaseModel):
    header: RawStatementHeader
    operations: list[RawOperationItem]


def _serialize_row_with_headers(line: str, header_cols: list[str]) -> str:
    if len(header_cols) < 3 or "|" not in line:
        return line
    cells = [c.strip() for c in line.split("|")]
    if len(cells) != len(header_cols):
        return line
    labeled = [f"{col}: {val}" for col, val in zip(header_cols, cells) if col and val]
    return " | ".join(labeled) if labeled else line


def split_header_and_operation_lines(pages: list[str]) -> tuple[str, str, list[str]]:
    all_lines: list[str] = []
    for page in pages:
        for line in page.splitlines():
            stripped = line.strip()
            if stripped:
                all_lines.append(stripped)

    if not all_lines:
        return "", "", []

    split_idx = min(10, len(all_lines))
    table_header = ""
    for idx, line in enumerate(all_lines[:25]):
        low = line.lower()
        if any(marker in low for marker in HEADER_STOP_MARKERS):
            table_header = line
            split_idx = idx + 1
            break

    header_cols = [c.strip() for c in table_header.split("|")] if table_header else []
    header_end = split_idx - 1 if table_header else split_idx
    header_text = "\n".join(all_lines[:header_end])

    op_lines: list[str] = []
    for line in all_lines[split_idx:]:
        low = line.lower()
        if any(hdr in low for hdr in TABLE_HEADER_SUBSTRINGS):
            continue
        if re.fullmatch(r"\d+\s*/\s*\d+", line):
            continue
        op_lines.append(_serialize_row_with_headers(line, header_cols))

    return header_text, table_header, op_lines


def chunk_lines(lines: list[str], chunk_size: int, max_chunk_chars: int = 2800) -> list[list[str]]:
    if not lines:
        return []
    if chunk_size <= 0:
        return [lines]

    chunks: list[list[str]] = []
    current: list[str] = []
    current_chars = 0

    for line in lines:
        line_len = len(line) + 1
        if current and (len(current) >= chunk_size or current_chars + line_len > max_chunk_chars):
            chunks.append(current)
            current = [line]
            current_chars = line_len
        else:
            current.append(line)
            current_chars += line_len

    if current:
        chunks.append(current)
    return chunks


def _format_categories(categories: list[CategoryInput]) -> str:
    if not categories:
        return "нет (category_id=null)"
    return "; ".join(f"{c.id}:{c.name}({c.type.value[0]})" for c in categories)


def _build_rules_prompt(
    categories: list[CategoryInput],
    prompt_strategy: Literal["few_shot", "zero_shot"],
    include_header_rules: bool = True,
) -> str:
    header_block = (
        "Метаданные (header): bank_name, currency (ISO-код: BYN, RUB, USD, EUR), "
        "period_from и period_to (YYYY-MM-DD), opening_balance (остаток на начало), closing_balance (остаток на конец).\n"
        if include_header_rules
        else ""
    )
    base_rules = (
        "Извлеки ВСЕ ненулевые операции из банковской выписки в строгий JSON. Не пропускай строки.\n"
        f"{header_block}"
        "Правила для операций (operations):\n"
        "1. amount > 0: бери ТОЛЬКО сумму в валюте счёта (НЕ 'Остаток', НЕ 'Сумма в вал. оп.', НЕ 6-значный код авторизации).\n"
        "2. date_time (YYYY-MM-DD HH:MM:SS или YYYY-MM-DD):\n"
        "   - БНБ-Банк: бери строго колонку 'Дата совершения' (НЕ 'Дата отображения'). Если 'Дата отображения' = 'В обработке' -> is_pending=true. 'Капитализация 0.00' пропускай.\n"
        "   - Альфа-Банк: если в примечании есть дата YYYYMMDD, бери её; иначе дату из 1-й колонки.\n"
        "   - Сбербанк: бери первую дату и время операции.\n"
        "3. type и transfer_direction:\n"
        "   - Положительная сумма без минуса (в Альфа/БНБ), сумма с '+' (в Сбербанке), возврат средств, пополнение, бонус, money-back -> type=INCOME, transfer_direction=null.\n"
        "   - Копилка (От округлений), KARTA-VKLAD, перевод между своими счетами -> type=TRANSFER (category_id=null); если уход со счёта (сумма с '-' или без '+' в Сбербанке) -> transfer_direction=OUTGOING, если зачисление на счёт (сумма без '-' или с '+' в Сбербанке) -> transfer_direction=INCOMING.\n"
        "   - Остальные списания (с минусом в Альфа/БНБ или без '+' в Сбербанке) -> type=EXPENSE, transfer_direction=null.\n"
        f"Категории (E=EXPENSE, I=INCOME): {_format_categories(categories)}"
    )
    return f"{base_rules}\n\n{FEW_SHOT_EXAMPLES}" if prompt_strategy == "few_shot" else base_rules


class LLMStatementParser:
    def __init__(
        self,
        base_url: str | None = None,
        api_key: str | None = None,
        model: str | None = None,
        timeout: int | None = None,
        max_retries: int = 4,
    ) -> None:
        self.base_url = base_url or settings.llm_base_url
        self.model = model or settings.llm_model
        self.max_retries = max_retries
        self.is_local_ollama = "11434" in self.base_url or "ollama" in self.base_url.lower()
        self.is_gemini = (
            "generativelanguage.googleapis.com" in self.base_url.lower()
            or self.model.lower().startswith("gemini")
        )
        self.client = OpenAI(
            base_url=self.base_url,
            api_key=api_key or settings.llm_api_key,
            timeout=timeout or settings.llm_timeout_seconds,
        )

    @property
    def supports_vision(self) -> bool:
        if self.is_gemini:
            return True
        model_low = self.model.lower()
        return any(tag in model_low for tag in ("gpt-4o", "gpt-5", "claude-3", "claude-4", "vl", "vision"))

    def _build_request_kwargs(self) -> dict[str, Any]:
        model_low = self.model.lower()
        if self.is_local_ollama:
            return {
                "temperature": 0,
                "extra_body": {"options": {"num_ctx": 4096}},
            }
        if self.is_gemini:
            kwargs: dict[str, Any] = {"max_completion_tokens": 16384}
            if any(tag in model_low for tag in ("3.8-flash", "3.6-flash", "gemini-4")):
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
    ) -> tuple[BaseModel | None, bool, str | None]:
        last_error: str | None = None
        extra_kwargs = self._build_request_kwargs()

        for attempt in range(1, self.max_retries + 1):
            try:
                completion = self.client.chat.completions.parse(
                    model=self.model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                    response_format=response_model,
                    **extra_kwargs,
                )
                parsed = completion.choices[0].message.parsed
                if parsed is not None:
                    return parsed, True, None
                last_error = "Модель вернула пустой parsed-ответ"
            except PermissionDeniedError:
                logger.error("Ошибка 403 (Access denied): проверьте VPN/сеть и перезапустите с --resume")
                raise
            except RateLimitError as exc:
                err_low = str(exc).lower()
                if "tokens per day" in err_low or "tpd" in err_low or "perday" in err_low:
                    logger.error("Исчерпан суточный лимит API — останавливаем прогон для чистого --resume")
                    raise
                last_error = f"RateLimitError: {exc}"
                wait_sec = 10 * attempt
                logger.warning("Лимит API (429), ждём %d сек (попытка %d/%d)...", wait_sec, attempt, self.max_retries)
                time.sleep(wait_sec)
            except (OpenAIError, ValidationError, ValueError) as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                logger.warning("Попытка %d/%d не удалась: %s", attempt, self.max_retries, last_error)
                if attempt < self.max_retries:
                    time.sleep(2 * attempt)

        return None, False, last_error

    def parse_pages(
        self,
        pages: list[str],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        chunk_size: int = 40,
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        max_chunk_chars: int = 2800,
    ) -> tuple[StatementParseResponse, dict]:
        header_text, _, op_lines = split_header_and_operation_lines(pages)
        warnings: list[str] = []

        if self.is_local_ollama:
            effective_chunk = min(chunk_size, 8)
            effective_max_chars = max_chunk_chars
        elif self.is_gemini:
            effective_chunk = chunk_size
            effective_max_chars = max(max_chunk_chars, 24000)
        else:
            effective_chunk = min(chunk_size, 20)
            effective_max_chars = max(max_chunk_chars, 8000)

        chunks = chunk_lines(op_lines, chunk_size=effective_chunk, max_chunk_chars=effective_max_chars)
        raw_ops: list[dict] = []
        header: RawStatementHeader | None = None
        valid_calls = 0
        total_calls = 0

        if not chunks:
            if header_text.strip():
                total_calls = 1
                parsed, ok, err = self._call_structured(
                    _build_rules_prompt(categories, prompt_strategy, include_header_rules=True),
                    f"Шапка выписки:\n{header_text}",
                    RawFullStatementExtraction,
                )
                if ok and isinstance(parsed, RawFullStatementExtraction):
                    valid_calls += 1
                    header = parsed.header
                    raw_ops.extend(op.model_dump() for op in parsed.operations)
                else:
                    warnings.append(f"Не удалось извлечь данные выписки: {err}")
        else:
            full_prompt = _build_rules_prompt(categories, prompt_strategy, include_header_rules=True)
            chunk_prompt = _build_rules_prompt(categories, prompt_strategy, include_header_rules=False)

            for idx, lines_batch in enumerate(chunks, start=1):
                total_calls += 1
                if idx == 1:
                    user_prompt = (
                        f"Шапка выписки (валюта по умолчанию: {fallback_currency}):\n{header_text}\n\n"
                        f"Операции:\n" + "\n".join(lines_batch)
                    )
                    parsed, ok, err = self._call_structured(full_prompt, user_prompt, RawFullStatementExtraction)
                    if ok and isinstance(parsed, RawFullStatementExtraction):
                        valid_calls += 1
                        header = parsed.header
                        raw_ops.extend(op.model_dump() for op in parsed.operations)
                    else:
                        warnings.append(f"Чанк 1/{len(chunks)} не распознан: {err}")
                else:
                    doc_cur = (header.currency if header and header.currency else fallback_currency).upper()
                    bank = header.bank_name if header else "Неизвестно"
                    user_prompt = f"Банк: {bank} | Валюта: {doc_cur}\n" + "\n".join(lines_batch)
                    parsed, ok, err = self._call_structured(chunk_prompt, user_prompt, RawChunkExtraction)
                    if ok and isinstance(parsed, RawChunkExtraction):
                        valid_calls += 1
                        raw_ops.extend(op.model_dump() for op in parsed.operations)
                    else:
                        warnings.append(f"Чанк {idx}/{len(chunks)} не распознан: {err}")

        doc_currency = (header.currency if header and header.currency else fallback_currency).upper()
        response = validate_and_build_response(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=header.bank_name if header else None,
            header_currency=doc_currency,
            period_from=header.period_from if header else None,
            period_to=header.period_to if header else None,
            opening_balance=header.opening_balance if header else None,
            closing_balance=header.closing_balance if header else None,
            initial_warnings=warnings,
        )

        stats = {
            "total_chunks": len(chunks),
            "llm_calls": total_calls,
            "valid_chunks": valid_calls,
            "json_validity_rate": round(valid_calls / total_calls, 4) if total_calls > 0 else 1.0,
            "model": self.model,
            "prompt_strategy": prompt_strategy,
        }
        return response, stats

    def parse_images(
        self,
        page_images: list[bytes],
        categories: list[CategoryInput],
        fallback_currency: str = "BYN",
        prompt_strategy: Literal["few_shot", "zero_shot"] = "zero_shot",
        pages_per_call: int = 3,
    ) -> tuple[StatementParseResponse, dict]:
        warnings: list[str] = []
        raw_ops: list[dict] = []
        header: RawStatementHeader | None = None
        valid_calls = 0
        total_calls = 0

        batches = [page_images[i : i + pages_per_call] for i in range(0, len(page_images), pages_per_call)]
        full_prompt = _build_rules_prompt(categories, prompt_strategy, include_header_rules=True)
        chunk_prompt = _build_rules_prompt(categories, prompt_strategy, include_header_rules=False)

        for idx, batch in enumerate(batches, start=1):
            total_calls += 1
            image_parts = [
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{base64.b64encode(img).decode('ascii')}"},
                }
                for img in batch
            ]

            if idx == 1:
                text_part = (
                    f"Прочитай скан банковской выписки на приложенных изображениях (валюта по умолчанию: {fallback_currency}). "
                    "Извлеки метаданные шапки (header) и КАЖДУЮ ненулевую операцию из таблицы (operations). "
                    "Внимательно различай колонки сумм и остатка, а также дату совершения и дату отображения."
                )
                parsed, ok, err = self._call_structured(
                    full_prompt,
                    [{"type": "text", "text": text_part}, *image_parts],
                    RawFullStatementExtraction,
                )
                if ok and isinstance(parsed, RawFullStatementExtraction):
                    valid_calls += 1
                    header = parsed.header
                    raw_ops.extend(op.model_dump() for op in parsed.operations)
                else:
                    warnings.append(f"Vision-пакет 1/{len(batches)} не распознан: {err}")
            else:
                doc_cur = (header.currency if header and header.currency else fallback_currency).upper()
                bank = header.bank_name if header else "Неизвестно"
                text_part = (
                    f"Продолжение выписки (Банк: {bank}, Валюта: {doc_cur}). "
                    "Извлеки КАЖДУЮ ненулевую операцию со следующих страниц."
                )
                parsed, ok, err = self._call_structured(
                    chunk_prompt,
                    [{"type": "text", "text": text_part}, *image_parts],
                    RawChunkExtraction,
                )
                if ok and isinstance(parsed, RawChunkExtraction):
                    valid_calls += 1
                    raw_ops.extend(op.model_dump() for op in parsed.operations)
                else:
                    warnings.append(f"Vision-пакет {idx}/{len(batches)} не распознан: {err}")

        doc_currency = (header.currency if header and header.currency else fallback_currency).upper()
        response = validate_and_build_response(
            raw_operations=raw_ops,
            categories=categories,
            fallback_currency=fallback_currency,
            bank_name=header.bank_name if header else None,
            header_currency=doc_currency,
            period_from=header.period_from if header else None,
            period_to=header.period_to if header else None,
            opening_balance=header.opening_balance if header else None,
            closing_balance=header.closing_balance if header else None,
            initial_warnings=warnings,
        )

        stats = {
            "total_chunks": len(batches),
            "llm_calls": total_calls,
            "valid_chunks": valid_calls,
            "json_validity_rate": round(valid_calls / total_calls, 4) if total_calls > 0 else 1.0,
            "model": self.model,
            "prompt_strategy": prompt_strategy,
            "vision_pages": len(page_images),
        }
        return response, stats
