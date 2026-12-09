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


class NoticeSeverity(str, Enum):
    INFO = "info"
    ATTENTION = "attention"


class ParseNotice(CamelModel):
    """Curated, user-safe notice (never contains raw exceptions, chunk indices, or HTTP codes)."""

    code: str
    severity: NoticeSeverity = NoticeSeverity.INFO
    message: str


class ParseDiagnostics(CamelModel):
    """Internal server-side diagnostics logged for observability and never exposed to end users."""

    route: str | None = None
    tier: int | None = None
    degraded: bool = False
    quality_score: float | None = None
    llm_calls: int = 0
    chunks_total: int = 0
    chunks_ok: int = 0
    fallback_reason: str | None = None
    internal_errors: list[str] = Field(default_factory=list)


class CategoryInput(CamelModel):
    id: int
    name: str
    type: OperationType
    parent_name: str | None = None


class ParsedOperation(CamelModel):
    date_time: datetime
    has_time: bool = True
    amount: float = Field(gt=0, description="Strictly positive transaction amount")
    currency: str = Field(min_length=3, max_length=3)
    original_amount: float | None = Field(default=None, gt=0)
    original_currency: str | None = Field(default=None, min_length=3, max_length=3)
    type: OperationType
    transfer_direction: TransferDirection | None = None
    merchant: str | None = None
    operation_kind: str | None = None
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
    statement_timezone: str | None = None
    period_from: date | None = None
    period_to: date | None = None
    parse_route: str | None = None
    quality_score: float | None = None
    summary: StatementSummary = Field(default_factory=StatementSummary)
    warnings: list[str] = Field(default_factory=list)
    notices: list[ParseNotice] = Field(default_factory=list)
    diagnostics: ParseDiagnostics | None = None
    operations: list[ParsedOperation] = Field(default_factory=list)


class HealthResponse(CamelModel):
    status: str
    llm_model: str
