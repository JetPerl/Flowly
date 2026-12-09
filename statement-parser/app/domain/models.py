from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from enum import Enum


class SignSource(str, Enum):
    """Source used to determine transaction direction/sign."""

    EXPLICIT_SIGN = "EXPLICIT_SIGN"
    COLUMN_DEBIT = "COLUMN_DEBIT"
    COLUMN_CREDIT = "COLUMN_CREDIT"
    RUNNING_BALANCE = "RUNNING_BALANCE"
    KEYWORD = "KEYWORD"
    DEFAULT = "DEFAULT"
    LLM = "LLM"
    UNKNOWN = "UNKNOWN"


@dataclass
class PageContent:
    """Extracted content for a single document page."""

    page_index: int
    text: str
    is_scanned: bool
    image_bytes: bytes | None = None
    visual_pii_redacted: int = 0


@dataclass
class StatementHeader:
    """Metadata and control balances extracted from statement header/footer."""

    bank_name: str | None = None
    currency: str | None = None
    statement_timezone: str | None = None
    period_from: str | None = None
    period_to: str | None = None
    opening_balance: Decimal | float | None = None
    closing_balance: Decimal | float | None = None


@dataclass
class RawTxn:
    """Intermediate operation contract prior to normalization, classification, and balance reconciliation."""

    date_time: str | datetime
    amount: Decimal | float | str
    currency: str | None = None
    original_amount: Decimal | float | str | None = None
    original_currency: str | None = None
    running_balance: Decimal | float | str | None = None
    raw_type: str | None = None
    sign_source: SignSource = SignSource.UNKNOWN
    transfer_direction: str | None = None
    merchant: str | None = None
    operation_kind: str | None = None
    city: str | None = None
    mcc: str | None = None
    note: str | None = None
    suggested_category_id: int | None = None
    is_pending: bool = False
    is_rejected: bool = False
    confidence: float = 0.9
    source_ref: str | None = None
    account_label: str | None = None
    has_time: bool | None = None

    @classmethod
    def from_dict(cls, item: dict) -> "RawTxn":
        raw_sign_source = item.get("sign_source")
        if isinstance(raw_sign_source, SignSource):
            sign_source = raw_sign_source
        elif isinstance(raw_sign_source, str) and raw_sign_source in SignSource._value2member_map_:
            sign_source = SignSource(raw_sign_source)
        else:
            sign_source = SignSource.UNKNOWN

        cat_id = item.get("suggested_category_id")
        if cat_id is None:
            cat_id = item.get("category_id")

        return cls(
            date_time=item.get("date_time") or item.get("date") or "",
            amount=item.get("amount"),
            currency=item.get("currency"),
            original_amount=item.get("original_amount"),
            original_currency=item.get("original_currency"),
            running_balance=item.get("running_balance"),
            raw_type=item.get("type"),
            sign_source=sign_source,
            transfer_direction=item.get("transfer_direction"),
            merchant=item.get("merchant"),
            operation_kind=item.get("operation_kind"),
            city=item.get("city"),
            mcc=item.get("mcc"),
            note=item.get("note"),
            suggested_category_id=cat_id,
            is_pending=bool(item.get("is_pending", False)),
            is_rejected=bool(item.get("is_rejected", False)),
            confidence=float(item.get("confidence", 0.9)),
            source_ref=item.get("source_ref"),
            account_label=item.get("account_label"),
            has_time=item.get("has_time"),
        )


@dataclass
class QualityReport:
    """Quality assessment for fast-path acceptance and completeness-weighted tier selection."""

    score: float
    balance_verified: bool
    has_balances: bool
    total_ops: int
    default_sign_count: int = 0
    invalid_rows_count: int = 0
    rejected_filtered: int = 0
    running_balance_verified: bool = False
    accepted_for_fast_path: bool = False
    reasons: list[str] = field(default_factory=list)
