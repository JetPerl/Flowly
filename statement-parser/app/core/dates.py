import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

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
    # 2-digit year EU/CIS formats
    ("%d.%m.%y %H:%M:%S", True),
    ("%d.%m.%y %H:%M", True),
    ("%d.%m.%y", False),
    ("%d/%m/%y %H:%M:%S", True),
    ("%d/%m/%y %H:%M", True),
    ("%d/%m/%y", False),
    ("%d-%m-%y %H:%M:%S", True),
    ("%d-%m-%y %H:%M", True),
    ("%d-%m-%y", False),
    # 12-hour AM/PM EU/ISO formats
    ("%Y-%m-%d %I:%M:%S %p", True),
    ("%Y-%m-%d %I:%M %p", True),
    ("%d.%m.%Y %I:%M:%S %p", True),
    ("%d.%m.%Y %I:%M %p", True),
    ("%d/%m/%Y %I:%M:%S %p", True),
    ("%d/%m/%Y %I:%M %p", True),
)

US_DATE_TIME_FORMATS: tuple[tuple[str, bool], ...] = (
    ("%m/%d/%Y %H:%M:%S", True),
    ("%m/%d/%Y %H:%M", True),
    ("%m/%d/%Y %I:%M:%S %p", True),
    ("%m/%d/%Y %I:%M %p", True),
    ("%m/%d/%Y", False),
    ("%m-%d-%Y %H:%M:%S", True),
    ("%m-%d-%Y %H:%M", True),
    ("%m-%d-%Y", False),
    ("%m/%d/%y %H:%M:%S", True),
    ("%m/%d/%y %H:%M", True),
    ("%m/%d/%y %I:%M %p", True),
    ("%m/%d/%y", False),
)

# Exact full and abbreviated month forms across RU, EN, PL, DE, FR, ES, IT, UK, BE, LT, CS, TR.
# Exact matching prevents false positives on words like "Market", "Decathlon", "Маркет", "Nova".
RU_MONTHS_MAP: dict[str, str] = {
    "янв": "01", "январь": "01", "января": "01",
    "фев": "02", "февр": "02", "февраль": "02", "февраля": "02",
    "мар": "03", "март": "03", "марта": "03",
    "апр": "04", "апрель": "04", "апреля": "04",
    "май": "05", "мая": "05",
    "июн": "06", "июнь": "06", "июня": "06",
    "июл": "07", "июль": "07", "июля": "07",
    "авг": "08", "август": "08", "августа": "08",
    "сен": "09", "сент": "09", "сентябрь": "09", "сентября": "09",
    "окт": "10", "октябрь": "10", "октября": "10",
    "ноя": "11", "нояб": "11", "ноябрь": "11", "ноября": "11",
    "дек": "12", "декабрь": "12", "декабря": "12",
}

EN_MONTHS_MAP: dict[str, str] = {
    "jan": "01", "january": "01",
    "feb": "02", "february": "02",
    "mar": "03", "march": "03",
    "apr": "04", "april": "04",
    "may": "05",
    "jun": "06", "june": "06",
    "jul": "07", "july": "07",
    "aug": "08", "august": "08",
    "sep": "09", "sept": "09", "september": "09",
    "oct": "10", "october": "10",
    "nov": "11", "november": "11",
    "dec": "12", "december": "12",
}

PL_MONTHS_MAP: dict[str, str] = {
    "sty": "01", "styczeń": "01", "stycznia": "01",
    "lut": "02", "luty": "02", "lutego": "02",
    "mar": "03", "marzec": "03", "marca": "03",
    "kwi": "04", "kwiecień": "04", "kwietnia": "04",
    "maj": "05", "maja": "05",
    "cze": "06", "czerwiec": "06", "czerwca": "06",
    "lip": "07", "lipiec": "07", "lipca": "07",
    "sie": "08", "sierpień": "08", "sierpnia": "08",
    "wrz": "09", "wrzesień": "09", "września": "09",
    "paź": "10", "paz": "10", "październik": "10", "października": "10",
    "lis": "11", "listopad": "11", "listopada": "11",
    "gru": "12", "grudzień": "12", "grudnia": "12",
}

DE_MONTHS_MAP: dict[str, str] = {
    "jan": "01", "januar": "01", "jän": "01", "jänner": "01",
    "feb": "02", "februar": "02",
    "mär": "03", "märz": "03", "mrz": "03",
    "apr": "04", "april": "04",
    "mai": "05",
    "jun": "06", "juni": "06",
    "jul": "07", "juli": "07",
    "aug": "08", "august": "08",
    "sep": "09", "sept": "09", "september": "09",
    "okt": "10", "oktober": "10",
    "nov": "11", "november": "11",
    "dez": "12", "dezember": "12",
}

EXTRA_EU_CIS_MONTHS_MAP: dict[str, str] = {
    # French
    "janv": "01", "janvier": "01", "févr": "02", "fevr": "02", "février": "02", "fevrier": "02",
    "mars": "03", "avr": "04", "avril": "04", "juin": "06", "juil": "07", "juillet": "07",
    "août": "08", "aout": "08", "septembre": "09", "octobre": "10", "novembre": "11",
    "déc": "12", "décembre": "12", "decembre": "12",
    # Spanish
    "ene": "01", "enero": "01", "febrero": "02", "marzo": "03", "abr": "04", "abril": "04",
    "mayo": "05", "junio": "06", "julio": "07", "ago": "08", "agosto": "08",
    "septiembre": "09", "octubre": "10", "noviembre": "11", "dic": "12", "diciembre": "12",
    # Italian
    "gen": "01", "gennaio": "01", "febbraio": "02", "aprile": "04", "mag": "05", "maggio": "05",
    "giu": "06", "giugno": "06", "lug": "07", "luglio": "07", "set": "09", "settembre": "09",
    "ott": "10", "ottobre": "10", "dicembre": "12",
    # Ukrainian / Belarusian
    "січ": "01", "січня": "01", "студ": "01", "студзеня": "01",
    "лют": "02", "лютого": "02", "лютага": "02",
    "бер": "03", "березня": "03", "сак": "03", "сакавіка": "03",
    "квіт": "04", "квітня": "04", "крас": "04", "красавіка": "04",
    "трав": "05", "травня": "05", "траўня": "05",
    "черв": "06", "червня": "06", "чэрв": "06", "чэрвеня": "06",
    "лип": "07", "липня": "07", "ліп": "07", "ліпеня": "07",
    "серп": "08", "серпня": "08", "жніўня": "08",
    "вер": "09", "вересня": "09", "верасня": "09",
    "жовт": "10", "жовтня": "10", "кастр": "10", "кастрычніка": "10",
    "лист": "11", "листопада": "11", "лістапада": "11",
    "груд": "12", "грудня": "12", "снеж": "12", "снежня": "12",
    # Czech
    "led": "01", "ledna": "01", "úno": "02", "února": "02", "bře": "03", "března": "03",
    "dub": "04", "dubna": "04", "kvě": "05", "května": "05", "čvn": "06", "června": "06",
    "čvc": "07", "července": "07", "srp": "08", "srpna": "08", "zář": "09", "září": "09",
    "říj": "10", "října": "10", "pro": "12", "prosince": "12",
    # Turkish
    "oca": "01", "ocak": "01", "şub": "02", "şubat": "02", "nis": "04", "nisan": "04",
    "mayıs": "05", "haz": "06", "haziran": "06", "tem": "07", "temmuz": "07",
    "ağu": "08", "ağustos": "08", "eyl": "09", "eylül": "09", "eki": "10", "ekim": "10",
    "kas": "11", "kasım": "11", "ara": "12", "aralık": "12",
    # Lithuanian
    "saus": "01", "vas": "02", "kov": "03", "bal": "04", "geg": "05", "birž": "06",
    "liep": "07", "rugp": "08", "rugs": "09", "spal": "10", "lapkr": "11", "gruod": "12",
}

ALL_MONTHS_MAP: dict[str, str] = {
    **EXTRA_EU_CIS_MONTHS_MAP,
    **DE_MONTHS_MAP,
    **PL_MONTHS_MAP,
    **EN_MONTHS_MAP,
    **RU_MONTHS_MAP,
}

_LETTER_CHAR = r"[a-zа-яёąćęłńóśźżäöüßàâçéèêëîïôùûüñìòığşіїєўčřžěůáíúý]"
_ALL_MONTH_TOKENS_ALT = "|".join(re.escape(k) for k in sorted(ALL_MONTHS_MAP.keys(), key=len, reverse=True))
_EN_MONTH_TOKENS_ALT = "|".join(re.escape(k) for k in sorted(EN_MONTHS_MAP.keys(), key=len, reverse=True))

BROKEN_TIME_RE = re.compile(r"(\d{2}):\s+(\d{2})")
STANDARD_DATE_RE = re.compile(
    r"\b(\d{2}[./-]\d{2}[./-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})"
    r"(?:\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?))?",
    re.IGNORECASE,
)

# Day-first textual dates with EXACT month token boundaries: "15 июл. 2026г.", "15 Jul 2026", "10 lip 2026"
REVOLUT_DATE_RE = re.compile(
    rf"(?<!\d)(\d{{1,2}})\.?\s+({_ALL_MONTH_TOKENS_ALT})(?!{_LETTER_CHAR})\.?\s*(?:(\d{{4}})\s*(?:г\.?|r\.?)?)?",
    re.IGNORECASE,
)

# Month-first English dates with EXACT month token boundaries: "Jul 15, 2026", "July 15 2026"
US_TEXTUAL_DATE_RE = re.compile(
    rf"(?<!{_LETTER_CHAR})({_EN_MONTH_TOKENS_ALT})(?!{_LETTER_CHAR})\.?\s+(\d{{1,2}})(?!\d),?\s*(?:(\d{{4}}))?",
    re.IGNORECASE,
)

_SLASH_PAIR_RE = re.compile(r"\b(\d{2})/(\d{2})/(\d{2,4})\b")

PERIOD_MARGIN_DAYS = 5


@dataclass(frozen=True)
class ParsedDateTime:
    value: datetime
    has_time: bool
    tz_name: str | None = None


def resolve_month_number(token: str) -> str | None:
    key = token.strip().lower().rstrip(".")
    return ALL_MONTHS_MAP.get(key)


def detect_us_date_order(lines: Sequence[str]) -> bool:
    """Detects MM/DD/YYYY vs DD/MM/YYYY across document lines by inspecting values > 12."""
    eu_evidence = 0
    us_evidence = 0
    for ln in lines[:200]:
        for m in _SLASH_PAIR_RE.finditer(ln):
            first, second = int(m.group(1)), int(m.group(2))
            if first > 12 and 1 <= second <= 12:
                eu_evidence += 1
            elif second > 12 and 1 <= first <= 12:
                us_evidence += 1
    return us_evidence > 0 and eu_evidence == 0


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


def _format_tz_name(dt: datetime) -> str | None:
    if dt.tzinfo is None:
        return None
    offset = dt.utcoffset()
    if offset is None:
        return None
    if offset == timedelta(0):
        return "UTC"
    total_minutes = int(offset.total_seconds() // 60)
    sign = "+" if total_minutes >= 0 else "-"
    hours, mins = divmod(abs(total_minutes), 60)
    return f"UTC{sign}{hours:02d}:{mins:02d}"


def parse_flexible_datetime_with_precision(
    raw: str | datetime | None,
    *,
    prefer_us_dates: bool = False,
) -> ParsedDateTime | None:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        tz_name = _format_tz_name(raw)
        naive = raw.astimezone(UTC).replace(tzinfo=None) if raw.tzinfo is not None and tz_name == "UTC" else raw.replace(tzinfo=None)
        has_time = not (naive.hour == 0 and naive.minute == 0 and naive.second == 0 and naive.microsecond == 0)
        return ParsedDateTime(value=naive, has_time=has_time, tz_name=tz_name)

    cleaned = raw.strip()
    if not cleaned:
        return None
    cleaned = BROKEN_TIME_RE.sub(r"\1:\2", cleaned)
    cleaned = re.sub(r"\s+([AP]M)$", r" \1", cleaned, flags=re.IGNORECASE)

    format_order = (
        (*US_DATE_TIME_FORMATS, *DATE_TIME_FORMATS)
        if prefer_us_dates
        else (*DATE_TIME_FORMATS, *US_DATE_TIME_FORMATS)
    )
    for fmt, has_time in format_order:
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
        iso_str = cleaned[:-1] + "+00:00" if cleaned.endswith(("Z", "z")) else cleaned
        dt = datetime.fromisoformat(iso_str)
        tz_name = _format_tz_name(dt)
        if dt.tzinfo is not None:
            dt = dt.replace(tzinfo=None)
        has_time = ("T" in cleaned or "t" in cleaned or " " in cleaned) and ":" in cleaned
        return ParsedDateTime(value=dt, has_time=has_time, tz_name=tz_name)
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


def parse_flexible_datetime(raw: str | datetime | None, *, prefer_us_dates: bool = False) -> datetime | None:
    parsed = parse_flexible_datetime_with_precision(raw, prefer_us_dates=prefer_us_dates)
    return parsed.value if parsed is not None else None


def parse_flexible_date(raw: str | datetime | None, *, prefer_us_dates: bool = False) -> date | None:
    dt = parse_flexible_datetime(raw, prefer_us_dates=prefer_us_dates)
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
