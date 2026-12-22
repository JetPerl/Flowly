from dataclasses import dataclass, field
from decimal import Decimal

from app.core.money import quantize_money
from app.domain.models import QualityReport
from app.schemas import NoticeSeverity, ParsedOperation, ParseNotice

BALANCE_TOLERANCE = Decimal("0.05")
MIN_NO_BALANCE_CONFIDENCE = 0.90
MIN_RUNNING_BALANCE_CHAIN_RATIO = 0.98


@dataclass(frozen=True)
class BalanceReconciliationResult:
    is_verified: bool
    discrepancy: float | None
    effective_income: Decimal
    effective_expense: Decimal
    used_settled_only: bool = False
    notices: list[ParseNotice] = field(default_factory=list)


def verify_running_balance_chain(
    running_balances: list[tuple[Decimal, Decimal, bool]],
    *,
    opening_balance: Decimal | float | None = None,
    closing_balance: Decimal | float | None = None,
) -> bool:
    """
    Verifies row-to-row running balance continuity on statements that provide a running balance column.
    Input tuples: (running_balance, signed_delta, is_pending).
    - Requires >= 2 consecutive settled rows and >= 98% contiguous transition consistency.
    - When opening_balance or closing_balance is present, ALSO validates chain boundaries against
      them so truncated / partially parsed statements NEVER pass fast-path falsely.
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
    if best_ratio < MIN_RUNNING_BALANCE_CHAIN_RATIO:
        return False

    is_ascending = asc_ok >= desc_ok
    open_dec = (
        opening_balance
        if isinstance(opening_balance, Decimal)
        else (Decimal(str(opening_balance)) if opening_balance is not None else None)
    )
    close_dec = (
        closing_balance
        if isinstance(closing_balance, Decimal)
        else (Decimal(str(closing_balance)) if closing_balance is not None else None)
    )

    first_b, first_d = settled[0]
    last_b, last_d = settled[-1]

    if is_ascending:
        if open_dec is not None and abs((open_dec + first_d) - first_b) > BALANCE_TOLERANCE:
            return False
        if close_dec is not None and abs(last_b - close_dec) > BALANCE_TOLERANCE:
            return False
    else:
        if open_dec is not None and abs((open_dec + last_d) - last_b) > BALANCE_TOLERANCE:
            return False
        if close_dec is not None and abs(first_b - close_dec) > BALANCE_TOLERANCE:
            return False

    return True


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
    """
    Universal bank-agnostic fast-path acceptance policy:
    - Any bank (known OR unknown!) is accepted on Tier 0 when mathematically verified:
      1) `opening + income - expense == closing` (balance_verified) with clean rows, OR
      2) Full >=98% running balance chain verified (with boundary check if header balances exist).
    - Known banks without header balances still require zero default signs, zero invalid rows, and high confidence.
    - Unknown banks without mathematical balance proof escalate to Tier 1 LLM.
    """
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

    clean_rows = default_sign_count == 0 and invalid_rows_count == 0
    min_conf = min(op.confidence for op in operations)

    if has_balances:
        if not balance_verified:
            reasons.append("balance_mismatch")
        if default_sign_count > 0:
            reasons.append("default_sign_fallback")
        if invalid_rows_count > 0:
            reasons.append("invalid_rows_present")
        # Any bank (known or unknown) accepted when balance mathematically reconciles with clean rows
        accepted = (balance_verified and (bank_name is not None or clean_rows)) or (
            running_balance_verified and clean_rows
        )
    else:
        if default_sign_count > 0:
            reasons.append("default_sign_fallback")
        if invalid_rows_count > 0:
            reasons.append("invalid_rows_present")
        if running_balance_verified and clean_rows:
            accepted = True
        elif bank_name is not None:
            if min_conf < MIN_NO_BALANCE_CONFIDENCE:
                reasons.append("low_confidence_ops")
            accepted = clean_rows and min_conf >= MIN_NO_BALANCE_CONFIDENCE
        else:
            reasons.append("unverified_unknown_bank")
            accepted = False

    valid_ratio = total_ops / (total_ops + invalid_rows_count)
    score = 0.50 * valid_ratio
    if bank_name is not None:
        score += 0.08
    if balance_verified:
        score += 0.42
    elif running_balance_verified:
        score += 0.34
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
    Completeness-weighted score for comparing candidates when falling back across degraded tiers.
    Heavily penalizes partial LLM results (e.g. 1/6 chunks) so they never beat a complete rescue parse.
    """
    if quality.total_ops == 0:
        return 0.0
    chunk_ratio = (valid_chunks / total_chunks) if total_chunks > 0 else 1.0
    return round(quality.score * chunk_ratio * tier_weight, 4)
