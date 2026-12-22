import re

from app.core.currency import normalize_currency_homoglyphs
from app.core.dates import BROKEN_TIME_RE, STANDARD_DATE_RE, has_textual_date
from app.core.money import STRICT_DECIMAL_AMOUNT_RE

DATE_START_RE = re.compile(r"\b(?:\d{2}[./-]\d{2}[./-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})\b")

HEADER_STOP_MARKERS = (
    "дата | примечание",
    "дата операции (мск)",
    "дата отображения | дата совершения",
    "дата и время отображения",
    "операции по счету",
    "операции по счёту",
    "account transactions",
    "transakcje na koncie",
    "дата и время транзакции",
    "date | description",
    "data | opis",
)

TABLE_HEADER_SUBSTRINGS = (
    "сумма в валюте счета",
    "сумма в валюте счёта",
    "остаток средств",
    "дата отображения",
    "дата операции (мск)",
    "валюта операции",
    "детали операции",
    "paid out",
    "money out",
    "wypływy",
)

NOISE_LINE_SUBSTRINGS = (
    "продолжение на следующей странице",
    "пао сбербанк. генеральная лицензия",
    "денежные средства списываются",
    "в выписке отображаются только",
    "срок обработки операций",
    "документ подписан",
    "сведения о сертификате",
    "согласно статье 6 закона",
    "скачать электронный формат",
    "проверить подпись можно",
    "для проверки подлинности",
    "предоставляя qr-код",
    "зайдите в приложение",
    "нажмите кнопку в верхнем",
    "получите документ в электронном",
    "по курсу банка на дату",
    "сообщите об утере",
    "получите помощь в приложении",
    "отсканируйте qr-код",
    "report lost or stolen card",
    "get help directly in app",
    "scan the qr code",
    "revolut bank uab is a credit institution",
    "revolut bank uab  банк",
    "наша деятельность авторизована",
    "вклады защищены",
    "подробнее о государственном",
    "deposit insurance",
    "zgłoś zgubienie lub kradzież",
    "uzyskaj pomoc bezpośrednio",
    "zeskanuj kod qr",
)

PAGE_COUNTER_RE = re.compile(
    r"^(?:страница\s+\d+\s+из\s+\d+|page\s+\d+\s+of\s+\d+|strona\s+\d+\s+z\s+\d+|\d+\s*/\s*\d+)$",
    re.IGNORECASE,
)

# Safe Sberbank broken-thousands regex:
# Matches ONLY pipe-bounded wrapped cells ("| 019,00 5 |") or leading-zero wrap ("019,00 5"),
# preventing false swaps like "295,00 10" -> "10 295,00".
SBER_BROKEN_AMOUNT_RE = re.compile(
    r"(?:(?<=\|\s)(\d{3},\d{2})\s+(\d{1,3})(?=\s*\|)|(?<!\d)(0\d{2},\d{2})\s+(\d{1,3})(?=\s*\||\s*$))"
)
# Protects BOTH comma and dot decimals (never strips "150000" from "150000.50")!
SBER_AUTH_CODE_RE = re.compile(r"(?<![\d.,*])\b\d{6}\b(?![\d.,])")
SBER_CONT_HEADER_RE = re.compile(r"^(\d{2}\.\d{2}\.\d{4})\s+(\d{6})\s*(.*)$")
SBER_CARD_WRAP_RE = re.compile(
    r"^(?:по\s+(?:карте|сч[её]ту)\s*|карте\s*)?(?:\*{2,}\d{4}|\[CARD_MASKED\])\.?$",
    re.IGNORECASE,
)
SBER_AMOUNT_RE = STRICT_DECIMAL_AMOUNT_RE
SBER_CONT_MARKERS = (
    "операция по карте",
    "операция по счету",
    "операция по счёту",
    "оплата по qr",
    "перевод сбп",
    "vklad-karta",
    "karta-vklad",
    "перевод от",
    "перевод на",
    "rus.",
    "mobile bank",
    "карта ****",
)

BELINVEST_SPLIT_DEC_RE = re.compile(r"(?<!\d)(\d+\.\d)\s*(?:\|\s*)?(\d)(?=\s|$|\|)")
BELINVEST_TIME_ONLY_RE = re.compile(r"^\|?\s*(\d{2}:\d{2}(?::\d{2})?)\s*\|?$")
BELINVEST_ID_LINE_RE = re.compile(r"^\|?\s*\d{7,12}\s*\|?$")

_REVOLUT_REJECTED_START_MARKERS = (
    "отклоненные операции",
    "отклонённые операции",
    "reverted",
    "declined transactions",
    "failed transactions",
    "odrzucone transakcje",
    "cofnięte transakcje",
)
_REVOLUT_RESUME_SECTION_MARKERS = (
    "операции по счету",
    "операции по счёту",
    "account transactions",
    "transakcje na koncie",
    "pending transactions",
    "операции в обработке",
    "oczekujące transakcje",
)

_UNICODE_MINUS_BEFORE_NUM_RE = re.compile(r"[\u2212\u2013\u2014](?=\s*(?:[€$£₽₴₸₺¥]?\s*\d))")


def repair_sber_broken_thousands(line: str) -> str:
    def _swap(m: re.Match[str]) -> str:
        if m.group(1) is not None:
            return f"{m.group(2)} {m.group(1)}"
        return f"{m.group(4)} {m.group(3)}"

    return SBER_BROKEN_AMOUNT_RE.sub(_swap, line)


def normalize_text(text: str) -> str:
    cleaned = normalize_currency_homoglyphs(text)
    cleaned = _UNICODE_MINUS_BEFORE_NUM_RE.sub("-", cleaned)
    cleaned = BROKEN_TIME_RE.sub(r"\1:\2", cleaned)
    return cleaned.replace("\ufffd", " ")


def is_noise_line(line: str) -> bool:
    stripped = line.strip()
    if not stripped:
        return True
    low = " ".join(stripped.lower().replace("|", " ").split())
    if PAGE_COUNTER_RE.match(low):
        return True
    return any(tok in low for tok in NOISE_LINE_SUBSTRINGS)


def _serialize_row_with_headers(line: str, header_cols: list[str]) -> str:
    if len(header_cols) < 3 or "|" not in line:
        return line
    cells = [c.strip() for c in line.split("|")]
    if len(cells) != len(header_cols):
        return line
    labeled = [f"{col}: {val}" for col, val in zip(header_cols, cells) if col and val]
    return " | ".join(labeled) if labeled else line


def preprocess_sberbank_lines(lines: list[str]) -> list[str]:
    """
    Merges multi-line Sberbank records into single transaction lines so both table parsing
    and LLM chunking never split Line 1 (date/time/amount) from Line 2 (processing date + auth code + merchant).
    """
    merged: list[str] = []
    for raw_line in lines:
        if is_noise_line(raw_line):
            continue
        cleaned = repair_sber_broken_thousands(raw_line)
        cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
        if not cleaned or cleaned.replace("|", "").strip() == "":
            continue

        flat = " ".join(c.strip() for c in cleaned.split("|") if c.strip())
        low = flat.lower()
        # Skip signature/footer metadata safely (never `break`, so page headers/footers never truncate multi-page PDFs)
        if low.startswith(("сертификат:", "владелец:", "действителен:", "дата подписи:", "дата формирования")):
            continue

        cont_m = SBER_CONT_HEADER_RE.match(flat)
        if cont_m and merged:
            desc_part = cont_m.group(3).strip()
            if desc_part:
                merged[-1] = f"{merged[-1]} | Описание: {desc_part}"
            continue

        if (SBER_CARD_WRAP_RE.match(flat) or low.startswith(("по карте", "карте ", "по счету", "по счёту"))) and merged:
            merged[-1] = f"{merged[-1]} {flat}"
            continue

        cleaned_no_auth = SBER_AUTH_CODE_RE.sub("", cleaned)
        cleaned_no_auth = re.sub(r"\s{2,}", " ", cleaned_no_auth).strip()
        has_amount = bool(SBER_AMOUNT_RE.search(cleaned_no_auth))
        has_date = bool(DATE_START_RE.search(cleaned_no_auth))
        is_continuation = (
            not has_amount
            and not has_date
            and bool(merged)
            and (any(marker in low for marker in SBER_CONT_MARKERS) or "описание:" not in merged[-1].lower())
        )
        if is_continuation:
            desc_part = " ".join(c.strip() for c in cleaned_no_auth.split("|") if c.strip())
            merged[-1] = f"{merged[-1]} | Описание: {desc_part}"
        else:
            merged.append(cleaned_no_auth)
    return merged


def preprocess_belinvest_lines(lines: list[str]) -> list[str]:
    merged: list[str] = []
    seen_first_op = False
    for raw_line in lines:
        line = BELINVEST_SPLIT_DEC_RE.sub(r"\1\2", raw_line)
        low = line.lower()
        if "остаток на начало периода" in low or "валюта кошелька:" in low or "дата открытия кошелька:" in low:
            continue
        if "итого обороты за период" in low or "остаток на конец периода" in low:
            continue

        if "дата и время транзакции" in low or ("приход" in low and "расход" in low and "|" in line):
            merged.append(line)
            continue

        if DATE_START_RE.search(line) and "|" in line:
            seen_first_op = True
            merged.append(line)
            continue

        if not seen_first_op:
            merged.append(line)
            continue

        time_m = BELINVEST_TIME_ONLY_RE.match(line)
        if time_m and merged:
            t_str = time_m.group(1)
            prev = merged[-1]
            prev_date_m = re.match(r"^(\|?\s*\d{2}\.\d{2}\.\d{4})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?(.*)$", prev)
            if prev_date_m and not prev_date_m.group(2):
                merged[-1] = f"{prev_date_m.group(1)} {t_str}{prev_date_m.group(3)}"
                continue

        if BELINVEST_ID_LINE_RE.match(line) and merged:
            merged[-1] = f"{merged[-1]} | {line.strip(' |')}"
            continue

        if merged:
            compact = line.replace("|", " ").strip()
            if compact:
                merged[-1] = f"{merged[-1]} {compact}"
            continue

        merged.append(line)
    return merged


def strip_revolut_rejected_lines(lines: list[str]) -> list[str]:
    cleaned: list[str] = []
    skipping_rejected = False
    for line in lines:
        low = " ".join(line.lower().replace("|", " ").split())
        if any(
            low.startswith(marker) or (marker in low and not STANDARD_DATE_RE.search(line))
            for marker in _REVOLUT_REJECTED_START_MARKERS
        ) and (
            any(tok in low for tok in ("операц", "transaction", "transakc", "отклон"))
            or low in {"reverted", "declined"}
        ):
            skipping_rejected = True
            continue
        if skipping_rejected:
            if any(marker in low for marker in _REVOLUT_RESUME_SECTION_MARKERS):
                skipping_rejected = False
            else:
                continue
        cleaned.append(line)
    return cleaned


def split_header_and_operation_lines(pages: list[str]) -> tuple[str, str, list[str]]:
    """
    Splits statement text into (header_text, table_header, op_lines).
    Uses structural table header detection (map_table_columns) in addition to markers so
    unknown banks ALWAYS keep their column headers across chunks 2..N!
    """
    from app.banks.table_parser import map_table_columns

    all_lines: list[str] = []
    for page in pages:
        for line in page.splitlines():
            stripped = normalize_text(line.strip())
            if stripped:
                all_lines.append(stripped)

    if not all_lines:
        return "", "", []

    split_idx: int | None = None
    table_header = ""
    for idx, line in enumerate(all_lines[:100]):
        low = line.lower()
        if any(marker in low for marker in HEADER_STOP_MARKERS):
            table_header = line
            split_idx = idx + 1
            break
        if "|" in line:
            cells = [c.strip() for c in line.split("|")]
            if len(cells) >= 3 and map_table_columns(cells) is not None:
                table_header = line
                split_idx = idx + 1
                break

    if split_idx is None:
        for idx, line in enumerate(all_lines[:80]):
            low = line.lower()
            if any(
                skip in low
                for skip in (
                    "дата выписки",
                    "период",
                    "сформирован",
                    "дата открытия",
                    "generated on",
                    "statement date",
                    "period",
                )
            ):
                continue
            if DATE_START_RE.search(line) or has_textual_date(line):
                split_idx = idx
                break
        if split_idx is None:
            split_idx = min(10, len(all_lines))

    header_cols = [c.strip() for c in table_header.split("|")] if table_header else []
    header_end = split_idx - 1 if table_header else split_idx
    header_lines = [ln for ln in all_lines[:header_end] if not is_noise_line(ln)]
    header_text = "\n".join(header_lines)

    filtered_tail = strip_revolut_rejected_lines(all_lines[split_idx:])
    op_lines: list[str] = []
    for line in filtered_tail:
        if is_noise_line(line):
            continue
        low = " ".join(line.lower().replace("|", " ").split())
        has_date = bool(DATE_START_RE.search(line) or has_textual_date(line))
        if not has_date and any(hdr in low for hdr in TABLE_HEADER_SUBSTRINGS):
            continue
        if not has_date and "|" in line and map_table_columns([c.strip() for c in line.split("|")]) is not None:
            continue
        op_lines.append(_serialize_row_with_headers(line, header_cols))

    header_low = f"{header_text} {table_header}".lower()
    if "сбер" in header_low or "дата операции (мск)" in header_low or "код авторизации" in header_low:
        op_lines = preprocess_sberbank_lines(op_lines)

    return header_text, table_header, op_lines
