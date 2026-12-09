import hashlib
import re
import threading
import time
from collections import Counter, OrderedDict
from collections.abc import Callable

from app.core.config import settings
from app.enrichment.rules import (
    _OPERATION_KIND_BUCKETS,
    CATEGORY_BUCKET_ALIASES,
    EXACT_MERCHANT_BUCKETS,
    GENERIC_CATEGORY_NAMES,
    KEYWORD_BUCKET_PATTERNS,
    LATIN_DIACRITICS_TRANS,
    LEADING_NOISE_PREFIXES,
    MCC_TO_BUCKET,
    SHOPPING_REFUND_MERCHANTS,
)
from app.schemas import CategoryInput, OperationType, ParsedOperation

_NON_ALNUM_RE = re.compile(r"[^a-zа-я0-9\s]+")
_TRAILING_STORE_NUM_RE = re.compile(r"(?:\s+(?:no|n|num)?\d{1,5})+$")


class MerchantCategoryCache:
    """Thread-safe bounded LRU cache for LLM-resolved merchant categories across statements/users."""

    def __init__(self, max_entries: int = 2048, ttl_seconds: int = 86400) -> None:
        self._max_entries = max(1, max_entries)
        self._ttl_seconds = max(1, ttl_seconds)
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, int]] = OrderedDict()

    def get(self, key: str) -> int | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, cat_id = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return cat_id

    def set(self, key: str, cat_id: int) -> None:
        expires_at = time.monotonic() + self._ttl_seconds
        with self._lock:
            self._store[key] = (expires_at, cat_id)
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


merchant_category_cache = MerchantCategoryCache(
    max_entries=settings.merchant_cache_max_entries,
    ttl_seconds=settings.merchant_cache_ttl_seconds,
)


def _fold_text(text: str | None) -> str:
    if not text:
        return ""
    return text.lower().translate(LATIN_DIACRITICS_TRANS)


def normalize_merchant(merchant: str | None) -> str:
    if not merchant:
        return ""
    cleaned = _fold_text(merchant)
    cleaned = _NON_ALNUM_RE.sub(" ", cleaned)
    tokens = cleaned.split()
    while tokens and tokens[0] in LEADING_NOISE_PREFIXES:
        tokens.pop(0)
    normalized = " ".join(tokens)
    normalized = _TRAILING_STORE_NUM_RE.sub("", normalized).strip()
    return normalized


def is_generic_category(category: CategoryInput | None) -> bool:
    if category is None:
        return True
    return category.name.strip().lower() in GENERIC_CATEGORY_NAMES


def _find_category_for_bucket(
    bucket: str,
    op_type: OperationType,
    categories: list[CategoryInput],
) -> int | None:
    aliases = CATEGORY_BUCKET_ALIASES.get(bucket, ())
    typed_cats = [c for c in categories if c.type == op_type and not is_generic_category(c)]
    if not typed_cats:
        return None

    for alias in aliases:
        for cat in typed_cats:
            if cat.name.strip().lower() == alias:
                return cat.id
        for cat in typed_cats:
            if alias in cat.name.lower():
                return cat.id

    for alias in aliases:
        for cat in typed_cats:
            if cat.parent_name and alias in cat.parent_name.lower():
                return cat.id

    return None


def _resolve_bucket_from_operation_kind(operation_kind: str | None) -> str | None:
    if not operation_kind:
        return None
    kind_low = _fold_text(operation_kind)
    for tokens, bucket in _OPERATION_KIND_BUCKETS:
        if any(tok in kind_low for tok in tokens):
            return bucket
    return None


def resolve_deterministic_category(
    op: ParsedOperation,
    categories: list[CategoryInput],
) -> int | None:
    if op.type == OperationType.TRANSFER:
        return None

    norm_merchant = normalize_merchant(op.merchant)
    raw_merchant_low = _fold_text(op.merchant)
    note_low = _fold_text(op.note)
    full_text = f"{norm_merchant} {raw_merchant_low} {note_low}".strip()

    if op.type == OperationType.INCOME and any(m in full_text for m in SHOPPING_REFUND_MERCHANTS):
        matched_id = _find_category_for_bucket("refund", op.type, categories)
        if matched_id is not None:
            return matched_id

    if norm_merchant in EXACT_MERCHANT_BUCKETS:
        matched_id = _find_category_for_bucket(EXACT_MERCHANT_BUCKETS[norm_merchant], op.type, categories)
        if matched_id is not None:
            return matched_id

    for pattern, bucket in KEYWORD_BUCKET_PATTERNS:
        if pattern.search(full_text):
            matched_id = _find_category_for_bucket(bucket, op.type, categories)
            if matched_id is not None:
                return matched_id

    if op.mcc and op.mcc in MCC_TO_BUCKET:
        bucket = MCC_TO_BUCKET[op.mcc]
        matched_id = _find_category_for_bucket(bucket, op.type, categories)
        if matched_id is not None:
            return matched_id

    kind_bucket = _resolve_bucket_from_operation_kind(op.operation_kind)
    if kind_bucket is not None:
        matched_id = _find_category_for_bucket(kind_bucket, op.type, categories)
        if matched_id is not None:
            return matched_id

    return None


def _category_set_fingerprint(categories: list[CategoryInput]) -> str:
    payload = "|".join(f"{c.id}:{c.type.value[0]}:{c.name}" for c in sorted(categories, key=lambda x: x.id))
    return hashlib.sha1(payload.encode("utf-8")).hexdigest()[:12]


LLMBatchCategorizer = Callable[[list[dict], list[CategoryInput]], dict[str, int | None]]


def categorize_operations(
    operations: list[ParsedOperation],
    categories: list[CategoryInput],
    llm_categorizer: LLMBatchCategorizer | None = None,
    use_merchant_cache: bool = True,
) -> dict[str, int | bool]:
    """
    Deterministic cascade (exact brand -> keyword -> MCC -> bank operation_kind -> merchant LRU cache -> LLM batch)
    followed by majority-vote consistency across operations sharing the same normalized merchant.
    """
    category_map = {c.id: c for c in categories}
    cat_fp = _category_set_fingerprint(categories) if categories else ""
    deterministic_hits = 0
    cache_hits = 0
    llm_calls = 0
    llm_failed = False

    unresolved_groups: dict[str, dict] = {}
    unresolved_ops_by_key: dict[str, list[ParsedOperation]] = {}
    cache_key_by_group: dict[str, str] = {}

    for op in operations:
        if op.type == OperationType.TRANSFER:
            op.suggested_category_id = None
            continue

        if op.suggested_category_id is not None:
            existing_cat = category_map.get(op.suggested_category_id)
            if existing_cat is None or existing_cat.type != op.type:
                op.suggested_category_id = None

        det_cat_id = resolve_deterministic_category(op, categories)
        if det_cat_id is not None:
            op.suggested_category_id = det_cat_id
            deterministic_hits += 1
            continue

        existing_cat = category_map.get(op.suggested_category_id) if op.suggested_category_id else None
        needs_llm = existing_cat is None or is_generic_category(existing_cat)

        if not needs_llm:
            continue

        norm_m = normalize_merchant(op.merchant)
        if not norm_m and not op.mcc and not op.note and not op.operation_kind:
            continue

        note_suffix = ""
        if not norm_m and not op.mcc and (op.note or op.operation_kind):
            raw_hint = f"{op.operation_kind or ''} {op.note or ''}"
            note_suffix = hashlib.sha1(" ".join(raw_hint.lower().split()).encode("utf-8")).hexdigest()[:10]

        group_key = f"{op.type.value}|{norm_m}|{op.mcc or ''}|{note_suffix}"
        m_cache_key = f"{cat_fp}|{group_key}"

        if use_merchant_cache and cat_fp:
            cached_id = merchant_category_cache.get(m_cache_key)
            if cached_id is not None:
                matched_cat = category_map.get(cached_id)
                if matched_cat is not None and matched_cat.type == op.type and not is_generic_category(matched_cat):
                    op.suggested_category_id = cached_id
                    cache_hits += 1
                    continue

        if llm_categorizer is not None:
            if group_key not in unresolved_groups:
                unresolved_groups[group_key] = {
                    "group_key": group_key,
                    "type": op.type.value,
                    "merchant": op.merchant or "",
                    "operation_kind": op.operation_kind or "",
                    "mcc": op.mcc,
                    "note": (op.note or "")[:120],
                }
                cache_key_by_group[group_key] = m_cache_key
            unresolved_ops_by_key.setdefault(group_key, []).append(op)

    if unresolved_groups and llm_categorizer is not None:
        batch_items = list(unresolved_groups.values())
        chunk_size = 30
        for i in range(0, len(batch_items), chunk_size):
            batch = batch_items[i : i + chunk_size]
            resolved = llm_categorizer(batch, categories)
            llm_calls += 1
            if not resolved:
                llm_failed = True
                # Stop hammering an unavailable/rate-limited categorizer on remaining batches
                break
            for group_key, cat_id in resolved.items():
                if cat_id is None:
                    continue
                matched_cat = category_map.get(cat_id)
                if matched_cat is None or is_generic_category(matched_cat):
                    continue
                ops_for_group = unresolved_ops_by_key.get(group_key, [])
                assigned_any = False
                for op in ops_for_group:
                    if matched_cat.type == op.type:
                        op.suggested_category_id = cat_id
                        assigned_any = True
                if assigned_any and use_merchant_cache and group_key in cache_key_by_group:
                    merchant_category_cache.set(cache_key_by_group[group_key], cat_id)

    by_merchant_type: dict[tuple[str, OperationType], list[ParsedOperation]] = {}
    for op in operations:
        if op.type == OperationType.TRANSFER:
            continue
        norm_m = normalize_merchant(op.merchant)
        if not norm_m:
            continue
        by_merchant_type.setdefault((norm_m, op.type), []).append(op)

    for group_ops in by_merchant_type.values():
        if len(group_ops) < 2:
            continue
        specific_votes = Counter(
            op.suggested_category_id
            for op in group_ops
            if op.suggested_category_id is not None
            and not is_generic_category(category_map.get(op.suggested_category_id))
        )
        if specific_votes:
            winner_id = min(specific_votes.items(), key=lambda pair: (-pair[1], pair[0]))[0]
            for op in group_ops:
                op.suggested_category_id = winner_id

    return {
        "deterministic_categorized": deterministic_hits,
        "merchant_cache_hits": cache_hits,
        "unique_llm_groups": len(unresolved_groups),
        "categorizer_llm_calls": llm_calls,
        "categorizer_llm_failed": llm_failed,
    }
