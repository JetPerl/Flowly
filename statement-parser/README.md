# Flowly Statement Parser

Универсальный микросервис извлечения операций из банковских выписок любых банков (PDF, CSV, XLSX и изображения).

## Архитектура

- **Ingestion (`app/ingestion/`)**: приём цифровых/сканированных/смешанных PDF (`PyMuPDF` + `pdfplumber` + общий ограниченный OCR-пул), CSV, XLSX (`openpyxl` с защитой от zip-bomb) и изображений; повреждённые и запароленные файлы возвращают HTTP `400`.
- **Tier 0 (`app/banks/`)**: универсальный data-driven табличный движок (поддержка колонок `Currency`, `DR/CR`, `(amount)`, текстовых дат, US `MM/DD/YYYY`, многострочных описаний, математический вывод знаков по `running_balance` + тонкие header-only layout-адаптеры для Сбера, Альфы, Revolut и Белинвестбанка). Любой банк проходит на fast-path при математической верификации баланса.
- **Tier 1/2 LLM & Vision (`app/llm/`, `app/orchestration/`)**: bank-agnostic промпт, сохранение заголовков колонок во всех чанках, постраничный гибрид для смешанных PDF, LLM-fallback для нестандартных CSV/XLSX, deadlock-free `CircuitBreaker`, per-provider `AIMDConcurrencyLimiter`, single-flight кэширование.
- **Privacy (`app/privacy/`)**: сквозное мультиязычное маскирование PII (IBAN всех стран, счета 5-3-1-4-7/423, карты, email, телефоны, ФИО, адреса) в тексте, на изображениях и перед LLM-категоризатором.
- **Enrichment (`app/enrichment/`)**: каскад `Exact brand -> MCC -> Neutral Rules (rules_data.json) -> Bank operation_kind -> Merchant LRU Cache -> Masked LLM Batch`, защита платёжных агрегаторов (`ЕРИП`, `СБП`, маркетплейсы) от majority-vote.
- **Security (`app/core/auth.py`)**: проверка Keycloak M2M `client_credentials` Bearer JWT по JWKS (`azp` + `service-account-*`).

## Локальный запуск

```bash
cp .env.example .env
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

## Тесты и линтер

```bash
uv run pytest -v
uv run ruff check app tests
```

