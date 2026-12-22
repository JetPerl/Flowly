import hashlib
import json
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from pathlib import Path

from app.core.config import settings
from app.schemas import CategoryInput, StatementParseResponse

PARSER_CACHE_VERSION = "sp0019-universal-v1"


def build_cache_key(
    file_bytes: bytes,
    account_currency: str,
    categories: list[CategoryInput],
    mode: str,
    prompt_strategy: str,
    model_name: str = "",
    base_url: str = "",
    chunk_size: int = 75,
    filename: str = "",
    fallback_model: str = "",
) -> str:
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    cat_payload = sorted((c.id, c.name, c.type.value, c.parent_name or "") for c in categories)
    meta_raw = json.dumps(
        {
            "v": PARSER_CACHE_VERSION,
            "file": file_hash,
            "ext": Path(filename).suffix.lower() if filename else "",
            "currency": account_currency.strip().upper(),
            "mode": mode,
            "prompt_strategy": prompt_strategy,
            "model": model_name,
            "fallback_model": fallback_model,
            "base_url": base_url,
            "chunk_size": chunk_size,
            "categories": cat_payload,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    return hashlib.sha256(meta_raw.encode("utf-8")).hexdigest()


class StatementParseCache:
    def __init__(self, max_entries: int = 128, ttl_seconds: int = 3600) -> None:
        self._max_entries = max(1, max_entries)
        self._ttl_seconds = max(1, ttl_seconds)
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, StatementParseResponse, dict]] = OrderedDict()

    def get(self, key: str) -> tuple[StatementParseResponse, dict] | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, response, meta = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return response.model_copy(deep=True), {**meta, "cache_hit": True}

    def set(self, key: str, response: StatementParseResponse, meta: dict) -> None:
        expires_at = time.monotonic() + self._ttl_seconds
        with self._lock:
            self._store[key] = (expires_at, response.model_copy(deep=True), dict(meta))
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


class _InFlightCall:
    def __init__(self) -> None:
        self.event = threading.Event()
        self.result: tuple[StatementParseResponse, dict] | None = None
        self.error: BaseException | None = None


class SingleFlightGroup:
    """Coalesces concurrent identical parse requests onto a single execution with bounded wait timeout."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._in_flight: dict[str, _InFlightCall] = {}

    def do(
        self,
        key: str,
        fn: Callable[[], tuple[StatementParseResponse, dict]],
        *,
        timeout_seconds: float | None = None,
    ) -> tuple[StatementParseResponse, dict]:
        with self._lock:
            existing = self._in_flight.get(key)
            if existing is None:
                call = _InFlightCall()
                self._in_flight[key] = call
                is_leader = True
            else:
                call = existing
                is_leader = False

        if not is_leader:
            wait_limit = timeout_seconds if timeout_seconds is not None else float(settings.llm_timeout_seconds + 20)
            finished = call.event.wait(timeout=max(5.0, wait_limit))
            if not finished:
                raise TimeoutError("Timed out waiting for concurrent statement parse")
            if call.error is not None:
                raise call.error
            assert call.result is not None
            resp, meta = call.result
            return resp.model_copy(deep=True), {**meta, "single_flight_shared": True}

        try:
            call.result = fn()
            return call.result
        except BaseException as exc:
            call.error = exc
            raise
        finally:
            with self._lock:
                self._in_flight.pop(key, None)
            call.event.set()


statement_cache = StatementParseCache(
    max_entries=settings.cache_max_entries,
    ttl_seconds=settings.cache_ttl_seconds,
)

single_flight = SingleFlightGroup()
