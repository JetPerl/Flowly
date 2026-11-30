from datetime import date, datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )


class OperationType(str, Enum):
    EXPENSE = "EXPENSE"
    INCOME = "INCOME"
    TRANSFER = "TRANSFER"


class TransferDirection(str, Enum):
    OUTGOING = "OUTGOING"
    INCOMING = "INCOMING"


class CategoryInput(CamelModel):
    id: int
    name: str
    type: OperationType
    parent_name: str | None = None


class ParsedOperation(CamelModel):
    date_time: datetime
    amount: float = Field(gt=0, description="Строго положительная сумма операции")
    currency: str = Field(min_length=3, max_length=3)
    type: OperationType
    transfer_direction: TransferDirection | None = None
    merchant: str | None = None
    city: str | None = None
    mcc: str | None = None
    suggested_category_id: int | None = None
    note: str | None = None
    is_pending: bool = False
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)


class StatementSummary(CamelModel):
    opening_balance: float | None = None
    closing_balance: float | None = None
    total_income: float | None = None
    total_expense: float | None = None
    is_balance_verified: bool = False
    discrepancy: float | None = None


class StatementParseResponse(CamelModel):
    bank_name: str | None = None
    currency: str | None = None
    period_from: date | None = None
    period_to: date | None = None
    summary: StatementSummary = Field(default_factory=StatementSummary)
    warnings: list[str] = Field(default_factory=list)
    operations: list[ParsedOperation] = Field(default_factory=list)


class HealthResponse(CamelModel):
    status: str
    llm_model: str
