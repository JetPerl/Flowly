import re
from decimal import Decimal

from app.domain.models import SignSource
from app.schemas import OperationType, TransferDirection

CASH_TRANSFER_MCCS: frozenset[str] = frozenset({"6010", "6011", "6536"})
P2P_TRANSFER_MCCS: frozenset[str] = frozenset({"4829", "6537", "6538"})

PDF_WORD_BREAK_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bсред\s+ств"), "средств"),
    (re.compile(r"\bч\s+ерез\b"), "через"),
    (re.compile(r"\bче\s+рез\b"), "через"),
    (re.compile(r"\bперев\s+од"), "перевод"),
    (re.compile(r"\bм\s+ежду\b"), "между"),
    (re.compile(r"\bс\s+четами\b"), "счетами"),
    (re.compile(r"\bа\s+к\b"), "ак"),
    (re.compile(r"\bот\s+о\s+круглений\b"), "от округлений"),
    (re.compile(r"\bпо\s+р\s+асписанию\b"), "по расписанию"),
    (re.compile(r"\bпополн\s+ение"), "пополнение"),
)

NON_TRANSFER_EXCLUSIONS: tuple[str, ...] = (
    "money-back",
    "moneyback",
    "cashback",
    "кэшбэк",
    "кешбэк",
    "вознагражден",
    "капитализац",
    "зачисление бонусов",
    "программы лояльности",
    "возврат",
    "refund",
    "мобильн",
    "mobil'naya",
    "svyaz",
    "связь",
    "коммунал",
    "покупка",
    "оплата товаров",
    "комиссия за перевод",
    "mobile bank: komissiya",
    "заработн",
    "зарплат",
    "отпускн",
    "salary",
    "payroll",
)

ERIP_SELF_CREDIT_MARKERS: tuple[str, ...] = (
    "зачисление средств на текущий счет",
    "зачисление средств на текущий счёт",
    "пополнение счета",
    "пополнение счёта",
    "пополнение карт",
    "пополнение вклад",
)

STRONG_TRANSFER_KEYWORDS: tuple[str, ...] = (
    # Cash / ATM
    "пополнение наличными",
    "пополнение картсчетов",
    "внесение наличных",
    "выдача наличных",
    "снятие наличных",
    "получение денег в банкомате",
    "bnb-bank cash",
    "cash deposit",
    "cash withdrawal",
    "atm withdrawal",
    "банкомат",
    # Savings / Deposits / Vaults / Pockets
    "копилк",
    "от округлений",
    "karta-vklad",
    "vklad-karta",
    "накопительн",
    "to pocket",
    "from pocket",
    "to vault",
    "from vault",
    "в карман",
    "из кармана",
    "в сейф",
    "из сейфа",
    # FX / Currency exchange & Top-ups (Revolut, Wise, multi-currency banks)
    "exchange to ",
    "exchange from ",
    "exchanged to ",
    "exchanged from ",
    "обмен на ",
    "обмен с ",
    "обмен валют",
    "wymiana na ",
    "wymiana z ",
    "top-up",
    "top up",
    "doładowanie",
    "пополнение счета с ",
    "пополнение счёта с ",
    "пополнение счета",
    "пополнение счёта",
    # Account-to-account & P2P transfers (RU / EN / PL / DE / FR)
    "bnb-bank p2p",
    "перевод между",
    "между своими счетами",
    "перевод через ак",
    "в рамках одного фл",
    "в/о операция",
    "зачисление средств на текущий счет",
    "зачисление средств на текущий счёт",
    "зачисление перевода",
    "перевод на осн",
    "перевод на карту",
    "перевод с карты",
    "перевод от ",
    "перевод, отправитель",
    "перевод, получатель",
    "perevod na kartu",
    "perevod s karty",
    "perevod sdbotechnobank",
    "alfa p2p",
    "поступление p2p",
    "поступление р2р",
    "p2p перевод",
    "р2р перевод",
    "p2p (",
    "р2р (",
    "с карты на карту",
    "transfers ak am",
    "отправление средств",
    "получение средств",
    "пополнение электронного кошелька",
    "вывод средств",
    "transfer to ",
    "transfer from ",
    "payment from ",
    "money added",
    "internal transfer",
    "own account transfer",
    "przelew od ",
    "przelew do ",
    "przelew własny",
    "überweisung",
    "virement",
)

INCOMING_DIRECTION_HINTS: tuple[str, ...] = (
    "пополнение",
    "внесение",
    "зачисление",
    "поступление",
    "vklad-karta",
    "перевод от",
    "перевод, отправитель",
    "отправитель:",
    "с вклада",
    "из копилки",
    "из кармана",
    "from pocket",
    "from vault",
    "cash deposit",
    "получение средств",
    "transfer from ",
    "exchange from ",
    "exchanged from ",
    "top-up",
    "top up",
    "doładowanie",
    "payment from ",
    "przelew od ",
)

OUTGOING_DIRECTION_HINTS: tuple[str, ...] = (
    "выдача",
    "снятие",
    "получение денег в банкомате",
    "списание",
    "karta-vklad",
    "перевод на",
    "перевод, получатель",
    "получатель:",
    "на копилку",
    "от округлений",
    "на вклад",
    "в карман",
    "to pocket",
    "to vault",
    "exchange to ",
    "exchanged to ",
    "alfa p2p",
    "perevod sdbotechnobank",
    "cash withdrawal",
    "atm withdrawal",
    "отправление средств",
    "банкомат",
    "вывод средств",
    "transfer to ",
    "przelew do ",
)

MCC_6012_TRANSFER_MARKERS: tuple[str, ...] = (
    "p2p",
    "р2р",
    "перевод",
    "perevod",
    "на карту",
    "с карты",
    "na kartu",
    "s karty",
    "card2card",
)


def _normalize_text(*parts: str | None) -> str:
    combined = " ".join(p for p in parts if p)
    text = " ".join(combined.lower().replace("ё", "е").split())
    for pattern, fixed in PDF_WORD_BREAK_PATTERNS:
        text = pattern.sub(fixed, text)
    return text


def _extract_explicit_sign(raw_amount: object) -> str | None:
    if isinstance(raw_amount, Decimal):
        return "-" if raw_amount < 0 else None
    if isinstance(raw_amount, (int, float)) and not isinstance(raw_amount, bool):
        return "-" if raw_amount < 0 else None
    if raw_amount is None:
        return None
    amt_str = str(raw_amount).strip()
    if amt_str.startswith(("-", "\u2212")):
        return "-"
    if amt_str.startswith("+"):
        return "+"
    return None


def _fallback_non_transfer_type(
    op_type: OperationType,
    raw_direction: str | None,
    raw_amount: object,
    text: str,
    sign_source: SignSource = SignSource.UNKNOWN,
) -> OperationType:
    if op_type != OperationType.TRANSFER:
        return op_type
    if sign_source == SignSource.COLUMN_DEBIT:
        return OperationType.EXPENSE
    if sign_source == SignSource.COLUMN_CREDIT:
        return OperationType.INCOME

    cleaned_dir = (raw_direction or "").strip().upper()
    if cleaned_dir == "INCOMING":
        return OperationType.INCOME
    if cleaned_dir == "OUTGOING":
        return OperationType.EXPENSE

    explicit_sign = _extract_explicit_sign(raw_amount)
    if explicit_sign == "-":
        return OperationType.EXPENSE
    if explicit_sign == "+":
        return OperationType.INCOME

    if any(kw in text for kw in INCOMING_DIRECTION_HINTS):
        return OperationType.INCOME
    if any(
        kw in text
        for kw in (
            "бонус",
            "кэшбэк",
            "кешбэк",
            "cashback",
            "money-back",
            "moneyback",
            "вознагражден",
            "возврат",
            "refund",
            "капитализац",
        )
    ):
        return OperationType.INCOME
    return OperationType.EXPENSE


def resolve_transfer_direction(
    raw_dir: str | None,
    original_type: OperationType,
    raw_amount: object,
    text: str,
    mcc: str | None = None,
    sign_source: SignSource = SignSource.UNKNOWN,
) -> TransferDirection:
    cleaned_dir = (raw_dir or "").strip().upper()
    if cleaned_dir in {"OUTGOING", "INCOMING"}:
        return TransferDirection(cleaned_dir)

    if sign_source == SignSource.COLUMN_DEBIT:
        return TransferDirection.OUTGOING
    if sign_source == SignSource.COLUMN_CREDIT:
        return TransferDirection.INCOMING
    if sign_source == SignSource.RUNNING_BALANCE:
        return TransferDirection.INCOMING if original_type == OperationType.INCOME else TransferDirection.OUTGOING

    explicit_sign = _extract_explicit_sign(raw_amount)
    if explicit_sign == "-":
        return TransferDirection.OUTGOING
    if explicit_sign == "+":
        return TransferDirection.INCOMING

    if sign_source != SignSource.DEFAULT:
        if original_type == OperationType.INCOME:
            return TransferDirection.INCOMING
        if original_type == OperationType.EXPENSE:
            return TransferDirection.OUTGOING

    if any(kw in text for kw in OUTGOING_DIRECTION_HINTS):
        return TransferDirection.OUTGOING
    if any(kw in text for kw in INCOMING_DIRECTION_HINTS):
        return TransferDirection.INCOMING

    if mcc == "6011":
        return TransferDirection.OUTGOING
    if mcc == "6536":
        return TransferDirection.INCOMING

    return TransferDirection.OUTGOING


def classify_transfer(
    op_type: OperationType,
    raw_direction: str | None,
    raw_amount: object,
    merchant: str | None,
    note: str | None,
    mcc: str | None,
    operation_kind: str | None = None,
    sign_source: SignSource = SignSource.UNKNOWN,
) -> tuple[OperationType, TransferDirection | None]:
    # Authoritative ATM/cash MCCs are ALWAYS transfers regardless of free-form user notes
    if mcc in CASH_TRANSFER_MCCS:
        full_text = _normalize_text(operation_kind, merchant, note)
        return (
            OperationType.TRANSFER,
            resolve_transfer_direction(raw_direction, op_type, raw_amount, full_text, mcc, sign_source),
        )

    # Evaluate exclusions strictly on bank merchant + operation_kind (NEVER on user note like "возврат долга")
    primary_text = _normalize_text(operation_kind, merchant)
    full_text = _normalize_text(operation_kind, merchant, note)

    if primary_text and any(excl in primary_text for excl in NON_TRANSFER_EXCLUSIONS):
        return _fallback_non_transfer_type(op_type, raw_direction, raw_amount, full_text, sign_source), None

    is_erip_self_credit = any(marker in full_text for marker in ERIP_SELF_CREDIT_MARKERS)
    if ("erip" in primary_text or "ерип" in primary_text) and not is_erip_self_credit:
        return _fallback_non_transfer_type(op_type, raw_direction, raw_amount, full_text, sign_source), None

    if op_type == OperationType.TRANSFER:
        return (
            OperationType.TRANSFER,
            resolve_transfer_direction(raw_direction, op_type, raw_amount, full_text, mcc, sign_source),
        )

    is_p2p_mcc = mcc in P2P_TRANSFER_MCCS
    is_transfer_keyword = any(kw in full_text for kw in STRONG_TRANSFER_KEYWORDS)
    kind_low = (operation_kind or "").strip().lower()
    is_explicit_transfer_kind = kind_low in {"перевод", "transfer", "topup", "top-up", "exchange", "atm"}

    is_6012_transfer = mcc == "6012" and any(kw in full_text for kw in MCC_6012_TRANSFER_MARKERS)

    if is_p2p_mcc or is_transfer_keyword or is_explicit_transfer_kind or is_6012_transfer:
        direction = resolve_transfer_direction(raw_direction, op_type, raw_amount, full_text, mcc, sign_source)
        return OperationType.TRANSFER, direction

    return op_type, None
