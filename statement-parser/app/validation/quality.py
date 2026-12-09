from dataclasses import dataclass, field
from decimal import Decimal

from app.core.money import quantize_money
from app.domain.models import QualityReport
from app.schemas import NoticeSeverity, ParsedOperation, ParseNotice

BALANCE_TOLERANCE = Decimal("0.05")
MIN_NO_BALANCE_CONFIDENCE = 0.90


@dataclass(frozen=True)
class BalanceReconciliationResult:
    is_verified: bool
    discrepancy: float | None
    effective_income: Decimal
    effective_expense: Decimal
    used_settled_only: bool = False
    notices: list[ParseNotice] = field(default_factory=list)

    @property
    def warnings(self) -> list[str]:
        return [n.message for n in self.notices]


def verify_running_balance_chain(
    running_balances: list[tuple[Decimal, Decimal, bool]],
) -> bool:
    """
    Verifies row-to-row running balance continuity on statements that provide a running balance column.
    Input tuples: (running_balance, signed_delta, is_pending).
    Returns True if >= 2 consecutive settled rows exist and >= 85% satisfy prev_bal + delta == curr_bal
    in either ascending or descending order.
    """
    settled = [(b, d) for b, d, pending in running_balances if not pending]
    if len(settled) < 2:
        return False

    pairs = len(settled) - 1
    asc_ok = 0
    desc_ok = 0
    for i in range(1, len(settled)):
        prev_b, prev_d = settled[i - 1]
        curr_b, curr_d = settled[i]
        if abs((prev_b + curr_d) - curr_b) <= BALANCE_TOLERANCE:
            asc_ok += 1
        if abs((curr_b + prev_d) - prev_b) <= BALANCE_TOLERANCE:
            desc_ok += 1

    best_ratio = max(asc_ok, desc_ok) / pairs
    return best_ratio >= 0.85


def reconcile_balance(
    opening_balance: Decimal | float | None,
    closing_balance: Decimal | float | None,
    total_income: Decimal,
    total_expense: Decimal,
    settled_income: Decimal,
    settled_expense: Decimal,
    doc_currency: str,
    expected_income: Decimal | None = None,
    expected_expense: Decimal | None = None,
) -> BalanceReconciliationResult:
    if opening_balance is None or closing_balance is None:
        if expected_income is not None and expected_expense is not None:
            inc_diff = abs(total_income - expected_income)
            exp_diff = abs(total_expense - expected_expense)
            if inc_diff <= BALANCE_TOLERANCE and exp_diff <= BALANCE_TOLERANCE:
                return BalanceReconciliationResult(
                    is_verified=True,
                    discrepancy=float(quantize_money(max(inc_diff, exp_diff))),
                    effective_income=total_income,
                    effective_expense=total_expense,
                )
        return BalanceReconciliationResult(
            is_verified=False,
            discrepancy=None,
            effective_income=total_income,
            effective_expense=total_expense,
        )

    opening_dec = opening_balance if isinstance(opening_balance, Decimal) else Decimal(str(opening_balance))
    closing_dec = closing_balance if isinstance(closing_balance, Decimal) else Decimal(str(closing_balance))

    expected = opening_dec + total_income - total_expense
    diff = abs(expected - closing_dec)
    settled_expected = opening_dec + settled_income - settled_expense
    settled_diff = abs(settled_expected - closing_dec)

    if diff <= BALANCE_TOLERANCE:
        return BalanceReconciliationResult(
            is_verified=True,
            discrepancy=float(quantize_money(diff)),
            effective_income=total_income,
            effective_expense=total_expense,
        )

    has_pending_delta = total_income != settled_income or total_expense != settled_expense
    if settled_diff <= BALANCE_TOLERANCE and has_pending_delta:
        return BalanceReconciliationResult(
            is_verified=True,
            discrepancy=float(quantize_money(settled_diff)),
            effective_income=settled_income,
            effective_expense=settled_expense,
            used_settled_only=True,
            notices=[
                ParseNotice(
                    code="PENDING_EXCLUDED_FROM_BALANCE",
                    severity=NoticeSeverity.INFO,
                    message="Операции в обработке учтены отдельно от итогового остатка",
                )
            ],
        )

    if expected_income is not None and expected_expense is not None:
        inc_diff = abs(total_income - expected_income)
        exp_diff = abs(total_expense - expected_expense)
        if inc_diff <= BALANCE_TOLERANCE and exp_diff <= BALANCE_TOLERANCE:
            return BalanceReconciliationResult(
                is_verified=True,
                discrepancy=float(quantize_money(max(inc_diff, exp_diff))),
                effective_income=total_income,
                effective_expense=total_expense,
            )

    return BalanceReconciliationResult(
        is_verified=False,
        discrepancy=float(quantize_money(diff)),
        effective_income=total_income,
        effective_expense=total_expense,
        notices=[
            ParseNotice(
                code="BALANCE_VARIANCE",
                severity=NoticeSeverity.INFO,
                message=(
                    f"Итоговый остаток отличается на {diff:.2f} {doc_currency} — "
                    "часть операций может ещё обрабатываться банком"
                ),
            )
        ],
    )


def evaluate_parse_quality(
    operations: list[ParsedOperation],
    bank_name: str | None,
    opening_balance: Decimal | float | None,
    closing_balance: Decimal | float | None,
    balance_verified: bool,
    default_sign_count: int = 0,
    invalid_rows_count: int = 0,
    rejected_filtered: int = 0,
    running_balance_verified: bool = False,
) -> QualityReport:
    total_ops = len(operations)
    has_balances = opening_balance is not None and closing_balance is not None
    reasons: list[str] = []

    if total_ops == 0:
        return QualityReport(
            score=0.0,
            balance_verified=balance_verified,
            has_balances=has_balances,
            total_ops=0,
            default_sign_count=default_sign_count,
            invalid_rows_count=invalid_rows_count,
            rejected_filtered=rejected_filtered,
            running_balance_verified=running_balance_verified,
            accepted_for_fast_path=False,
            reasons=["no_operations"],
        )

    if bank_name is None:
        reasons.append("unknown_bank")

    min_conf = min(op.confidence for op in operations)
    if has_balances:
        if not balance_verified:
            reasons.append("balance_mismatch")
        accepted = bank_name is not None and (balance_verified or (running_balance_verified and default_sign_count == 0 and invalid_rows_count == 0))
    else:
        if default_sign_count > 0:
            reasons.append("default_sign_fallback")
        if invalid_rows_count > 0:
            reasons.append("invalid_rows_present")
        if min_conf < MIN_NO_BALANCE_CONFIDENCE and not running_balance_verified:
            reasons.append("low_confidence_ops")
        accepted = (
            bank_name is not None
            and default_sign_count == 0
            and invalid_rows_count == 0
            and (min_conf >= MIN_NO_BALANCE_CONFIDENCE or running_balance_verified)
        )

    valid_ratio = total_ops / (total_ops + invalid_rows_count)
    score = 0.50 * valid_ratio
    if bank_name is not None:
        score += 0.10
    if balance_verified:
        score += 0.40
    elif running_balance_verified:
        score += 0.30
    elif has_balances:
        score -= 0.15
    else:
        score += 0.25 * min_conf

    if default_sign_count > 0:
        score -= 0.15 * (default_sign_count / total_ops)

    score = round(max(0.0, min(1.0, score)), 4)

    return QualityReport(
        score=score,
        balance_verified=balance_verified,
        has_balances=has_balances,
        total_ops=total_ops,
        default_sign_count=default_sign_count,
        invalid_rows_count=invalid_rows_count,
        rejected_filtered=rejected_filtered,
        running_balance_verified=running_balance_verified,
        accepted_for_fast_path=accepted,
        reasons=reasons,
    )


def compute_effective_score(
    quality: QualityReport,
    *,
    tier_weight: float = 1.0,
    valid_chunks: int = 1,
    total_chunks: int = 1,
) -> float:
    """
    Completeness-weighted score for comparing candidates across fallback tiers.
    Heavily penalizes partial LLM results (e.g. 1/6 chunks) so they never beat a complete deterministic parse.
    """
    if quality.total_ops == 0:
        return 0.0
    chunk_ratio = (valid_chunks / total_chunks) if total_chunks > 0 else 1.0
    return round(quality.score * chunk_ratio * tier_weight, 4)
