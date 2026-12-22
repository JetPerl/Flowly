import random
import threading
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

from openai import APIStatusError

from app.core.config import settings


class CircuitBreaker:
    """Thread-safe consecutive-failure circuit breaker per LLM endpoint with deadlock-free half-open probing."""

    def __init__(self, failure_threshold: int = 4, cooldown_seconds: float = 30.0) -> None:
        self._failure_threshold = max(1, failure_threshold)
        self._cooldown_seconds = max(1.0, cooldown_seconds)
        self._lock = threading.Lock()
        self._consecutive_failures = 0
        self._opened_until = 0.0
        self._half_open_in_flight = False

    def allow_request(self) -> bool:
        now = time.monotonic()
        with self._lock:
            if self._opened_until <= 0.0:
                return True
            if now < self._opened_until:
                return False
            # Cooldown expired -> allow a single half-open probe
            if self._half_open_in_flight:
                return False
            self._half_open_in_flight = True
            return True

    def release_probe(self) -> None:
        """Releases a half-open probe slot if the caller aborted without recording success/failure."""
        with self._lock:
            self._half_open_in_flight = False

    @contextmanager
    def probe(self) -> Iterator[bool]:
        """Safe half-open guard: always releases the probe slot even on abort/deadline/bad-request."""
        allowed = self.allow_request()
        if not allowed:
            yield False
            return
        try:
            yield True
        finally:
            self.release_probe()

    def is_open(self) -> bool:
        now = time.monotonic()
        with self._lock:
            return self._opened_until > now

    def record_success(self) -> None:
        with self._lock:
            self._consecutive_failures = 0
            self._opened_until = 0.0
            self._half_open_in_flight = False

    def record_transient_failure(self, *, trip_immediately: bool = False) -> None:
        now = time.monotonic()
        with self._lock:
            self._half_open_in_flight = False
            self._consecutive_failures += 1
            if trip_immediately or self._consecutive_failures >= self._failure_threshold:
                self._opened_until = now + self._cooldown_seconds

    def reset(self) -> None:
        with self._lock:
            self._consecutive_failures = 0
            self._opened_until = 0.0
            self._half_open_in_flight = False


class AIMDConcurrencyLimiter:
    """
    Additive-Increase / Multiplicative-Decrease concurrency controller.
    Smoothly shrinks parallelism on HTTP 429/503 spikes and recovers after steady successes.
    """

    def __init__(self, max_concurrency: int = 4, recovery_successes: int = 4) -> None:
        self._max_limit = max(1, max_concurrency)
        self._current_limit = self._max_limit
        self._recovery_successes = max(1, recovery_successes)
        self._success_streak = 0
        self._in_flight = 0
        self._cond = threading.Condition()

    @property
    def current_limit(self) -> int:
        with self._cond:
            return self._current_limit

    @contextmanager
    def acquire(self, deadline_monotonic: float | None = None) -> Iterator[bool]:
        acquired = False
        with self._cond:
            while self._in_flight >= self._current_limit:
                if deadline_monotonic is not None:
                    remaining = deadline_monotonic - time.monotonic()
                    if remaining <= 0.5:
                        yield False
                        return
                    self._cond.wait(timeout=min(0.5, remaining))
                else:
                    self._cond.wait(timeout=0.5)
            self._in_flight += 1
            acquired = True
        try:
            yield True
        finally:
            if acquired:
                with self._cond:
                    self._in_flight -= 1
                    self._cond.notify_all()

    def on_success(self) -> None:
        with self._cond:
            self._success_streak += 1
            if self._current_limit < self._max_limit and self._success_streak >= self._recovery_successes:
                self._current_limit += 1
                self._success_streak = 0
                self._cond.notify_all()

    def on_overload(self) -> None:
        with self._cond:
            self._success_streak = 0
            self._current_limit = max(1, self._current_limit // 2)

    def reset(self) -> None:
        with self._cond:
            self._current_limit = self._max_limit
            self._success_streak = 0
            self._cond.notify_all()


_BREAKERS: dict[tuple[str, str], CircuitBreaker] = {}
_BREAKERS_LOCK = threading.Lock()
_LIMITERS: dict[tuple[str, str], AIMDConcurrencyLimiter] = {}
_LIMITERS_LOCK = threading.Lock()
_SHARED_EXECUTOR: ThreadPoolExecutor | None = None
_EXECUTOR_LOCK = threading.Lock()


def get_circuit_breaker(base_url: str, model: str) -> CircuitBreaker:
    key = (base_url.rstrip("/").lower(), model.strip().lower())
    with _BREAKERS_LOCK:
        breaker = _BREAKERS.get(key)
        if breaker is None:
            breaker = CircuitBreaker(
                failure_threshold=settings.llm_circuit_failure_threshold,
                cooldown_seconds=settings.llm_circuit_cooldown_seconds,
            )
            _BREAKERS[key] = breaker
        return breaker


def get_concurrency_limiter(base_url: str | None = None, model: str | None = None) -> AIMDConcurrencyLimiter:
    """Returns a per-provider/model AIMD concurrency limiter so 429s on Tier 1 never throttle Tier 2."""
    key = ((base_url or "default").rstrip("/").lower(), (model or "default").strip().lower())
    with _LIMITERS_LOCK:
        limiter = _LIMITERS.get(key)
        if limiter is None:
            limiter = AIMDConcurrencyLimiter(max_concurrency=max(1, settings.llm_max_concurrency))
            _LIMITERS[key] = limiter
        return limiter


def reset_all_resilience_state() -> None:
    """Helper for test isolation."""
    with _BREAKERS_LOCK:
        for breaker in _BREAKERS.values():
            breaker.reset()
        _BREAKERS.clear()
    with _LIMITERS_LOCK:
        for limiter in _LIMITERS.values():
            limiter.reset()
        _LIMITERS.clear()


def get_shared_llm_executor() -> ThreadPoolExecutor:
    global _SHARED_EXECUTOR
    with _EXECUTOR_LOCK:
        if _SHARED_EXECUTOR is None:
            pool_size = max(4, settings.llm_max_concurrency * 2)
            _SHARED_EXECUTOR = ThreadPoolExecutor(max_workers=pool_size, thread_name_prefix="llm-worker")
        return _SHARED_EXECUTOR


def shutdown_resilience_resources() -> None:
    global _SHARED_EXECUTOR
    with _EXECUTOR_LOCK:
        if _SHARED_EXECUTOR is not None:
            _SHARED_EXECUTOR.shutdown(wait=False, cancel_futures=True)
            _SHARED_EXECUTOR = None


def parse_retry_after_seconds(exc: Exception) -> float | None:
    if isinstance(exc, APIStatusError) and exc.response is not None:
        raw = exc.response.headers.get("retry-after") or exc.response.headers.get("Retry-After")
        if raw:
            try:
                val = float(raw.strip())
                if val > 0:
                    return min(val, 20.0)
            except ValueError:
                return None
    return None


def compute_backoff_seconds(
    attempt: int,
    *,
    base: float = 1.2,
    cap: float = 10.0,
    retry_after: float | None = None,
) -> float:
    if retry_after is not None and retry_after > 0:
        return min(cap, retry_after + random.uniform(0.05, 0.35))
    exp = min(cap, base * (2 ** max(0, attempt - 1)))
    return random.uniform(exp * 0.4, exp)
