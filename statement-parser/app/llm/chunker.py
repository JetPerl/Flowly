from app.banks.normalizers import SBER_CONT_HEADER_RE
from app.core.dates import STANDARD_DATE_RE, has_textual_date
from app.core.money import quantize_money, try_parse_amount
from app.enrichment.categorizer import normalize_merchant


def _starts_new_operation_block(line: str) -> bool:
    # Sberbank Line 2 ("DD.MM.YYYY 219917 MERCHANT...") starts with a date+6-digit auth code
    # and MUST stay attached to Line 1 rather than starting a new block.
    flat = " ".join(c.strip() for c in line.split("|") if c.strip())
    if SBER_CONT_HEADER_RE.match(flat):
        return False
    return bool(STANDARD_DATE_RE.search(line) or has_textual_date(line))


def group_operation_blocks(lines: list[str]) -> list[list[str]]:
    """
    Groups multi-line transactions (Revolut FX/fee/party lines, Sberbank 2-3 line blocks,
    Belinvestbank wraps) into atomic blocks so chunking never splits one transaction across LLM calls.
    """
    blocks: list[list[str]] = []
    for line in lines:
        if not blocks or _starts_new_operation_block(line):
            blocks.append([line])
        else:
            blocks[-1].append(line)
    return blocks


def chunk_lines(lines: list[str], chunk_size: int, max_chunk_chars: int = 2800) -> list[list[str]]:
    if not lines:
        return []
    if chunk_size <= 0:
        return [lines]

    blocks = group_operation_blocks(lines)
    chunks: list[list[str]] = []
    current: list[str] = []
    current_blocks = 0
    current_chars = 0

    for block in blocks:
        block_chars = sum(len(ln) + 1 for ln in block)
        if current and (current_blocks >= chunk_size or current_chars + block_chars > max_chunk_chars):
            chunks.append(current)
            current = list(block)
            current_blocks = 1
            current_chars = block_chars
        else:
            current.extend(block)
            current_blocks += 1
            current_chars += block_chars

    if current:
        chunks.append(current)
    return chunks


def _op_boundary_signature(op: dict) -> tuple[str, str, str, str, str] | None:
    dt_key = str(op.get("date_time") or "").strip()
    amt_dec = try_parse_amount(op.get("amount"))
    if not dt_key or amt_dec is None:
        return None
    amt_key = str(quantize_money(abs(amt_dec)))
    cur_key = str(op.get("currency") or "").strip().upper()
    type_key = str(op.get("type") or "").strip().upper()
    merch_key = normalize_merchant(op.get("merchant"))
    return (dt_key, amt_key, cur_key, type_key, merch_key)


def deduplicate_boundary_operations(
    indexed_ops: list[tuple[int, dict]],
    boundary_window: int = 4,
) -> list[dict]:
    """
    Removes duplicate operations ONLY across adjacent chunk boundaries (tail of chunk i-1 vs head of chunk i).
    Identical legitimate transactions within the same chunk or in non-adjacent positions are preserved.
    """
    if not indexed_ops:
        return []

    by_chunk: dict[int, list[dict]] = {}
    chunk_order: list[int] = []
    for chunk_idx, op in indexed_ops:
        if chunk_idx not in by_chunk:
            by_chunk[chunk_idx] = []
            chunk_order.append(chunk_idx)
        by_chunk[chunk_idx].append(op)

    result: list[dict] = []
    prev_tail_sigs: set[tuple[str, str, str, str, str]] = set()
    prev_chunk_idx: int | None = None

    for c_idx in chunk_order:
        ops = by_chunk[c_idx]
        is_adjacent = prev_chunk_idx is not None and c_idx == prev_chunk_idx + 1
        kept_in_chunk: list[dict] = []

        for pos, op in enumerate(ops):
            sig = _op_boundary_signature(op)
            if is_adjacent and pos < boundary_window and sig is not None and sig in prev_tail_sigs:
                # Consume once so a pair of identical ops at the boundary only drops the duplicate copy
                prev_tail_sigs.discard(sig)
                continue
            kept_in_chunk.append(op)

        result.extend(kept_in_chunk)
        tail_slice = kept_in_chunk[-boundary_window:] if boundary_window > 0 else []
        prev_tail_sigs = {
            sig for op in tail_slice if (sig := _op_boundary_signature(op)) is not None
        }
        prev_chunk_idx = c_idx

    return result
