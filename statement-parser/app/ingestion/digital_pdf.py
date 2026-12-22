import re

import pdfplumber

ROW_DATE_LINE_RE = re.compile(
    r"^\|?\s*(?:\d{2}[./-]\d{2}[./-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?\s*\|?$"
)

BORDERLESS_HEADER_TOKENS: tuple[tuple[str, ...], ...] = (
    # Russian (split and single-amount column statements)
    ("списания", "пополнения", "остаток"),
    ("расход", "приход", "остаток"),
    ("дата", "описание", "списания"),
    ("дата", "описание", "пополнения"),
    ("дата", "описание", "сумма"),
    ("дата", "примечание", "сумма"),
    ("дата", "назначение", "сумма"),
    ("дата", "детали", "сумма"),
    # English (Revolut, Wise, Monzo, N26, Chase, generic)
    ("date", "description", "money out"),
    ("date", "description", "money in"),
    ("date", "description", "paid out"),
    ("date", "description", "paid in"),
    ("date", "description", "debit"),
    ("date", "description", "credit"),
    ("date", "description", "amount"),
    ("date", "details", "amount"),
    ("date", "narrative", "amount"),
    ("paid out", "paid in", "balance"),
    ("money out", "money in", "balance"),
    # Polish (Revolut PL, PKO, mBank, etc.)
    ("data", "opis", "wypływy"),
    ("data", "opis", "wpływy"),
    ("data", "opis", "wypłaty"),
    ("data", "opis", "wpłaty"),
    ("data", "opis", "kwota"),
    ("wypływy", "wpływy", "saldo"),
    # German
    ("datum", "beschreibung", "saldo"),
    ("datum", "buchungstext", "betrag"),
    ("datum", "beschreibung", "betrag"),
    # French / Spanish
    ("date", "libellé", "montant"),
    ("fecha", "concepto", "importe"),
)

_DESC_HEADER_HINTS = (
    "описан",
    "description",
    "детал",
    "примечан",
    "назначен",
    "opis",
    "details",
    "narrative",
    "beschreibung",
    "buchungstext",
    "libellé",
    "concepto",
)
_AMOUNT_HEADER_HINTS = (
    "списан",
    "расход",
    "пополнен",
    "приход",
    "остаток",
    "сумма",
    "paid",
    "money",
    "debit",
    "credit",
    "balance",
    "amount",
    "wypływ",
    "wpływ",
    "wypłat",
    "wpłat",
    "kwota",
    "saldo",
    "betrag",
    "montant",
    "importe",
)
_BALANCE_NEIGHBOR_HINTS = ("остаток", "баланс", "средств", "balance", "saldo")
_NUMERIC_WORD_RE = re.compile(r"^[+\-\u2212]?[€$£₽₴₸₺¥]?\d[\d.,']*[€$£₽₴₸₺¥]?$")


def clean_cell(value: str | None) -> str:
    if not value:
        return ""
    return " ".join(str(value).split())


def expand_merged_table_row(row: list[str | None]) -> list[list[str]]:
    """Splits merged pdfplumber rows when N operations are stacked in one cell separated by newlines."""
    non_empty_splits: list[list[str]] = []
    for cell in row:
        if cell is None:
            continue
        lines = [ln.strip() for ln in str(cell).splitlines() if ln.strip()]
        if lines:
            non_empty_splits.append(lines)

    if len(non_empty_splits) >= 2:
        first_lines = non_empty_splits[0]
        n = len(first_lines)
        if n >= 2 and all(ROW_DATE_LINE_RE.match(ln) for ln in first_lines):
            if all(len(parts) == n for parts in non_empty_splits):
                expanded: list[list[str]] = []
                for idx in range(n):
                    sub_row: list[str] = []
                    for cell in row:
                        if cell is None or not str(cell).strip():
                            sub_row.append("")
                        else:
                            parts = [ln.strip() for ln in str(cell).splitlines() if ln.strip()]
                            sub_row.append(clean_cell(parts[idx]) if idx < len(parts) else "")
                    expanded.append(sub_row)
                return expanded

            # Only split multi-line cells when every over-length cell is an exact multiple of n
            # (prevents corrupting descriptions when row 1 has 3 lines and row 2 has 1 line)
            matching_n_cols = sum(1 for parts in non_empty_splits if len(parts) == n)
            has_uneven_overflow = any(len(parts) > n and len(parts) % n != 0 for parts in non_empty_splits)
            if matching_n_cols >= 2 and not has_uneven_overflow:
                expanded = []
                for idx in range(n):
                    sub_row = []
                    for cell in row:
                        if cell is None or not str(cell).strip():
                            sub_row.append("")
                            continue
                        parts = [ln.strip() for ln in str(cell).splitlines() if ln.strip()]
                        if len(parts) == n:
                            sub_row.append(clean_cell(parts[idx]))
                        elif len(parts) > n:
                            chunk_len = len(parts) // n
                            start = idx * chunk_len
                            sub_row.append(clean_cell(" ".join(parts[start : start + chunk_len])))
                        else:
                            sub_row.append(clean_cell(parts[idx]) if idx < len(parts) else "")
                    expanded.append(sub_row)
                return expanded

    cleaned = [clean_cell(c) for c in row]
    return [cleaned] if any(cleaned) else []


def _group_words_into_lines(words: list[dict], y_tolerance: float = 3.5) -> list[list[dict]]:
    if not words:
        return []

    def _word_mid_y(w: dict) -> float:
        top = float(w["top"])
        bottom = float(w.get("bottom", top))
        return (top + bottom) / 2.0

    sorted_words = sorted(words, key=lambda w: (_word_mid_y(w), float(w["x0"])))
    lines: list[list[dict]] = []
    current_line: list[dict] = [sorted_words[0]]
    current_mid = _word_mid_y(sorted_words[0])

    for w in sorted_words[1:]:
        mid = _word_mid_y(w)
        if abs(mid - current_mid) <= y_tolerance:
            current_line.append(w)
        else:
            lines.append(sorted(current_line, key=lambda item: float(item["x0"])))
            current_line = [w]
            current_mid = mid

    if current_line:
        lines.append(sorted(current_line, key=lambda item: float(item["x0"])))
    return lines


def _is_amount_column(title: str) -> bool:
    low = title.lower()
    return any(k in low for k in _AMOUNT_HEADER_HINTS)


def _calibrate_amount_split_points(
    centers: list[tuple[float, float, str]],
    split_points: list[float],
    body_lines: list[list[dict]],
    page_w: float,
) -> list[float]:
    """
    Refines boundaries between right-aligned numeric columns (e.g., Paid out / Paid in / Balance)
    using actual numeric token x-coordinates in body rows so wide EUR/PLN values do not bleed.
    """
    calibrated = list(split_points)
    sample_lines = body_lines[:40]
    if not sample_lines:
        return calibrated

    col_x0s: dict[int, list[float]] = {i: [] for i in range(len(centers))}
    col_x1s: dict[int, list[float]] = {i: [] for i in range(len(centers))}
    amt_cols = [i for i, (_x0, _x1, title) in enumerate(centers) if _is_amount_column(title)]
    if not amt_cols:
        return calibrated

    left_pad = max(25.0, page_w * 0.058)
    right_pad = max(14.0, page_w * 0.034)

    for line_w in sample_lines:
        for w in line_w:
            if not _NUMERIC_WORD_RE.match(w["text"]):
                continue
            wx0, wx1 = float(w["x0"]), float(w["x1"])
            best_col: int | None = None
            best_dist = float("inf")
            for c_idx in amt_cols:
                hx0, hx1, _ = centers[c_idx]
                if hx0 - left_pad <= wx1 <= hx1 + right_pad:
                    dist = min(abs(wx1 - hx1), abs(wx0 - hx0))
                    if dist < best_dist:
                        best_dist = dist
                        best_col = c_idx
            if best_col is not None:
                col_x0s[best_col].append(wx0)
                col_x1s[best_col].append(wx1)

    for c_idx in range(len(centers) - 1):
        left_title = centers[c_idx][2]
        right_title = centers[c_idx + 1][2]
        if _is_amount_column(left_title) and _is_amount_column(right_title):
            left_x1s = col_x1s.get(c_idx) or [centers[c_idx][1]]
            right_x0s = col_x0s.get(c_idx + 1) or [centers[c_idx + 1][0]]
            max_left = max(left_x1s)
            min_right = min(right_x0s)
            if max_left < min_right:
                calibrated[c_idx + 1] = (max_left + min_right) / 2.0
        elif any(k in left_title.lower() for k in _DESC_HEADER_HINTS) and _is_amount_column(right_title):
            right_x0s = col_x0s.get(c_idx + 1)
            if right_x0s:
                min_right = min(right_x0s)
                if min_right > centers[c_idx][1] + 10.0:
                    calibrated[c_idx + 1] = min(calibrated[c_idx + 1], min_right - 4.0)

    return calibrated


def _extract_borderless_page(page: pdfplumber.page.Page) -> str:
    """
    Reconstructs pipe-delimited columns ('|') for borderless statements (Revolut, Wise, T-Bank, etc.)
    when a multilingual transaction table header is detected.
    """
    words = page.extract_words(x_tolerance=2, y_tolerance=3) or []
    if not words:
        return ""

    page_w = float(getattr(page, "width", 595.0) or 595.0)
    col_gap_thresh = max(10.0, page_w * 0.022)
    desc_gap_thresh = max(50.0, page_w * 0.115)
    desc_amt_pad = max(28.0, page_w * 0.07)

    lines_words = _group_words_into_lines(words)
    header_idx: int | None = None
    col_bounds: list[tuple[str, float, float]] = []

    for idx, line_w in enumerate(lines_words):
        line_low = " ".join(w["text"].lower() for w in line_w)
        if any(all(tok in line_low for tok in combo) for combo in BORDERLESS_HEADER_TOKENS):
            cols: list[list[dict]] = [[line_w[0]]]
            for w in line_w[1:]:
                prev = cols[-1][-1]
                if float(w["x0"]) - float(prev["x1"]) > col_gap_thresh:
                    cols.append([w])
                else:
                    cols[-1].append(w)

            if len(cols) >= 3:
                last_x1 = float(cols[-1][-1]["x1"])
                for neighbor_idx in (idx - 1, idx + 1):
                    if 0 <= neighbor_idx < len(lines_words):
                        n_words = lines_words[neighbor_idx]
                        n_text = " ".join(w["text"].lower() for w in n_words)
                        if not any(ch.isdigit() for ch in n_text):
                            extra_right = [w for w in n_words if float(w["x0"]) > last_x1 + col_gap_thresh]
                            if extra_right and any(tok in n_text for tok in _BALANCE_NEIGHBOR_HINTS):
                                cols.append(extra_right)
                                last_x1 = float(extra_right[-1]["x1"])
                                break

                header_idx = idx
                centers = [(float(c[0]["x0"]), float(c[-1]["x1"]), " ".join(x["text"] for x in c)) for c in cols]
                split_points: list[float] = [0.0]
                for c_idx in range(len(centers) - 1):
                    _x0, x1, title = centers[c_idx]
                    next_x0, _nx1, next_title = centers[c_idx + 1]
                    t_low = title.lower()
                    is_desc_to_amt = (
                        any(k in t_low for k in _DESC_HEADER_HINTS) and _is_amount_column(next_title)
                    )
                    if is_desc_to_amt and (next_x0 - x1) > desc_gap_thresh:
                        split_points.append(max(x1 + 10.0, next_x0 - desc_amt_pad))
                    else:
                        split_points.append((x1 + next_x0) / 2.0)
                split_points.append(page_w)

                split_points = _calibrate_amount_split_points(
                    centers=centers,
                    split_points=split_points,
                    body_lines=lines_words[idx + 1 :],
                    page_w=page_w,
                )

                for c_idx, (_x0, _x1, title) in enumerate(centers):
                    col_bounds.append((title, split_points[c_idx], split_points[c_idx + 1]))
                break

    if header_idx is None or not col_bounds:
        return "\n".join(" ".join(w["text"] for w in line_w) for line_w in lines_words).strip()

    out_lines: list[str] = []
    for idx, line_w in enumerate(lines_words):
        if idx < header_idx:
            if idx == header_idx - 1 and " ".join(w["text"].lower() for w in line_w).strip() in {
                "остаток",
                "конечный",
                "баланс",
                "balance",
            }:
                continue
            out_lines.append(" ".join(w["text"] for w in line_w))
            continue
        if idx == header_idx:
            out_lines.append(" | ".join(col[0] for col in col_bounds))
            continue
        if idx == header_idx + 1:
            next_low = " ".join(w["text"].lower() for w in line_w).strip()
            if next_low in {"средств", "баланс", "операции", "balance"}:
                continue

        cells: list[list[str]] = [[] for _ in col_bounds]
        for w in line_w:
            cx = (float(w["x0"]) + float(w["x1"])) / 2.0
            placed = False
            for c_idx, (_title, left_b, right_b) in enumerate(col_bounds):
                if left_b <= cx <= right_b:
                    cells[c_idx].append(w["text"])
                    placed = True
                    break
            if not placed:
                cells[-1].append(w["text"])
        out_lines.append(" | ".join(" ".join(c) for c in cells))

    return "\n".join(out_lines).strip()


def _is_meaningful_table(table: pdfplumber.table.Table, rows: list[list[str | None]]) -> bool:
    """Filters out micro-frames like QR codes or logos mistakenly detected as tables."""
    x0, top, x1, bottom = (float(v) for v in table.bbox)
    width = x1 - x0
    height = bottom - top
    if width < 120.0 or height < 18.0:
        return False
    non_empty_rows = [r for r in rows if any((c or "").strip() for c in r)]
    if not non_empty_rows:
        return False
    max_cols = max(len(r) for r in non_empty_rows)
    if max_cols < 2:
        return False
    return not (len(non_empty_rows) == 1 and max_cols <= 2 and height < 45.0)


def _safe_crop(
    page: pdfplumber.page.Page,
    x0: float,
    top: float,
    x1: float,
    bottom: float,
) -> pdfplumber.page.CroppedPage | None:
    """Clamps crop coordinates strictly within page.bbox to prevent pdfplumber ValueError on bleed tables."""
    px0, ptop, px1, pbottom = (float(v) for v in page.bbox)
    cx0 = max(px0, min(px1, float(x0)))
    ctop = max(ptop, min(pbottom, float(top)))
    cx1 = max(px0, min(px1, float(x1)))
    cbottom = max(ptop, min(pbottom, float(bottom)))
    if cx1 - cx0 <= 1.0 or cbottom - ctop <= 1.0:
        return None
    try:
        return page.crop((cx0, ctop, cx1, cbottom))
    except ValueError:
        return None


def extract_digital_page(page: pdfplumber.page.Page) -> str:
    """Extracts bordered tables and non-table text top-to-bottom without duplicating side-by-side tables."""
    raw_tables = sorted(page.find_tables(), key=lambda t: (t.bbox[1], t.bbox[0]))
    tables_with_rows: list[tuple[tuple[float, float, float, float], list[list[str | None]]]] = []
    px0, ptop, px1, pbottom = (float(v) for v in page.bbox)

    for t in raw_tables:
        rows = t.extract() or []
        if _is_meaningful_table(t, rows):
            clamped = (
                max(px0, min(px1, float(t.bbox[0]))),
                max(ptop, min(pbottom, float(t.bbox[1]))),
                max(px0, min(px1, float(t.bbox[2]))),
                max(ptop, min(pbottom, float(t.bbox[3]))),
            )
            tables_with_rows.append((clamped, rows))

    if not tables_with_rows:
        return _extract_borderless_page(page)

    parts: list[str] = []
    cursor_y = ptop

    for idx, (bbox, rows) in enumerate(tables_with_rows):
        x0, top_y, x1, bottom_y = bbox

        if top_y - cursor_y > 6.0:
            gap_crop = _safe_crop(page, px0, cursor_y, px1, top_y)
            if gap_crop is not None:
                gap_text = _extract_borderless_page(gap_crop)
                if gap_text:
                    parts.append(gap_text)

        # Compute non-overlapping side bounds so side-by-side tables are NEVER extracted twice
        left_bound = px0
        right_bound = px1
        for j, (other_bbox, _other_rows) in enumerate(tables_with_rows):
            if j == idx:
                continue
            ox0, otop, ox1, obottom = other_bbox
            if otop < bottom_y - 2.0 and obottom > top_y + 2.0:
                if ox1 <= x0 + 2.0:
                    left_bound = max(left_bound, ox1)
                elif ox0 >= x1 - 2.0:
                    right_bound = min(right_bound, ox0)

        if x0 - left_bound > 40.0 and bottom_y - top_y > 6.0:
            left_crop = _safe_crop(page, left_bound, top_y, x0, bottom_y)
            if left_crop is not None:
                left_text = _extract_borderless_page(left_crop)
                if left_text:
                    parts.append(left_text)

        for row in rows:
            for cleaned in expand_merged_table_row(row):
                parts.append(" | ".join(cleaned))

        if right_bound - x1 > 40.0 and bottom_y - top_y > 6.0:
            right_crop = _safe_crop(page, x1, top_y, right_bound, bottom_y)
            if right_crop is not None:
                right_text = _extract_borderless_page(right_crop)
                if right_text:
                    parts.append(right_text)

        cursor_y = max(cursor_y, bottom_y)

    if pbottom - cursor_y > 6.0:
        footer_crop = _safe_crop(page, px0, cursor_y, px1, pbottom)
        if footer_crop is not None:
            footer_text = _extract_borderless_page(footer_crop)
            if footer_text:
                parts.append(footer_text)

    return "\n".join(parts).strip()
