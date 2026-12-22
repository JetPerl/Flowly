from decimal import Decimal

from app.banks.alfa import parse_alfabank_rows
from app.banks.common import (
    EXPLICIT_EXPENSE_OVERRIDES,
    INCOMING_OP_HINTS,
    extract_opening_and_closing_balances,
    extract_period,
    is_rejected_description,
)
from app.banks.detector import (
    BANK_ALFA,
    BANK_BELINVEST,
    BANK_REVOLUT,
    BANK_SBER,
    detect_bank_and_currency,
    detect_statement_timezone,
)
from app.banks.normalizers import (
    normalize_text,
    preprocess_belinvest_lines,
    preprocess_sberbank_lines,
)
from app.banks.revolut import extract_revolut_summary_balances, parse_revolut_rows
from app.banks.sber import extract_sberbank_summary, parse_sberbank_rows
from app.banks.table_parser import MCC_RE, parse_structured_tables
from app.core.dates import STANDARD_DATE_RE, detect_us_date_order
from app.core.money import STRICT_DECIMAL_AMOUNT_RE
from app.domain.models import QualityReport, RawTxn, SignSource
from app.normalization.balance_sign import reconcile_signs_via_running_balance
from app.normalization.normalizer import normalize_and_validate
from app.schemas import CategoryInput, StatementParseResponse


def _parse_regex_fallback(lines: list[str], currency: str) -> list[RawTxn]:
    txns: list[RawTxn] = []
    for line_no, line in enumerate(lines, start=1):
        low = line.lower()
        if any(skip in low for skip in ("баланс на начало", "остаток на начало", "период:", "приход:", "списание:")):
            continue

        date_match = STANDARD_DATE_RE.search(line)
        amt_matches = list(STRICT_DECIMAL_AMOUNT_RE.finditer(STANDARD_DATE_RE.sub(" ", line)))
        if not date_match or not amt_matches:
            continue

        date_str = f"{date_match.group(1)} {date_match.group(2)}" if date_match.group(2) else date_match.group(1)
        first_amt = amt_matches[0]
        raw_val = first_amt.group(1).strip()
        op_cur = (first_amt.group(2) or currency).upper()

        if raw_val.startswith("-"):
            op_type = "EXPENSE"
            sign_source = SignSource.EXPLICIT_SIGN
        elif raw_val.startswith("+"):
            op_type = "INCOME"
            sign_source = SignSource.EXPLICIT_SIGN
        elif any(override in low for override in EXPLICIT_EXPENSE_OVERRIDES):
            op_type = "EXPENSE"
            sign_source = SignSource.KEYWORD
        elif any(kw in low for kw in INCOMING_OP_HINTS):
            op_type = "INCOME"
            sign_source = SignSource.KEYWORD
        else:
            op_type = "EXPENSE"
            sign_source = SignSource.DEFAULT

        mcc_match = MCC_RE.search(line.split("|")[-1]) if "|" in line else None
        mcc = mcc_match.group(1) if mcc_match and not mcc_match.group(1).startswith("202") else None

        txns.append(
            RawTxn(
                date_time=date_str,
                amount=raw_val,
                currency=op_cur,
                raw_type=op_type,
                sign_source=sign_source,
                merchant=None,
                mcc=mcc,
                note=line[:180],
                is_pending="в обработке" in low or "pending" in low,
                is_rejected=is_rejected_description(low),
                confidence=0.6,
                source_ref=f"regex:l{line_no}",
            )
        )
    return txns


def parse_deterministic(
    text: str,
    categories: list[CategoryInput],
    fallback_currency: str = "BYN",
) -> tuple[StatementParseResponse, QualityReport]:
    """
    Universal Tier 0 Deterministic Engine:
    1) Normalizes text (including Unicode minus) and detects currency, timezone, and optional header-only bank adapter.
    2) Extracts statement period and header control balances.
    3) Runs optional thin header-only adapter -> universal data-driven table parser -> regex fallback.
    4) Applies bank-agnostic running-balance sign proof across ALL routes.
    5) Normalizes, reconciles balances & running balance chain, and evaluates QualityReport.
    """
    normalized = normalize_text(text)
    bank_name, currency = detect_bank_and_currency(normalized, fallback_currency)
    statement_tz = detect_statement_timezone(bank_name, normalized)
    period_from, period_to = extract_period(normalized)

    opening, closing = extract_opening_and_closing_balances(normalized)
    expected_income: Decimal | None = None
    expected_expense: Decimal | None = None

    if bank_name == BANK_REVOLUT and (opening is None or closing is None):
        rev_open, rev_close = extract_revolut_summary_balances(normalized)
        opening = opening if opening is not None else rev_open
        closing = closing if closing is not None else rev_close
    elif bank_name == BANK_SBER:
        sber_open, sber_close, expected_income, expected_expense = extract_sberbank_summary(normalized)
        opening = opening if opening is not None else sber_open
        closing = closing if closing is not None else sber_close

    lines = [ln.strip() for ln in normalized.splitlines() if ln.strip()]
    prefer_us_dates = detect_us_date_order(lines)

    raw_txns: list[RawTxn] | None = None
    if bank_name == BANK_REVOLUT:
        raw_txns = parse_revolut_rows(
            lines,
            currency,
            period_from=period_from,
            period_to=period_to,
            opening_balance=opening,
            closing_balance=closing,
        )
    elif bank_name == BANK_ALFA:
        raw_txns = parse_alfabank_rows(lines, currency)
    elif bank_name == BANK_SBER:
        raw_txns = parse_sberbank_rows(lines, currency)

    if raw_txns is None:
        table_lines = lines
        if bank_name == BANK_BELINVEST:
            table_lines = preprocess_belinvest_lines(lines)
        elif bank_name == BANK_SBER:
            table_lines = preprocess_sberbank_lines(lines)
        raw_txns = parse_structured_tables(
            table_lines,
            bank_name,
            currency,
            period_from=period_from,
            period_to=period_to,
        )
        if raw_txns is None:
            raw_txns = _parse_regex_fallback(table_lines, currency)

    # Bank-agnostic running-balance sign proof for ALL deterministic routes
    if raw_txns:
        reconcile_signs_via_running_balance(
            raw_txns,
            opening_balance=opening,
            closing_balance=closing,
        )

    return normalize_and_validate(
        raw_operations=raw_txns,
        categories=categories,
        fallback_currency=currency,
        bank_name=bank_name,
        header_currency=currency,
        statement_timezone=statement_tz,
        period_from=period_from,
        period_to=period_to,
        opening_balance=opening,
        closing_balance=closing,
        expected_income=expected_income,
        expected_expense=expected_expense,
        prefer_us_dates=prefer_us_dates,
    )
