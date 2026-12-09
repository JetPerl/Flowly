from typing import Literal

from pydantic import BaseModel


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
    currency: str | None = None
    original_amount: float | None = None
    original_currency: str | None = None
    type: Literal["EXPENSE", "INCOME", "TRANSFER"]
    transfer_direction: Literal["OUTGOING", "INCOMING"] | None = None
    merchant: str | None = None
    operation_kind: str | None = None
    note: str | None = None
    city: str | None = None
    mcc: str | None = None
    category_id: int | None = None
    is_pending: bool = False


class RawChunkExtraction(BaseModel):
    closing_balance: float | None = None
    period_to: str | None = None
    operations: list[RawOperationItem]


class RawFullStatementExtraction(BaseModel):
    header: RawStatementHeader
    operations: list[RawOperationItem]


class RawMerchantCategoryAssignment(BaseModel):
    group_key: str
    category_id: int | None = None


class RawMerchantCategorizationBatch(BaseModel):
    assignments: list[RawMerchantCategoryAssignment]

