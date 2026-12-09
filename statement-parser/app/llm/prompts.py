from typing import Literal

from app.schemas import CategoryInput, OperationType

FEW_SHOT_EXAMPLES = """
Examples:
1) Date: 27.11.2026 | Note: 20261126 MINSK Покупка WILDBERRIES.BY | Account amount: -169.12 BYN | Op amount: -169.12 BYN
-> {"date_time":"2026-11-26","amount":169.12,"currency":"BYN","type":"EXPENSE","merchant":"WILDBERRIES.BY","city":"MINSK","mcc":null,"is_pending":false}
2) Date: 05.01.2026 | Note: Перевод на копилку От округлений | Account amount: -3.30 BYN
-> {"date_time":"2026-01-05","amount":3.3,"currency":"BYN","type":"TRANSFER","transfer_direction":"OUTGOING","merchant":"Копилка","city":null,"mcc":null,"is_pending":false}
3) Posting: 06.05.2026 14:00:00 | Tx date: 05.05.2026 11:26:42 | Kind: Безналичная оплата | Desc: Green | Account amount: -2.49 BYN | Balance: 28.51 BYN | City: BLR MINSK | MCC: 5411
-> {"date_time":"2026-05-05 11:26:42","amount":2.49,"currency":"BYN","type":"EXPENSE","operation_kind":"Безналичная оплата","merchant":"Green","city":"MINSK","mcc":"5411","is_pending":false}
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
    Concise English-first system prompt for high-accuracy, low-token structured extraction.
    Categories are intentionally omitted here and handled post-extraction by deterministic rules + batch categorizer.
    """
    header_block = (
        "Header fields: bank_name, currency (3-letter ISO-4217: BYN, RUB, EUR, PLN, USD, GBP, etc.), "
        "period_from and period_to (YYYY-MM-DD), opening_balance, closing_balance.\n"
        if include_header_rules
        else "If this slice shows the final closing balance or statement end date, populate closing_balance and period_to.\n"
    )
    base_rules = (
        "Extract EVERY non-zero completed or pending transaction from the bank statement into strict JSON. "
        "Skip declined/reverted/failed rows and zero-amount capitalization lines.\n"
        f"{header_block}"
        "Transaction rules (operations):\n"
        "1. amount > 0 & currency: ALWAYS use the amount and 3-letter ISO currency in the ACCOUNT currency "
        "(e.g., 'Paid out'/'Paid in'/'Сумма в валюте счёта', NEVER running balance, NEVER a 6-digit auth code, NEVER a separate fee line). "
        "If an FX rate line or secondary column gives a foreign transaction amount, put it in original_amount and original_currency.\n"
        "2. date_time: Format 'YYYY-MM-DD HH:MM:SS' when time is present, or 'YYYY-MM-DD' when only a date is present. "
        "Preserve the exact 4-digit year from the row or statement period; never invent time.\n"
        "   - Prefer actual transaction date over posting date (e.g., 'Дата совершения' over 'Дата отображения'; Alfa embedded YYYYMMDD; Sberbank first date+time).\n"
        "   - Mark is_pending=true for pending/processing holds ('Pending', 'В обработке').\n"
        "3. type & transfer_direction:\n"
        "   - TRANSFER: own-account moves, ATM cash deposit/withdrawal (MCC 6011/6536), savings/vault/pocket/копилка, "
        "KARTA-VKLAD/VKLAD-KARTA, FX exchanges ('Exchange to/from'), card top-ups ('Top-up', 'Пополнение счета с'), and P2P transfers. "
        "Set transfer_direction='OUTGOING' for debits and 'INCOMING' for credits.\n"
        "   - INCOME: salary, cashback/bonus/money-back, interest, merchant refunds (transfer_direction=null).\n"
        "   - EXPENSE: card purchases, bills, fees, services, ERIP payments (transfer_direction=null).\n"
        "   - Respect debit/credit columns and explicit signs strictly: in Alfa-Bank/BNB an unsigned amount is a credit; in Sberbank '+' is credit and unsigned is debit.\n"
        "4. merchant, operation_kind, city, mcc, note: keep clean merchant name (without card mask tails); "
        "preserve bank category in operation_kind and fee details in note when present."
    )
    return f"{base_rules}\n\n{FEW_SHOT_EXAMPLES}" if prompt_strategy == "few_shot" else base_rules


def build_vision_user_prompt(*, is_first_batch: bool, fallback_currency: str) -> str:
    if is_first_batch:
        return (
            f"Read the bank statement images (default account currency: {fallback_currency}). "
            "Extract header metadata and EVERY non-zero transaction row. "
            "Distinguish transaction amount from running balance, and transaction date from posting date."
        )
    return (
        f"Continuation pages of the same statement (default account currency: {fallback_currency}). "
        "Extract EVERY non-zero transaction row and closing_balance/period_to if shown."
    )


def build_categorization_prompt(categories: list[CategoryInput]) -> str:
    return (
        "Assign the most specific matching category_id for each transaction group using merchant, operation_kind, mcc, and note. "
        "Match type strictly: EXPENSE groups -> EXPENSE categories only; INCOME groups -> INCOME categories only. "
        "Return category_id=null if no specific category fits.\n"
        f"Categories: {format_categories_compact(categories)}"
    )

