import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta

DATE_TIME_FORMATS: tuple[tuple[str, bool], ...] = (
    ("%Y-%m-%dT%H:%M:%S", True),
    ("%Y-%m-%d %H:%M:%S", True),
    ("%Y-%m-%dT%H:%M", True),
    ("%Y-%m-%d %H:%M", True),
    ("%Y-%m-%d", False),
    ("%d.%m.%Y %H:%M:%S", True),
    ("%d.%m.%Y %H:%M", True),
    ("%d.%m.%Y", False),
    ("%d/%m/%Y %H:%M:%S", True),
    ("%d/%m/%Y %H:%M", True),
    ("%d/%m/%Y", False),
    ("%d-%m-%Y %H:%M:%S", True),
    ("%d-%m-%Y %H:%M", True),
    ("%d-%m-%Y", False),
)

DATE_FORMATS: tuple[str, ...] = tuple(fmt for fmt, _ in DATE_TIME_FORMATS)

RU_MONTHS_MAP: dict[str, str] = {
    "янв": "01",
    "январ": "01",
    "фев": "02",
    "феврал": "02",
    "мар": "03",
    "март": "03",
    "апр": "04",
    "апрел": "04",
    "май": "05",
    "мая": "05",
    "июн": "06",
    "июл": "07",
    "авг": "08",
    "август": "08",
    "сен": "09",
    "сент": "09",
    "окт": "10",
    "октябр": "10",
    "ноя": "11",
    "нояб": "11",
    "дек": "12",
    "декабр": "12",
}

EN_MONTHS_MAP: dict[str, str] = {
    "jan": "01",
    "january": "01",
    "feb": "02",
    "february": "02",
    "mar": "03",
    "march": "03",
    "apr": "04",
    "april": "04",
    "may": "05",
    "jun": "06",
    "june": "06",
    "jul": "07",
    "july": "07",
    "aug": "08",
    "august": "08",
    "sep": "09",
    "sept": "09",
    "september": "09",
    "oct": "10",
    "october": "10",
    "nov": "11",
    "november": "11",
    "dec": "12",
    "december": "12",
}

PL_MONTHS_MAP: dict[str, str] = {
    "sty": "01",
    "stycz": "01",
    "lut": "02",
    "mar": "03",
    "kwi": "04",
    "kwiet": "04",
    "maj": "05",
    "cze": "06",
    "czerw": "06",
    "lip": "07",
    "sie": "08",
    "sierp": "08",
    "wrz": "09",
    "wrzes": "09",
    "paź": "10",
    "paz": "10",
    "paźdz": "10",
    "pazdz": "10",
    "lis": "11",
    "listop": "11",
    "gru": "12",
    "grud": "12",
}

DE_MONTHS_MAP: dict[str, str] = {
    "jan": "01",
    "feb": "02",
    "mär": "03",
    "mar": "03",
    "apr": "04",
    "mai": "05",
    "jun": "06",
    "jul": "07",
    "aug": "08",
    "sep": "09",
    "okt": "10",
    "nov": "11",
    "dez": "12",
}

ALL_MONTHS_MAP: dict[str, str] = {
    **DE_MONTHS_MAP,
    **PL_MONTHS_MAP,
    **EN_MONTHS_MAP,
    **RU_MONTHS_MAP,
}

_MONTH_STEMS_PATTERN = (
    r"янв|фев|мар|апр|май|мая|июн|июл|авг|сен|сент|окт|ноя|нояб|дек|"
    r"jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|"
    r"sty|lut|kwi|maj|cze|lip|sie|wrz|paź|paz|lis|gru|"
    r"mär|mai|okt|dez"
)

BROKEN_TIME_RE = re.compile(r"(\d{2}):\s+(\d{2})")
STANDARD_DATE_RE = re.compile(
    r"\b(\d{2}[./]\d{2}[./]\d{4}|\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?"
)

# Day-first textual dates: "15 июл. 2026г.", "15 Jul 2026", "15 lip 2026", "15. Jul 2026"
REVOLUT_DATE_RE = re.compile(
    rf"\b(\d{{1,2}})\.?\s+({_MONTH_STEMS_PATTERN})[a-zа-яёąćęłńóśźżäöü]*\.?\s*(?:(\d{{4}})\s*(?:г\.?|r\.?)?)?",
    re.IGNORECASE,
)

# Month-first English dates: "Jul 15, 2026", "July 15 2026"
US_TEXTUAL_DATE_RE = re.compile(
    r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s*(?:(\d{4}))?",
    re.IGNORECASE,
)

PERIOD_MARGIN_DAYS = 5


@dataclass(frozen=True)
class ParsedDateTime:
    value: datetime
    has_time: bool


def resolve_month_number(token: str) -> str | None:
    key = token.strip().lower().rstrip(".")
    if key in ALL_MONTHS_MAP:
        return ALL_MONTHS_MAP[key]
    for prefix_len in (5, 4, 3):
        if len(key) >= prefix_len and key[:prefix_len] in ALL_MONTHS_MAP:
            return ALL_MONTHS_MAP[key[:prefix_len]]
    return None


def parse_textual_date(token: str, default_year: str | None = None) -> str | None:
    """Parses multilingual day-first or US month-first textual dates into DD.MM.YYYY."""
    m = REVOLUT_DATE_RE.search(token)
    if m:
        day = int(m.group(1))
        month = resolve_month_number(m.group(2))
        year = m.group(3) or default_year
        if month and year and 1 <= day <= 31:
            return f"{str(day).zfill(2)}.{month}.{year}"

    m_us = US_TEXTUAL_DATE_RE.search(token)
    if m_us:
        month = resolve_month_number(m_us.group(1))
        day = int(m_us.group(2))
        year = m_us.group(3) or default_year
        if month and year and 1 <= day <= 31:
            return f"{str(day).zfill(2)}.{month}.{year}"

    return None


def has_textual_date(line: str) -> bool:
    return bool(REVOLUT_DATE_RE.search(line) or US_TEXTUAL_DATE_RE.search(line))


def parse_flexible_datetime_with_precision(raw: str | datetime | None) -> ParsedDateTime | None:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        has_time = not (raw.hour == 0 and raw.minute == 0 and raw.second == 0 and raw.microsecond == 0)
        return ParsedDateTime(value=raw, has_time=has_time)

    cleaned = raw.strip()
    if not cleaned:
        return None
    cleaned = BROKEN_TIME_RE.sub(r"\1:\2", cleaned)
    # Strip trailing timezone Z or explicit offset only after trying ISO
    for fmt, has_time in DATE_TIME_FORMATS:
        try:
            return ParsedDateTime(value=datetime.strptime(cleaned, fmt), has_time=has_time)
        except ValueError:
            continue

    # Try slash-normalized ISO (YYYY/MM/DD -> YYYY-MM-DD)
    slash_norm = cleaned.replace("/", "-")
    for fmt, has_time in DATE_TIME_FORMATS[:5]:
        try:
            return ParsedDateTime(value=datetime.strptime(slash_norm, fmt), has_time=has_time)
        except ValueError:
            continue

    try:
        iso_str = cleaned[:-1] + "+00:00" if cleaned.endswith("Z") else cleaned
        dt = datetime.fromisoformat(iso_str)
        if dt.tzinfo is not None:
            dt = dt.replace(tzinfo=None)
        has_time = ("T" in cleaned or " " in cleaned) and ":" in cleaned
        return ParsedDateTime(value=dt, has_time=has_time)
    except ValueError:
        pass

    # Fallback: textual date with explicit 4-digit year
    parsed_txt = parse_textual_date(cleaned, default_year=None)
    if parsed_txt:
        try:
            return ParsedDateTime(value=datetime.strptime(parsed_txt, "%d.%m.%Y"), has_time=False)
        except ValueError:
            return None

    return None


def parse_flexible_datetime(raw: str | datetime | None) -> datetime | None:
    parsed = parse_flexible_datetime_with_precision(raw)
    return parsed.value if parsed is not None else None


def parse_flexible_date(raw: str | datetime | None) -> date | None:
    dt = parse_flexible_datetime(raw)
    return dt.date() if dt is not None else None


def repair_date_year_if_needed(
    dt: datetime,
    explicit_from: date | None,
    explicit_to: date | None,
    margin_days: int = PERIOD_MARGIN_DAYS,
) -> tuple[datetime, bool]:
    if explicit_from is None or explicit_to is None:
        return dt, False

    margin = timedelta(days=margin_days)
    lower = explicit_from - margin
    upper = explicit_to + margin
    if lower <= dt.date() <= upper:
        return dt, False

    candidate_years = sorted({explicit_from.year, explicit_to.year})
    valid_candidates: list[datetime] = []
    for year in candidate_years:
        if year == dt.year:
            continue
        try:
            shifted = dt.replace(year=year)
        except ValueError:
            continue
        if lower <= shifted.date() <= upper:
            valid_candidates.append(shifted)

    if len(valid_candidates) == 1:
        return valid_candidates[0], True

    return dt, False
