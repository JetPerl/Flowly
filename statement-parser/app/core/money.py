import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from app.core.currency import SUPPORTED_CURRENCIES, normalize_currency

TWO_PLACES = Decimal("0.01")

_UNICODE_MINUS_RE = re.compile(r"[\u2212\u2013\u2014]")
_SPACE_CHARS_RE = re.compile(r"[\xa0\u202f\u2009\t]+")
_APOSTROPHE_RE = re.compile(r"['\u2019]")
_STRICT_SPACE_GROUP_RE = re.compile(r"^\d{1,3}(?: \d{3})+$")
_STRICT_COMMA_GROUP_RE = re.compile(r"^\d{1,3}(?:,\d{3})+$")
_STRICT_DOT_GROUP_RE = re.compile(r"^\d{1,3}(?:\.\d{3})+$")
_STRICT_APOSTROPHE_GROUP_RE = re.compile(r"^\d{1,3}(?:'\d{3})+$")

# Strict integer part: valid 3-digit thousand groups (space, apostrophe, comma, dot) OR contiguous digits.
# Prevents gluing adjacent numbers like "Cafe 7 15,00" or "MCC 5411 12,50".
_INT_GROUPED_PART = (
    r"(?:"
    r"\d{1,3}(?:[ \xa0\u202f'\u2019]\d{3})+"
    r"|\d{1,3}(?:,\d{3})+(?=\.\d{1,2}(?!\d))"
    r"|\d{1,3}(?:\.\d{3})+(?=,\d{1,2}(?!\d))"
    r"|\d+"
    r")"
)

_CURRENCY_CODES = "|".join(sorted(SUPPORTED_CURRENCIES))
# Non-letter currency symbols vs alphabetic symbols (alphabetic tokens MUST have word boundaries!)
_NON_LETTER_SYMBOLS = r"€|\$|£|₽|₴|₸|₺|₪|₹|₩|฿|¥"
_ALPHA_SYMBOLS = r"(?<![A-Za-zА-Яа-яЁё])(?:zł|zl|зл\.?|руб\.?|р\.|грн\.?)(?![A-Za-zА-Яа-яЁё])"
_BOUNDED_ISO_CODES_UPPER = rf"(?<![A-Za-zА-Яа-яЁё])(?-i:{_CURRENCY_CODES})(?![A-Za-zА-Яа-яЁё])"
_BOUNDED_ISO_CODES_ANY = rf"(?<![A-Za-zА-Яа-яЁё])(?:{_CURRENCY_CODES})(?![A-Za-zА-Яа-яЁё])"
_PRE_CURRENCY_TOKEN = rf"(?:{_NON_LETTER_SYMBOLS}|{_ALPHA_SYMBOLS}|{_BOUNDED_ISO_CODES_UPPER})"
_POST_CURRENCY_TOKEN = rf"(?:{_NON_LETTER_SYMBOLS}|{_ALPHA_SYMBOLS}|{_BOUNDED_ISO_CODES_ANY})"

_SIGN = r"[+\-\u2212]"
_DR_CR_SUFFIX = r"(?:\s*(?P<drcr>(?-i:DR|CR|Dr|Cr|dr|cr))\b)?"

# Guard boundaries to prevent capturing date parts like 01.11.2026
_NUM_LEFT = r"(?<!\d)(?<!\d[.,])"
_NUM_RIGHT = r"(?!\d|[.,]\d)"

STRICT_DECIMAL_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:{_SIGN}\s?)?{_INT_GROUPED_PART}[.,]\d{{2}}){_NUM_RIGHT}\s*({_BOUNDED_ISO_CODES_ANY})?",
    re.IGNORECASE,
)

STRICT_CELL_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:{_SIGN}\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}\s*({_BOUNDED_ISO_CODES_ANY})?",
    re.IGNORECASE,
)

STRICT_CURRENCY_AMOUNT_RE = re.compile(
    rf"{_NUM_LEFT}((?:{_SIGN}\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}\s*({_BOUNDED_ISO_CODES_ANY})",
    re.IGNORECASE,
)

UNIVERSAL_SYMBOL_AMOUNT_RE = re.compile(
    rf"(?P<pre_sign>{_SIGN}\s?)?(?P<pre_cur>{_PRE_CURRENCY_TOKEN})?\s*"
    rf"{_NUM_LEFT}(?P<num>(?:{_SIGN}\s?)?{_INT_GROUPED_PART}(?:[.,]\d{{1,2}})?){_NUM_RIGHT}"
    rf"\s*(?P<post_cur>{_POST_CURRENCY_TOKEN})?{_DR_CR_SUFFIX}",
    re.IGNORECASE,
)

_EDGE_DR_CR_RE = re.compile(r"^(?P<body>.+?)\s+(?P<drcr>DR|CR)\.?$", re.IGNORECASE)

_STRIP_EDGE_CURRENCY_RE = re.compile(
    rf"^(?:(?P<pre>{_NON_LETTER_SYMBOLS}|{_ALPHA_SYMBOLS}|{_BOUNDED_ISO_CODES_ANY})\s*)?"
    rf"(?P<body>.+?)"
    rf"(?:\s*(?P<post>{_NON_LETTER_SYMBOLS}|{_ALPHA_SYMBOLS}|{_BOUNDED_ISO_CODES_ANY}))?$",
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
    dr_cr: str | None = None


def extract_symbol_amounts(text: str, fallback_currency: str | None = None) -> list[MatchedAmount]:
    """Extracts amounts supporting prefix (€10.00, PLN 19.90), suffix (10,00€, 19,90 zł), Unicode minus, and DR/CR."""
    results: list[MatchedAmount] = []
    for m in UNIVERSAL_SYMBOL_AMOUNT_RE.finditer(text):
        pre_sign = _UNICODE_MINUS_RE.sub("-", (m.group("pre_sign") or "").strip())
        pre_cur = (m.group("pre_cur") or "").strip()
        num = _UNICODE_MINUS_RE.sub("-", (m.group("num") or "").strip())
        post_cur = (m.group("post_cur") or "").strip()
        drcr = (m.group("drcr") or "").strip().upper() or None

        raw_num = f"{pre_sign}{num}" if pre_sign and not num.startswith(("+", "-")) else num
        if drcr == "DR" and not raw_num.startswith(("+", "-")):
            raw_num = f"-{raw_num}"
        elif drcr == "CR" and not raw_num.startswith(("+", "-")):
            raw_num = f"+{raw_num}"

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
                dr_cr=drcr,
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


def _validate_apostrophe_grouping(body: str) -> str:
    """Validates Swiss apostrophe thousand separators (e.g. 1'234.56 or 1'234'567)."""
    if "'" not in body:
        return body

    int_part = body
    frac_suffix = ""
    last_dot = body.rfind(".")
    last_comma = body.rfind(",")
    last_sep_idx = max(last_dot, last_comma)
    if last_sep_idx != -1:
        after = body[last_sep_idx + 1 :]
        if "'" in after:
            raise ValueError(f"Apostrophe inside fractional part: {body!r}")
        if after.isdigit() and len(after) in (1, 2):
            int_part = body[:last_sep_idx]
            frac_suffix = body[last_sep_idx:]

    if not _STRICT_APOSTROPHE_GROUP_RE.match(int_part):
        raise ValueError(f"Invalid apostrophe thousands grouping: {body!r}")

    return int_part.replace("'", "") + frac_suffix


def parse_amount(raw: object, *, dot_thousands: bool = False) -> Decimal:
    """
    Strict locale-aware monetary amount parser:
    - "1 234,56" / "1\\xa0234.56" / "1'234.56" -> 1234.56
    - "1,234.56" / "1.234,56" -> 1234.56
    - "1,234,567" / "1.234.567" -> 1234567
    - "- 7.35" / "(7.35)" / "−7.35" / "7.35 DR" -> -7.35
    - "7.35 CR" -> 7.35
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
    text = _APOSTROPHE_RE.sub("'", text)
    text = re.sub(r" {2,}", " ", text).strip()

    # Optional trailing DR/CR accounting markers
    drcr_sign = ""
    drcr_m = _EDGE_DR_CR_RE.match(text)
    if drcr_m:
        text = drcr_m.group("body").strip()
        drcr_sign = "-" if drcr_m.group("drcr").upper() == "DR" else "+"

    # Accounting negative format: "(123.45)" -> "-123.45"
    accounting_negative = False
    if text.startswith("(") and text.endswith(")"):
        inner = text[1:-1].strip()
        if inner and not inner.startswith(("+", "-")):
            accounting_negative = True
            text = inner

    sign = "-" if accounting_negative else drcr_sign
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

    compact = _validate_apostrophe_grouping(_validate_space_grouping(text))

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
            int_part, tail = compact.split(".")
            if dot_thousands and len(tail) == 3 and 1 <= len(int_part) <= 3 and int_part != "0":
                normalized = f"{int_part}{tail}"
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


def try_parse_amount(raw: object, *, dot_thousands: bool = False) -> Decimal | None:
    try:
        return parse_amount(raw, dot_thousands=dot_thousands)
    except ValueError:
        return None
