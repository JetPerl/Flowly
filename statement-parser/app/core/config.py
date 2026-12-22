from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Primary LLM tier (Tier 1)
    llm_base_url: str = "http://localhost:11434/v1"
    llm_api_key: str = "ollama"
    llm_model: str = "qwen2.5:3b"

    # Optional secondary / failover LLM tier (Tier 2)
    llm_fallback_base_url: str | None = None
    llm_fallback_api_key: str | None = None
    llm_fallback_model: str | None = None

    # Timeouts & concurrency
    llm_timeout_seconds: int = 85
    llm_request_timeout_seconds: int = 45
    llm_categorize_timeout_seconds: int = 12
    llm_max_concurrency: int = 4
    llm_max_retries: int = 2
    ocr_max_workers: int = 4

    # Circuit breaker (per provider/model)
    llm_circuit_failure_threshold: int = 4
    llm_circuit_cooldown_seconds: float = 30.0

    # Enrichment & caching
    fast_path_llm_categorize: bool = True
    cache_enabled: bool = True
    cache_max_entries: int = 128
    cache_ttl_seconds: int = 3600
    merchant_cache_max_entries: int = 2048
    merchant_cache_ttl_seconds: int = 86400

    # Upload & document guardrails
    max_upload_bytes: int = 20 * 1024 * 1024
    max_pdf_pages: int = 100
    max_scanned_pages: int = 25
    max_image_pixels: int = 40_000_000
    max_xlsx_rows: int = 50_000
    max_categories: int = 500

    # API security (Keycloak M2M JWT verification) & debug switches
    allow_debug_params: bool = False
    keycloak_issuer_uri: str | None = None
    keycloak_jwks_url: str | None = None
    keycloak_allowed_client_id: str = "flowly-backend"
    keycloak_require_service_account: bool = True
    keycloak_jwks_cache_seconds: int = 300

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
