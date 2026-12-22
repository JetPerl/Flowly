import csv
import io
import math
import zipfile
from datetime import date, datetime
from decimal import Decimal
from xml.etree import ElementTree

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

from app.core.config import settings

MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024


class SpreadsheetExtractionError(ValueError):
    """Raised when an XLSX file is malformed, encrypted, or exceeds safety limits."""


def _check_xlsx_zip_safety(file_bytes: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            total_uncompressed = 0
            names = set(zf.namelist())
            if not any(n.startswith("xl/") for n in names):
                raise SpreadsheetExtractionError("Файл не является корректной таблицей XLSX.")
            for info in zf.infolist():
                total_uncompressed += max(0, info.file_size)
                if total_uncompressed > MAX_XLSX_UNCOMPRESSED_BYTES:
                    raise SpreadsheetExtractionError(
                        "XLSX-файл превышает допустимый распакованный размер."
                    )
    except zipfile.BadZipFile as exc:
        raise SpreadsheetExtractionError(
            "Не удалось открыть XLSX-файл. Возможно, файл повреждён или защищён паролем."
        ) from exc


def _format_cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, datetime):
        if value.hour == 0 and value.minute == 0 and value.second == 0 and value.microsecond == 0:
            return value.strftime("%Y-%m-%d")
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, Decimal):
        return format(value.normalize(), "f") if value == value.to_integral_value() else format(value, "f")
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            return ""
        rounded = round(value, 6)
        if rounded == int(rounded):
            return str(int(rounded))
        return f"{rounded:.6f}".rstrip("0").rstrip(".")
    return " ".join(str(value).replace("\r", " ").replace("\n", " ").split())


def extract_xlsx_pages(file_bytes: bytes) -> list[str]:
    """
    Extracts non-empty worksheets from an XLSX workbook as RFC-4180 CSV pages,
    ordered with the richest worksheet first.
    """
    _check_xlsx_zip_safety(file_bytes)

    try:
        wb = load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
    except (InvalidFileException, zipfile.BadZipFile, KeyError, ValueError, OSError, ElementTree.ParseError) as exc:
        raise SpreadsheetExtractionError(
            "Не удалось прочитать XLSX-файл выписки. Проверьте, что файл не повреждён и не защищён паролем."
        ) from exc

    sheets_csv: list[tuple[int, str]] = []
    max_rows = settings.max_xlsx_rows

    try:
        for ws in wb.worksheets:
            if getattr(ws, "sheet_state", "visible") == "hidden":
                continue

            buf = io.StringIO()
            writer = csv.writer(buf, delimiter=",", quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
            non_empty_rows = 0

            for row_idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
                if row_idx > max_rows:
                    raise SpreadsheetExtractionError(
                        f"XLSX-файл превышает допустимый лимит строк ({max_rows})."
                    )
                formatted = [_format_cell(cell) for cell in row]
                # Trim trailing empty columns
                while formatted and not formatted[-1]:
                    formatted.pop()
                if not any(formatted):
                    continue
                writer.writerow(formatted)
                non_empty_rows += 1

            if non_empty_rows > 0:
                sheets_csv.append((non_empty_rows, buf.getvalue().strip()))
    finally:
        wb.close()

    if not sheets_csv:
        raise SpreadsheetExtractionError("XLSX-файл не содержит данных для импорта.")

    # Place the primary (largest) worksheet first so tabular parser sees it immediately
    sheets_csv.sort(key=lambda item: item[0], reverse=True)
    return [csv_text for _, csv_text in sheets_csv]
