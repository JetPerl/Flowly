import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from app.core.currency import SUPPORTED_CURRENCIES, normalize_currency

TWO_PLACES = Decimal("0.01")

_UNICODE_MINUS_RE = re.compile(r"[\u2212\u2013\u2014]")
_SPACE_CHARS_RE = re.compile(r"[\xa0\u202f\u2009\t]+")
_STRICT_SPACE_GROUP_RE = re.compile(r"^\d{1,3}(?: \d{3})+$")
_STRICT_COMMA_GROUP_RE = re.compile(r"^\d{1,3}(?:,\d{3})+$")
_STRICT_DOT_GROUP_RE = re.compile(r"^\d{1,3}(?:\.\d{3})+$")

# Strict integer part: valid 3-digit thousand groups OR contiguous digits.
# Prevents gluing adjacent numbers like "Cafe 7 15,00" or "MCC 5411 12,50".
_INT_GROUPED_PART = (
    r"(?:"
    r"\d{1,3}(?:[ \xa0\u202f]\d{3})+"
    r"|\d{1,3}(?:,\d{3})+(?=\.\d{1,2}(?!\d))"
    r"|\d{1,3}(?:\.\d{3})+(?=,\d{1,2}(?!\d))"
    r"|\d+"
    r")"
)

_CURRENCY_CODES = "|".join(sorted(SUPPORTED_CURRENCIES))
_CURRENCY_SYMBOLS = r"€|\$|£|₽|₴|₸|₺|zł|zl|зл\.?|руб\.?"
_CURRENCY_CODES_OR_SYMBOLS = rf"(?:{_CURRENCY_CODES}|{_CURRENCY_SYMBOLS})"

# Guard boundaries to prevent capturing date parts like 01.11.2026
_NUM_LEFT = r"(?<!\d)(?<!\d[.,])"
_NUM_RIGHT = r"(?!\d|[.,]\d)"

STRICT_DECIMAL_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:[+-]\s?)?{_INT_GROUPED_PART}[.,]\d{{2}}){_NUM_RIGHT}\s*({_CURRENCY_CODES})?",
    re.IGNORECASE,
)

STRICT_CELL_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:[+-]\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}\s*({_CURRENCY_CODES})?",
    re.IGNORECASE,
)

STRICT_CURRENCY_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:[+-]\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}\s*({_CURRENCY_CODES})\b",
    re.IGNORECASE,
)

STRICT_SYMBOL_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:[+-]\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}\s*({_CURRENCY_SYMBOLS}|(?:{_CURRENCY_CODES})\b)?",
    re.IGNORECASE,
)

UNIVERSAL_SYMBOL_AMOUNT_RE = re.compile(
    rf"(?P<pre_sign>[+-]\s?)?(?P<pre_cur>{_CURRENCY_SYMBOLS}|(?:{_CURRENCY_CODES})\b)?\s*"
    rf"{_NUM_LEFT}(?P<num>(?:[+-]\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}"
    rf"\s*(?P<post_cur>{_CURRENCY_SYMBOLS}|(?:{_CURRENCY_CODES})\b)?",
    re.IGNORECASE,
)

_STRIP_EDGE_CURRENCY_RE = re.compile(
    rf"^(?:(?P<pre>{_CURRENCY_SYMBOLS}|(?:{_CURRENCY_CODES})\b)\s*)?"
    rf"(?P<body>.+?)"
    rf"(?:\s*(?P<post>{_CURRENCY_SYMBOLS}|(?:{_CURRENCY_CODES})\b))?$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class MatchedAmount:
    raw_number: str
    value: Decimal
    currency: str | None
    start: int
    end: int
    has_decimal: bool


def extract_symbol_amounts(text: str, fallback_currency: str | None = None) -> list[MatchedAmount]:
    """Extracts amounts supporting both prefix (€10.00, PLN 19.90) and suffix (10,00€, 19,90 zł)."""
    results: list[MatchedAmount] = []
    for m in UNIVERSAL_SYMBOL_AMOUNT_RE.finditer(text):
        pre_sign = (m.group("pre_sign") or "").strip()
        pre_cur = (m.group("pre_cur") or "").strip()
        num = (m.group("num") or "").strip()
        post_cur = (m.group("post_cur") or "").strip()

        raw_num = f"{pre_sign}{num}" if pre_sign and not num.startswith(("+", "-")) else num
        cur_token = post_cur or pre_cur or None
        parsed = try_parse_amount(raw_num)
        if parsed is None:
            continue
        cur_iso = normalize_currency(cur_token, fallback_currency or "BYN") if cur_token else None
        results.append(
            MatchedAmount(
                raw_number=raw_num,
                value=parsed,
                currency=cur_iso,
                start=m.start(),
                end=m.end(),
                has_decimal=("," in num or "." in num),
            )
        )
    return results


def is_pure_amount_token(token: str) -> bool:
    stripped = token.strip()
    if not stripped:
        return False
    m = UNIVERSAL_SYMBOL_AMOUNT_RE.fullmatch(stripped)
    if not m:
        return False
    return try_parse_amount(m.group("num")) is not None


def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _validate_space_grouping(body: str) -> str:
    """Ensures spaces inside a numeric string are only valid 3-digit thousand separators."""
    if " " not in body:
        return body

    int_part = body
    frac_suffix = ""
    last_dot = body.rfind(".")
    last_comma = body.rfind(",")
    last_sep_idx = max(last_dot, last_comma)
    if last_sep_idx != -1:
        after = body[last_sep_idx + 1 :]
        if " " in after:
            raise ValueError(f"Space inside fractional part: {body!r}")
        if after.isdigit() and len(after) in (1, 2):
            int_part = body[:last_sep_idx]
            frac_suffix = body[last_sep_idx:]

    if not _STRICT_SPACE_GROUP_RE.match(int_part):
        raise ValueError(f"Invalid space thousands grouping: {body!r}")

    return int_part.replace(" ", "") + frac_suffix


def parse_amount(raw: object) -> Decimal:
    """
    Strict locale-aware monetary amount parser:
    - "1 234,56" / "1\\xa0234.56" -> 1234.56
    - "1,234.56" -> 1234.56
    - "1.234,56" -> 1234.56
    - "1,234,567" -> 1234567
    - "- 7.35" / "(7.35)" / "−7.35" -> -7.35
    - "€10.00" / "19,90 zł" -> 10.00 / 19.90
    Rejects glued numbers ("7 15,00", "5411 12,50"), NaN/Inf, and booleans.
    """
    if isinstance(raw, bool) or raw is None:
        raise ValueError(f"Invalid amount value: {raw!r}")

    if isinstance(raw, Decimal):
        if not raw.is_finite():
            raise ValueError(f"Non-finite amount: {raw!r}")
        return raw

    if isinstance(raw, (int, float)):
        try:
            dec = Decimal(str(raw))
        except InvalidOperation as exc:
            raise ValueError(f"Invalid numeric amount: {raw!r}") from exc
        if not dec.is_finite():
            raise ValueError(f"Non-finite amount: {raw!r}")
        return dec

    text = str(raw).strip()
    if not text:
        raise ValueError("Empty amount string")

    text = _UNICODE_MINUS_RE.sub("-", text)
    text = _SPACE_CHARS_RE.sub(" ", text)
    text = re.sub(r" {2,}", " ", text).strip()

    # Accounting negative format: "(123.45)" -> "-123.45"
    accounting_negative = False
    if text.startswith("(") and text.endswith(")"):
        inner = text[1:-1].strip()
        if inner and not inner.startswith(("+", "-")):
            accounting_negative = True
            text = inner

    sign = "-" if accounting_negative else ""
    if text and text[0] in {"+", "-"}:
        sign = text[0]
        text = text[1:].lstrip()

    # Strip optional leading/trailing currency symbol/code (e.g. "€10.00", "19,90 zł")
    cur_m = _STRIP_EDGE_CURRENCY_RE.match(text)
    if cur_m and (cur_m.group("pre") or cur_m.group("post")):
        text = cur_m.group("body").strip()
        if not sign and text and text[0] in {"+", "-"}:
            sign = text[0]
            text = text[1:].lstrip()

    if not text:
        raise ValueError(f"Missing numeric portion in amount: {raw!r}")

    compact = _validate_space_grouping(text)

    if not re.fullmatch(r"\d[\d.,]*\d|\d", compact):
        raise ValueError(f"Disallowed characters in amount: {raw!r}")

    has_dot = "." in compact
    has_comma = "," in compact

    if has_dot and has_comma:
        last_dot = compact.rfind(".")
        last_comma = compact.rfind(",")
        if last_dot > last_comma:
            if compact.count(".") != 1:
                raise ValueError(f"Invalid separators in amount: {raw!r}")
            int_part, frac_part = compact.split(".")
            if not _STRICT_COMMA_GROUP_RE.match(int_part) or not frac_part.isdigit():
                raise ValueError(f"Invalid thousands grouping in amount: {raw!r}")
            normalized = f"{int_part.replace(',', '')}.{frac_part}"
        else:
            if compact.count(",") != 1:
                raise ValueError(f"Invalid separators in amount: {raw!r}")
            int_part, frac_part = compact.split(",")
            if not _STRICT_DOT_GROUP_RE.match(int_part) or not frac_part.isdigit():
                raise ValueError(f"Invalid thousands grouping in amount: {raw!r}")
            normalized = f"{int_part.replace('.', '')}.{frac_part}"
    elif has_comma:
        if compact.count(",") > 1:
            if not _STRICT_COMMA_GROUP_RE.match(compact):
                raise ValueError(f"Invalid thousands separators in amount: {raw!r}")
            normalized = compact.replace(",", "")
        else:
            int_part, tail = compact.split(",")
            if len(tail) == 3 and 1 <= len(int_part) <= 3 and int_part != "0":
                normalized = f"{int_part}{tail}"
            else:
                normalized = f"{int_part}.{tail}"
    elif has_dot:
        if compact.count(".") > 1:
            if not _STRICT_DOT_GROUP_RE.match(compact):
                raise ValueError(f"Invalid thousands separators in amount: {raw!r}")
            normalized = compact.replace(".", "")
        else:
            normalized = compact
    else:
        normalized = compact

    try:
        dec = Decimal(f"{sign}{normalized}")
    except InvalidOperation as exc:
        raise ValueError(f"Failed to convert amount to Decimal: {raw!r}") from exc

    if not dec.is_finite():
        raise ValueError(f"Non-finite amount: {raw!r}")
    return dec


def try_parse_amount(raw: object) -> Decimal | None:
    try:
        return parse_amount(raw)
    except ValueError:
        return None
