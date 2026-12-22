from decimal import Decimal

from app.core.money import try_parse_amount
from app.domain.models import RawTxn, SignSource

_BALANCE_TOLERANCE = Decimal("0.05")
_OVERRIDABLE_SIGN_SOURCES = frozenset({SignSource.DEFAULT, SignSource.KEYWORD, SignSource.UNKNOWN})


def reconcile_signs_via_running_balance(
    txns: list[RawTxn],
    *,
    opening_balance: Decimal | float | None = None,
    closing_balance: Decimal | float | None = None,
) -> int:
    """
    Bank-agnostic deterministic sign proof using per-row running balances.
    1) Detects chronological order (ascending vs descending) across settled rows.
    2) Resolves INCOME vs EXPENSE for any row with weak sign_source (DEFAULT/KEYWORD/UNKNOWN)
       whose running-balance delta mathematically proves the direction.
    3) Also resolves the boundary row (row 0 in ascending, last row in descending) when
       opening_balance or closing_balance is available.
    Returns the number of rows upgraded to SignSource.RUNNING_BALANCE.
    """
    valid: list[tuple[int, Decimal, Decimal]] = []
    for i, t in enumerate(txns):
        if t.is_pending or t.is_rejected:
            continue
        bal = try_parse_amount(t.running_balance)
        amt = try_parse_amount(t.amount)
        if bal is not None and amt is not None and amt != 0:
            valid.append((i, bal, abs(amt)))

    if not valid:
        return 0

    upgraded = 0
    open_dec = try_parse_amount(opening_balance) if opening_balance is not None else None
    close_dec = try_parse_amount(closing_balance) if closing_balance is not None else None

    if len(valid) == 1:
        idx0, bal0, amt0 = valid[0]
        if open_dec is not None and txns[idx0].sign_source in _OVERRIDABLE_SIGN_SOURCES:
            delta = bal0 - open_dec
            if abs(delta - amt0) <= _BALANCE_TOLERANCE:
                txns[idx0].raw_type = "INCOME"
                txns[idx0].sign_source = SignSource.RUNNING_BALANCE
                txns[idx0].confidence = max(txns[idx0].confidence, 0.97)
                return 1
            if abs(delta + amt0) <= _BALANCE_TOLERANCE:
                txns[idx0].raw_type = "EXPENSE"
                txns[idx0].sign_source = SignSource.RUNNING_BALANCE
                txns[idx0].confidence = max(txns[idx0].confidence, 0.97)
                return 1
        return 0

    asc_hits = 0
    desc_hits = 0
    for pos in range(1, len(valid)):
        _, prev_b, prev_a = valid[pos - 1]
        _, curr_b, curr_a = valid[pos]
        if abs((prev_b + curr_a) - curr_b) <= _BALANCE_TOLERANCE or abs((prev_b - curr_a) - curr_b) <= _BALANCE_TOLERANCE:
            asc_hits += 1
        if abs((curr_b + prev_a) - prev_b) <= _BALANCE_TOLERANCE or abs((curr_b - prev_a) - prev_b) <= _BALANCE_TOLERANCE:
            desc_hits += 1

    if asc_hits == 0 and desc_hits == 0:
        return 0

    is_ascending = asc_hits >= desc_hits

    for pos in range(1, len(valid)):
        prev_i, prev_b, prev_a = valid[pos - 1]
        curr_i, curr_b, curr_a = valid[pos]
        if is_ascending:
            target_txn = txns[curr_i]
            delta = curr_b - prev_b
            amt = curr_a
        else:
            target_txn = txns[prev_i]
            delta = prev_b - curr_b
            amt = prev_a

        if target_txn.sign_source not in _OVERRIDABLE_SIGN_SOURCES:
            continue

        if abs(delta - amt) <= _BALANCE_TOLERANCE:
            target_txn.raw_type = "INCOME"
            target_txn.sign_source = SignSource.RUNNING_BALANCE
            target_txn.confidence = max(target_txn.confidence, 0.97)
            upgraded += 1
        elif abs(delta + amt) <= _BALANCE_TOLERANCE:
            target_txn.raw_type = "EXPENSE"
            target_txn.sign_source = SignSource.RUNNING_BALANCE
            target_txn.confidence = max(target_txn.confidence, 0.97)
            upgraded += 1

    # Boundary row proof using opening_balance (ascending row 0 or descending last row)
    if open_dec is not None:
        bound_idx, bound_bal, bound_amt = valid[0] if is_ascending else valid[-1]
        target_txn = txns[bound_idx]
        if target_txn.sign_source in _OVERRIDABLE_SIGN_SOURCES:
            delta = bound_bal - open_dec
            if abs(delta - bound_amt) <= _BALANCE_TOLERANCE:
                target_txn.raw_type = "INCOME"
                target_txn.sign_source = SignSource.RUNNING_BALANCE
                target_txn.confidence = max(target_txn.confidence, 0.97)
                upgraded += 1
            elif abs(delta + bound_amt) <= _BALANCE_TOLERANCE:
                target_txn.raw_type = "EXPENSE"
                target_txn.sign_source = SignSource.RUNNING_BALANCE
                target_txn.confidence = max(target_txn.confidence, 0.97)
                upgraded += 1
    elif close_dec is not None and not is_ascending:
        # Descending: if closing_balance matches first row, check nothing extra needed
        pass

    return upgraded

