import time
from typing import Literal

from openai import OpenAI
from pydantic import BaseModel

from app.core.config import settings


class RawOperation(BaseModel):
    date: str
    amount: float
    currency: str
    type: Literal["EXPENSE", "INCOME", "TRANSFER"]
    merchant: str | None = None


class ExtractionResult(BaseModel):
    operations: list[RawOperation]


SAMPLE_TEXT = """
Выписка по счёту (валюта: BYN / RUB)
1) 27.11.2026 | 20261126 MINSK Покупка товара WILDBERRIES | -169.12 BYN
2) 08.05.2026 18:32 | Транспорт | TRANSPORT MURINO RUS | 46,00 RUB (списание)
3) 08.05.2026 17:45 | Перевод на карту | +1 000,00 RUB (зачисление)
"""


def main() -> None:
    client = OpenAI(
        base_url=settings.llm_base_url,
        api_key=settings.llm_api_key,
        timeout=settings.llm_timeout_seconds,
    )

    start = time.perf_counter()
    completion = client.chat.completions.parse(
        model=settings.llm_model,
        temperature=0,
        messages=[
            {
                "role": "system",
                "content": (
                    "Извлеки банковские операции из текста и верни строго JSON по схеме. "
                    "Сумма amount всегда строго положительное число. "
                    "Определи type как EXPENSE (расход/списание), INCOME (пополнение/зачисление) или TRANSFER."
                ),
            },
            {"role": "user", "content": SAMPLE_TEXT},
        ],
        response_format=ExtractionResult,
    )
    elapsed = round(time.perf_counter() - start, 2)

    parsed = completion.choices[0].message.parsed
    print(f"Время ответа: {elapsed} сек")
    print(parsed.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
