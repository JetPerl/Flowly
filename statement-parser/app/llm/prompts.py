from typing import Literal

from app.schemas import CategoryInput, OperationType

FEW_SHOT_EXAMPLES = """
Examples:
1) Date: 2026-11-26 | Description: Grocery Market | Debit: 42.50 EUR | Balance: 457.50 EUR
-> {"date_time":"2026-11-26","amount":42.5,"currency":"EUR","type":"EXPENSE","merchant":"Grocery Market","city":null,"mcc":null,"is_pending":false}
2) Date: 2026-01-05 | Description: Transfer to Savings Pocket | Amount: (150.00) USD
-> {"date_time":"2026-01-05","amount":150.0,"currency":"USD","type":"TRANSFER","transfer_direction":"OUTGOING","merchant":"Savings Pocket","city":null,"mcc":null,"is_pending":false}
3) Posting: 06.05.2026 | Tx date: 05.05.2026 11:26:42 | Kind: Card Purchase | Desc: Coffee Shop | Account amount: -4.90 EUR | Original: 5.30 USD | City: Berlin | MCC: 5814
-> {"date_time":"2026-05-05 11:26:42","amount":4.9,"currency":"EUR","original_amount":5.3,"original_currency":"USD","type":"EXPENSE","operation_kind":"Card Purchase","merchant":"Coffee Shop","city":"Berlin","mcc":"5814","is_pending":false}
""".strip()


def format_categories_compact(categories: list[CategoryInput]) -> str:
    if not categories:
        return "none"
    exp = [f"{c.id}:{c.name}" for c in categories if c.type == OperationType.EXPENSE]
    inc = [f"{c.id}:{c.name}" for c in categories if c.type == OperationType.INCOME]
    parts: list[str] = []
    if exp:
        parts.append("EXPENSE=[" + ", ".join(exp) + "]")
    if inc:
        parts.append("INCOME=[" + ", ".join(inc) + "]")
    return " | ".join(parts) if parts else "none"


def build_extraction_prompt(
    prompt_strategy: Literal["few_shot", "zero_shot"],
    *,
    include_header_rules: bool = True,
) -> str:
    """
    Universal bank-agnostic system prompt for high-accuracy structured extraction from any world bank statement.
    Categories are intentionally omitted here and handled post-extraction by deterministic rules + batch categorizer.
    """
    header_block = (
        "Header fields: bank_name, currency (3-letter ISO-4217 account currency: USD, EUR, GBP, PLN, CHF, BYN, RUB, etc.), "
        "period_from and period_to (YYYY-MM-DD), opening_balance, closing_balance.\n"
        if include_header_rules
        else "If this slice shows the final closing balance or statement end date, populate closing_balance and period_to.\n"
    )
    base_rules = (
        "Extract EVERY non-zero completed or pending transaction from the bank statement into strict JSON. "
        "Skip summary/total rows, declined/reverted/failed rows, and zero-amount lines.\n"
        f"{header_block}"
        "Transaction rules (operations):\n"
        "1. amount > 0 & currency: ALWAYS use the transaction amount and 3-letter ISO currency in the ACCOUNT currency "
        "(NEVER use the running balance, auth/reference code, or a standalone fee line as amount). "
        "Only populate original_amount and original_currency when the operation occurred in a DIFFERENT foreign currency.\n"
        "2. date_time: Format 'YYYY-MM-DD HH:MM:SS' when time is present, or 'YYYY-MM-DD' when only a date is present. "
        "Preserve the exact 4-digit year from the row or statement period; never invent time. "
        "Handle DD.MM.YYYY, DD/MM/YYYY, MM/DD/YYYY (US banks), and textual dates accurately.\n"
        "   - Prefer actual transaction date over posting/value date when both appear.\n"
        "   - Set is_pending=true for pending/processing holds ('Pending', 'Authorization', 'В обработке').\n"
        "3. Direction & type (infer strictly from Debit/Credit columns, explicit +/- signs, accounting parentheses '(amount)'=debit, "
        "DR/CR or Soll/Haben markers, or running balance progression):\n"
        "   - TRANSFER: own-account moves, ATM cash deposit/withdrawal (MCC 6011/6536), savings/vault/pocket/deposit transfers, "
        "FX currency exchanges, card top-ups, and P2P account transfers. "
        "Set transfer_direction='OUTGOING' for debits and 'INCOMING' for credits.\n"
        "   - INCOME: salary, cashback/rewards, interest, merchant refunds (transfer_direction=null).\n"
        "   - EXPENSE: card purchases, bills, utility/telecom payments, subscriptions, bank fees (transfer_direction=null).\n"
        "4. merchant, operation_kind, city, mcc, note: keep clean merchant/counterparty name (strip card mask tails); "
        "preserve bank category/type in operation_kind, 4-digit MCC in mcc, and fee/FX details in note when present."
    )
    return f"{base_rules}\n\n{FEW_SHOT_EXAMPLES}" if prompt_strategy == "few_shot" else base_rules


def build_vision_user_prompt(*, is_first_batch: bool, fallback_currency: str, header_hint: str = "") -> str:
    hint_block = f"\nKnown document header metadata:\n{header_hint[:800]}\n" if header_hint.strip() else ""
    if is_first_batch:
        return (
            f"Read the bank statement images (default account currency: {fallback_currency}).{hint_block} "
            "Extract header metadata and EVERY non-zero transaction row. "
            "Distinguish transaction amount from running balance, and transaction date from posting date."
        )
    return (
        f"Continuation pages of the same statement (default account currency: {fallback_currency}).{hint_block} "
        "Extract EVERY non-zero transaction row and closing_balance/period_to if shown."
    )


def build_categorization_prompt(categories: list[CategoryInput]) -> str:
    return (
        "Assign the most specific matching category_id for each transaction group using merchant, operation_kind, mcc, and note. "
        "Match type strictly: EXPENSE groups -> EXPENSE categories only; INCOME groups -> INCOME categories only. "
        "Return category_id=null if no specific category fits.\n"
        f"Categories: {format_categories_compact(categories)}"
    )
