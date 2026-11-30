import logging
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation

from app.schemas import (
    CategoryInput,
    OperationType,
    ParsedOperation,
    StatementParseResponse,
    StatementSummary,
    TransferDirection,
)
from app.services.csv_parser import parse_money_flow_csv

logger = logging.getLogger(__name__)

DATE_RE = re.compile(r"\b(\d{2}\.\d{2}\.\d{4})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?")
AMOUNT_RE = re.compile(r"(?<!\d)([+-]?\s?\d[\d\s\xa0]*[.,]\d{2})(?!\d|\.\d)\s*(BYN|RUB|USD|EUR)?")
MCC_RE = re.compile(r"\b(\d{4})\b")

KEYWORD_CATEGORY_HINTS: dict[str, list[str]] = {
    "Продукты питания": ["green", "evroopt", "sosedi", "sem pyatnits", "pyaterochka", "lenta", "супермаркет"],
    "Рестораны и кафе": ["pizza", "bushe", "ресторан", "кафе"],
    "Фастфуд": ["mak.by", "burger", "franklins"],
    "Кофейни": ["kofeynya", "varka", "bulochnaya"],
    "Транспорт": ["transport", "metro", "avtobus", "транспорт"],
    "Такси": ["yandex.go", "такси"],
    "Топливо": ["azs", "belarusneft", "автомобиль"],
    "Медикаменты": ["apteka", "belpharmacia"],
    "Медицина": ["med.centr", "nordin"],
    "Одежда и покупки": ["wildberries", "goldapple", "kuchenland", "zolotoe yabloko"],
    "Связь и интернет": ["service a1", "t2 moscow", "связь"],
    "Развлечения": ["kinoteatr", "bukvoed", "развлечения"],
    "Пополнение счёта": ["пополнение", "vklad-karta", "bnb-bank cash"],
    "Кэшбэк и бонусы": ["бонус", "money-back"],
    "Переводы входящие": ["перевод от"],
    "Возвраты": ["возврат"],
}


def _parse_decimal(raw: str) -> Decimal:
    cleaned = raw.replace("\xa0", "").replace(" ", "").replace(",", ".")
    return Decimal(cleaned)


def _detect_bank_and_currency(text: str, fallback_currency: str) -> tuple[str | None, str]:
    low = text.lower()
    if "альфа-банк" in low or "alfa" in low:
        return "Альфа-Банк", "BYN"
    if "сбер" in low or "российский рубль" in low:
        return "Сбербанк", "RUB"
    if "бнб" in low or "bnb" in low:
        return "БНБ-Банк", "BYN"
    return None, fallback_currency


def _guess_category(line: str, op_type: OperationType, categories: list[CategoryInput]) -> int | None:
    if op_type == OperationType.TRANSFER:
        return None
    low = line.lower()
    by_name = {c.name.lower(): c.id for c in categories if c.type == op_type}
    for cat_name, keywords in KEYWORD_CATEGORY_HINTS.items():
        if cat_name.lower() in by_name and any(kw in low for kw in keywords):
            return by_name[cat_name.lower()]
    return None


def _extract_header_balance(text: str, patterns: list[str]) -> float | None:
    for pat in patterns:
        m = re.search(pat, text, flags=re.IGNORECASE)
        if m:
            try:
                return float(abs(_parse_decimal(m.group(1))))
            except (ValueError, InvalidOperation) as exc:
                logger.debug("Ошибка парсинга баланса (%s): %s", pat, exc)
    return None


def parse_with_regex_baseline(
    text: str,
    categories: list[CategoryInput],
    file_kind: str = "pdf",
    fallback_currency: str = "BYN",
) -> StatementParseResponse:
    """
    Базовое решение (baseline) на регулярных выражениях и эвристиках.
    Намеренно использует универсальные правила без привязки к шаблону каждого банка.
    """
    if file_kind == "csv":
        return parse_money_flow_csv(text, categories, fallback_currency)

    bank_name, currency = _detect_bank_and_currency(text, fallback_currency)
    opening = _extract_header_balance(
        text,
        [r"начало(?:\s+периода)?\s*[:|]?\s*([+-]?\s?\d[\d\s\xa0]*[.,]\d{2})"],
    )
    closing = _extract_header_balance(
        text,
        [r"конец(?:\s+периода)?\s*[:|]?\s*([+-]?\s?\d[\d\s\xa0]*[.,]\d{2})"],
    )

    operations: list[ParsedOperation] = []
    warnings: list[str] = []
    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        low = line.lower()
        if any(skip in low for skip in ("баланс на начало", "остаток на начало", "период:", "приход:", "списание:")):
            continue

        date_match = DATE_RE.search(line)
        amt_matches = list(AMOUNT_RE.finditer(DATE_RE.sub(" ", line)))
        if not date_match or not amt_matches:
            continue

        date_str, time_str = date_match.group(1), date_match.group(2)
        try:
            if time_str and len(time_str) == 8:
                dt = datetime.strptime(f"{date_str} {time_str}", "%d.%m.%Y %H:%M:%S")
            elif time_str:
                dt = datetime.strptime(f"{date_str} {time_str}", "%d.%m.%Y %H:%M")
            else:
                dt = datetime.strptime(date_str, "%d.%m.%Y")
        except ValueError:
            continue

        first_amt = amt_matches[0]
        raw_val = first_amt.group(1)
        signed_val = _parse_decimal(raw_val)
        abs_val = abs(signed_val)
        if abs_val == 0:
            warnings.append(f"RegEx baseline пропустил строку с нулевой суммой: {line[:60]}")
            continue

        op_cur = (first_amt.group(2) or currency).upper()
        transfer_dir: TransferDirection | None = None

        if any(kw in low for kw in ("копилк", "karta-vklad", "перевод с карты", "перевод между")):
            op_type = OperationType.TRANSFER
            if raw_val.strip().startswith("-"):
                transfer_dir = TransferDirection.OUTGOING
            elif raw_val.strip().startswith("+") or bank_name in {"Альфа-Банк", "БНБ-Банк"} and not any(kw in low for kw in ("копилк", "перевод с")):
                transfer_dir = TransferDirection.INCOMING
            else:
                transfer_dir = TransferDirection.OUTGOING
        elif raw_val.strip().startswith("+") or any(
            kw in low for kw in ("пополнение", "зачисление", "возврат", "vklad-karta", "перевод от", "money-back")
        ):
            op_type = OperationType.INCOME
        elif raw_val.strip().startswith("-"):
            op_type = OperationType.EXPENSE
        else:
            op_type = OperationType.EXPENSE

        if op_type == OperationType.INCOME:
            total_income += abs_val
        else:
            total_expense += abs_val

        mcc_match = MCC_RE.search(line.split("|")[-1]) if "|" in line else None
        mcc = mcc_match.group(1) if mcc_match and not mcc_match.group(1).startswith("202") else None

        operations.append(
            ParsedOperation(
                date_time=dt,
                amount=float(abs_val),
                currency=op_cur,
                type=op_type,
                transfer_direction=transfer_dir,
                merchant=None,
                mcc=mcc,
                suggested_category_id=_guess_category(line, op_type, categories),
                note=line[:180],
                is_pending="в обработке" in low,
                confidence=0.6,
            )
        )

    is_verified = False
    discrepancy: float | None = None
    if opening is not None and closing is not None:
        expected = Decimal(str(opening)) + total_income - total_expense
        diff = abs(expected - Decimal(str(closing)))
        discrepancy = float(round(diff, 2))
        is_verified = diff <= Decimal("0.02")

    dates = [op.date_time.date() for op in operations]
    return StatementParseResponse(
        bank_name=bank_name,
        currency=currency,
        period_from=min(dates) if dates else None,
        period_to=max(dates) if dates else None,
        summary=StatementSummary(
            opening_balance=opening,
            closing_balance=closing,
            total_income=float(total_income),
            total_expense=float(total_expense),
            is_balance_verified=is_verified,
            discrepancy=discrepancy,
        ),
        warnings=warnings,
        operations=operations,
    )
