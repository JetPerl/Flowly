# 💸 Flowly — Личный финансовый менеджер

> Полнофункциональное мобильное приложение для учёта личных финансов. Монорепозиторий с мобильным клиентом на React Native (Expo 58), API Gateway (Nginx), stateless сервисом аутентификации (`auth-service`, Spring Boot 4), основным REST API (`finance-service`, Spring Boot 3.3), сервисом аналитики (`analytics-service`, Spring Boot 4), Keycloak 26 + декларативными миграциями `keycloak-config-cli`, PostgreSQL 16 и гибридным микросервисом разбора банковских выписок (`statement-parser`, FastAPI).

---

## 📋 Содержание

- [О проекте](#-о-проекте)
- [Технологический стек](#-технологический-стек)
- [Архитектура](#-архитектура)
- [Функциональность](#-функциональность)
- [Структура проекта](#-структура-проекта)
- [API](#-api)
- [Запуск проекта](#-запуск-проекта)
- [Схема базы данных](#-схема-базы-данных)
- [Автор](#-автор)

---

## 🎯 О проекте

**Flowly** — мобильное приложение для ведения личного бюджета с поддержкой мультивалютных счетов, древовидных категорий, тегов, импорта банковских выписок (PDF/CSV/изображения), геолокации операций и фото-чеков. Приложение синхронизируется с собственным Java-бэкендом (`finance-service`), который обеспечивает хранение данных в PostgreSQL, авторизацию через Keycloak и оркестрацию разбора выписок через выделенный Python-микросервис (`statement-parser`).

Проект разрабатывался с нуля — от проектирования схемы БД и гибридного AI-пайплайна разбора документов до реализации нативных iOS 26 UI-паттернов (Liquid Glass, Skia Dynamic Island, Quick Look, кастомный калькулятор) в React Native.

---

## 🛠 Технологический стек

### 📱 Мобильный клиент (`Flowly/`)

| Категория | Технология |
|-----------|-----------|
| Платформа | React Native 0.88 + Expo 58 |
| Язык | TypeScript 6 |
| Навигация | Expo Router 58 (файловая маршрутизация, нативные модальные стеки, `usePreventRemove`) |
| Данные и состояние | TanStack Query 5, Zustand 5, React Context API (`Auth`, `Currency`, `Avatar`, `SecurityCode`, `TransactionDraft`, `ThemePreference`) |
| UI и iOS 26 эффекты | `expo-glass-effect`, `@callstack/liquid-glass`, `@expo/ui` (SwiftUI `Menu`), `expo-blur`, `expo-linear-gradient`, `react-native-sortables` |
| Анимации и графика | `react-native-reanimated` 4.7, `@shopify/react-native-skia` 2.14, `react-native-svg`, `react-native-gifted-charts` |
| Медиа и файлы | `expo-image-picker`, `expo-image-manipulator`, `expo-file-system` (`File.preview` → `QLPreviewController`), `expo-document-picker`, `expo-video` |
| Нативные модули iOS | Локальные Expo Swift-модули `modules/ios-page-control` и `modules/ios-quick-look` |
| Карты | `react-native-maps` + `expo-location` + Nominatim (обратный геокодинг) |
| Bottom Sheet | `@gorhom/bottom-sheet` 5 |
| Безопасность и хранение | `expo-secure-store` (JWT-токены), `expo-local-authentication` (Face ID / Touch ID), `@react-native-async-storage/async-storage` |
| Тесты и качество | Jest 30 (14 наборов, 72 теста), ESLint + Prettier |

### ☕ Бэкенд (`finance-service/`)

| Категория | Технология |
|-----------|-----------|
| Платформа | Spring Boot 3.3.4 (Java 21) |
| Аутентификация | Keycloak 26 + Spring Security OAuth2 Resource Server (JWT) |
| База данных | PostgreSQL 15+ |
| Миграции | Liquibase |
| ORM | Spring Data JPA / Hibernate |
| Маппинг и кодогенерация | MapStruct, Lombok |
| Документация API | SpringDoc OpenAPI (Swagger UI) |
| Внешние интеграции | `RestClient` → API НБРБ (курсы валют) и `statement-parser` (импорт выписок) |
| Тесты | JUnit 5 + Mockito (8 тестовых классов) |

### 🐍 Микросервис разбора выписок (`statement-parser/`)

| Категория | Технология |
|-----------|-----------|
| Платформа | Python 3.12+ + FastAPI + Uvicorn + Pydantic Settings (менеджер `uv`) |
| Парсинг и OCR | `pdfplumber`, `PyMuPDF` (`fitz`), `Pillow`, `pytesseract` |
| AI и гибридный пайплайн | OpenAI-совместимый Vision/LLM клиент с многоуровневым fallback, чанкингом, кешированием и маскированием PII (текст + изображения) |
| Детерминированный fast-path | Встроенные парсеры для Альфа-Банк, Сбербанк, Revolut и MoneyFlow CSV |
| Тесты и оценка качества | `pytest` (12 тестовых модулей), `ruff`, воспроизводимый бенчмарк (`experiments/`) |

---

## 🏗 Архитектура

### Общая схема

```
FlowlyProject/
├── Flowly/             # React Native (Expo 58) мобильный клиент (Metro :8081)
├── auth-service/       # Spring Boot 4.1 stateless сервис аутентификации и учётных записей (:8003)
├── finance-service/       # Spring Boot 3.3 основной финансовый REST API (:8004)
├── analytics-service/  # Spring Boot 4.1 сервис финансовой аналитики (:8002)
├── statement-parser/   # Python FastAPI сервис разбора банковских выписок (:8001)
├── infra/              # Nginx API Gateway (:8080), init-скрипты PostgreSQL и миграции Keycloak (keycloak-config-cli)
└── docker-compose.yml  # Единый Docker Compose для всей инфраструктуры и профиля `--profile app`
```

```
Mobile App (React Native / Expo)
         │  HTTP/REST (:8080)
         ▼
Nginx API Gateway (:8080, rate limiting, блокировка /internal/)
    ├── /api/v1/auth/**, /api/v1/admin/users/**  ──►  auth-service (:8003, Stateless) ──► Keycloak 26 (:8180)
    │                                                        │  (M2M cleanup при удалении аккаунта)
    └── /api/v1/**, /uploads/**                  ──►  finance-service (:8004, JIT профиль по sub)
                                                             ├──► PostgreSQL 16 (БД flowly_core)
                                                             ├──► НБРБ API (курсы валют)
                                                             ├──► statement-parser (:8001, M2M JWT)
                                                             └──► analytics-service (:8002, M2M JWT)
```

### Frontend — модульная слоистая архитектура

```
app/                 ← маршруты Expo Router (тонкие обёртки)
  ├── (auth)/        ← welcome, login, register
  ├── (tabs)/        ← главная, отчёты, профиль (тема, валюта, безопасность, импорт выписок)
  └── (modal)/       ← операции, фильтры, PIN-код, CRUD-пикеры счетов/категорий/меток/иконок/карты
modules/             ← локальные нативные iOS Swift-модули (ios-page-control, ios-quick-look)
src/
  ├── core/          ← инфраструктура (TanStack Query client/provider/queryKeys)
  ├── entities/      ← доменные API и React Query хуки (account, category, operation, rates, statement, tag, user)
  ├── features/      ← фичи с локальными экранами, хуками, компонентами и доменной логикой
  │                    (dashboard, operations, pickers, profile, security, statement-import, transactions)
  ├── services/      ← HTTP-клиент с single-flight refresh, ApiError, tokenStore, media/photoPreview
  ├── shared/        ← единые палитры PAGE_PALETTE / MODAL_PALETTE, ThemePreferenceContext, SF Pro токены, ToastProvider, modalHeader
  ├── components/    ← переиспользуемые UI-компоненты (SurfaceCard, OperationRow, CategoryIcon, CrudFormParts…)
  ├── screens/       ← компоненты главного экрана (BalanceSlider, AccountGroupsSummary, MonthlySpendingChart…)
  ├── api/           ← совместимый фасад API-функций
  ├── types/         ← TypeScript DTO, отражающие Java-модели
  └── utils/         ← чистые утилиты (валюта, форматирование, группировка)
```

### Backend — Controller / Service / Repository

```
Controller (Interface + Impl)
  └── Service (Interface + Impl)
        ├── Client (StatementParserClient) / Policies / Helpers (CursorCodec, DuplicateDetector…)
        └── Repository (Spring Data JPA)
              └── Entity → Mapper (MapStruct) → DTO / Response
```

Разделение `Controller` / `ControllerImpl` позволяет OpenAPI-аннотациям жить в интерфейсе, сохраняя реализации чистыми.

### Statement Parser — гибридный пайплайн

```
Document Ingestion (PDF / CSV / Image + OCR)
  └── Bank Detector & Deterministic Fast-Path (Alfa / Sber / Revolut / MoneyFlow CSV)
        └── (при необходимости) PII Masking (Text + Visual) → Chunked Multi-Tier LLM/Vision
              └── Normalization → Transfer Classifier → Categorizer → Quality Validation
```

---

## ✨ Функциональность

### Учёт финансов и экран операций
- ➕ Создание, редактирование, дублирование и удаление операций (доходы / расходы / переводы)
- 🧮 Ввод суммы с посимвольной spring-анимацией, центрированным авто-масштабированием и кастомной калькулятор-клавиатурой (`+`, `−`, `×`, `÷`, `=` в стиле iOS 26 Liquid Glass, защита от отрицательных значений) — для обычных операций и обеих карточек перевода
- 🔄 Переводы между счетами — хранятся как пара связанных операций (`transferId` из отдельной последовательности БД) с автоматической балансировкой, двусторонним пересчётом валют и анимированной на `180°` сменой счетов
- 🛡️ Защита от потери данных (`usePreventRemove`): при наличии любых изменений в новой или редактируемой операции закрытие (`×`, свайп вниз на iOS, «Назад» на Android) прерывается подтверждением «Закрыть без изменений?»
- 📋 Экран «Операции» / iOS 26: сворачиваемая Liquid Glass строка поиска, прогрессивное размытие хеддера, плавно скользящая Liquid Glass капсула месяцев, хаптик при смене даты, нативный модальный фильтр по счетам и композитная курсорная пагинация `(date, id)`
- 📌 Закрепление важных операций и прогрессивное размытие хеддера в модальном окне операции

### Импорт банковских выписок
- 📄 Двухэтапный импорт (`Preview` → `Confirm`) из `PDF`, `CSV`, `PNG`, `JPG` прямо из профиля с передачей часового пояса клиента (`timeZone`)
- 🤖 Гибридный разбор в `statement-parser`: детерминированный fast-path для поддерживаемых банков + устойчивый Vision/LLM-пайплайн с маскированием персональных данных (PII)
- 🔎 Автоматическое выявление возможных дубликатов (`StatementDuplicateDetector`), автоподбор связанного счёта для парных/мультивалютных переводов (`CounterpartyAccountMatcher`) и подбор категории по истории мерчантов (`MerchantCategoryHistoryResolver`)
- ✅ Визуальный предпросмотр сводки, быстрые фильтры выбора (`Новые` / `Все` / `Снять`), назначение категорий/счетов и пакетное сохранение операций

### Счета, категории и метки
- 💳 Полный CRUD счетов (обычный, карта, наличные, сберегательный, криптовалюта, инвестиции), мультивалютность (BYN, USD, EUR, RUB и др.) с курсами НБРБ, защита наличного счёта (`CASH`) от отрицательного баланса, сгруппированная сводка на главном экране и обновлённая карточка баланса (`BalanceSlider`)
- 🗂 100+ системных категорий с SVG-иконками, иерархия подкатегорий до 5 уровней (`asTree`), перестановка родительских категорий перетаскиванием (`react-native-sortables`), рекурсивное скрытие подкатегорий и автоматический перенос операций в «Без категории» при удалении
- 🎨 Единый выбор иконки и цвета (`appearance-picker`), полный CRUD и персональная кастомизация стандартных категорий и меток (переименование, цвет, иконка, скрытие, сброс к стандарту)

### Профиль, оформление и медиа
- 🌗 Переключение темы оформления: **Светлая**, **Тёмная** и **Системная** (`ThemePreferenceContext`) с едиными палитрами `PAGE_PALETTE` / `MODAL_PALETTE` и шрифтом `SF Pro`
- 🫧 Skia-эффект поглощения круглого аватара в Dynamic Island с адаптацией под разные модели iPhone и плавным морфингом имени в хеддер
- 📸 Фото чека: нативное iOS `UIMenu` («Сделать снимок» / «Выбрать фотографию» / «Удалить фото») и системный просмотрщик изображений (`QLPreviewController` через `expo-file-system` `File.preview()` + резервный `IosQuickLook`)
- 📍 Геолокация операции (карта + автоопределение + Nominatim), график расходов по месяцам (Gifted Charts + Skia) и карточка курсов НБРБ

### Аутентификация и безопасность
- 🔐 Клиентский контур `(auth)` (`welcome`, `login`, `register`) + профиль пользователя (`GET` / `PATCH /api/v1/users/me`)
- 🔑 JWT-авторизация через Keycloak 26, хранение токенов в `expo-secure-store` и single-flight автообновление access-токена при `401`
- 🔒 PIN-код приложения с экраном блокировки (`LockScreenOverlay`) и биометрия Face ID / Touch ID (`expo-local-authentication`)

---

## 📁 Структура проекта

```
FlowlyProject/
│
├── Flowly/                                          # React Native / Expo 58
│   ├── app/
│   │   ├── _layout.tsx                              # Корневой layout (провайдеры, RootNavigator, ThemePreference)
│   │   ├── (auth)/                                  # Аутентификация (welcome, login, register)
│   │   ├── (tabs)/
│   │   │   ├── index.tsx                            # Главный экран (MainScreen)
│   │   │   ├── report.tsx                           # Экран отчётов
│   │   │   └── profile/                             # Профиль (index, edit-profile, currency-list, security, statement-import, theme)
│   │   ├── (modal)/
│   │   │   ├── operations-filter/                   # Нативный модальный фильтр операций по счетам
│   │   │   ├── security-code/                       # Настройка / ввод PIN-кода
│   │   │   └── transactions/new/                    # Модальный стек операции и все пикеры
│   │   │       ├── index.tsx                        # Форма операции / перевода (TransactionFormScreen)
│   │   │       ├── account/ & account-new/          # Выбор и CRUD счетов
│   │   │       ├── category/ & category-new/        # Дерево выбора и CRUD категорий
│   │   │       ├── parent-category-picker/          # Выбор родительской категории
│   │   │       ├── tags/ & tag-new/                 # Выбор и CRUD меток
│   │   │       ├── appearance-picker/ & pack/       # Выбор иконки и цвета
│   │   │       ├── currency-picker/                 # Выбор валюты
│   │   │       └── location/                        # Выбор места на карте
│   │   └── all-accounts.tsx                         # Экран всех операций (AllAccountsScreen)
│   │
│   ├── modules/
│   │   ├── ios-page-control/                        # Нативный Swift-модуль UIPageControl
│   │   └── ios-quick-look/                          # Нативный Swift-модуль QLPreviewController
│   │
│   ├── src/
│   │   ├── core/query/                              # TanStack Query (QueryProvider, queryClient, queryKeys)
│   │   ├── entities/                                # Доменные API и React Query хуки (account, category, operation, rates, statement, tag, user)
│   │   ├── features/
│   │   │   ├── dashboard/                           # Селекторы и хук главного экрана
│   │   │   ├── operations/                          # Лента операций, OperationsMonthStrip, OperationsFilterModal, timeline-математика
│   │   │   ├── pickers/                             # Сессионный стор пикеров
│   │   │   ├── profile/                             # DynamicIslandAvatarOverlay + dynamicIslandAvatarMath
│   │   │   ├── security/                            # SecurityCodeProvider + LockScreenOverlay
│   │   │   ├── statement-import/                    # Двухэтапный импорт выписок (Upload, PreviewHeader, ImportOperationRow)
│   │   │   └── transactions/                        # TransactionFormScreen, AmountSection, AmountKeypad, TransferCardsSection, Actions/Details, калькулятор и dirty-check
│   │   ├── services/
│   │   │   ├── http/                                # httpClient (single-flight refresh), ApiError, tokenStore
│   │   │   └── media/                               # imageService (камера/галерея), photoPreview (QLPreviewController)
│   │   ├── shared/
│   │   │   ├── theme/                               # tokens (PAGE_PALETTE, MODAL_PALETTE, SF Pro), useTheme, ThemePreferenceContext
│   │   │   └── ui/                                  # modalHeader, ScreenContainer, StateView, ToastProvider
│   │   ├── components/                              # SurfaceCard, CategoryIcon, crud/, operations/
│   │   ├── screens/main/components/                 # BalanceSlider, AccountGroupsSummary, QuickActions, MonthlySpendingChart, ExchangeRatesCard
│   │   ├── api/, auth/, avatar/, context/, currency/, icons/, location/, security/, theme/, types/, utils/
│   │   └── *Screen.tsx                              # MainScreen, AllAccountsScreen, ProfileScreen, ThemeSettingsScreen, StatementImportScreen…
│   │
│   └── __tests__/                                   # 14 наборов Jest-тестов (72 теста)
│
├── finance-service/                                    # Spring Boot 3.3.4 REST API (Java 21)
│   ├── docker-compose.yml                           # Keycloak 26 + statement-parser (8001)
│   └── src/
│       ├── main/
│       │   ├── java/com/flowly/api/
│       │   │   ├── client/                          # StatementParserClient (RestClient → statement-parser)
│       │   │   ├── config/                          # RestClientConfig, SwaggerConfig, WebMvcConfig, openapi/ (ApiPaths, ApiExamples)
│       │   │   ├── controller/ & impl/              # Account, AdminUser, Auth, Category, File, Operation, Rate, Statement, Tag, User
│       │   │   ├── exception/ & handler/            # BusinessValidation, Conflict, ForbiddenAccess, ResourceNotFound, StatementParser + GlobalExceptionHandler
│       │   │   ├── mapper/                          # Account, Category, Operation, Statement, Tag, User (MapStruct)
│       │   │   ├── model/                           # dto/, entity/, enums/, request/, response/
│       │   │   ├── repository/                      # Spring Data JPA репозитории
│       │   │   ├── security/                        # SecurityConfig, CustomAccessDeniedHandler, CustomAuthenticationEntryPoint
│       │   │   ├── service/ & impl/                 # Account, AdminUser, Auth, Category, FileStorage, Operation, Rate, Statement, Tag, User
│       │   │   ├── utils/                           # CursorCodec, CategoryAccessPolicy, CategoryHierarchyPolicy, TagAccessPolicy, StatementDuplicateDetector, CounterpartyAccountMatcher, MerchantCategoryHistoryResolver, SecurityUtils
│       │   │   └── validation/                      # @ValidStringField, ValidStringFieldValidator, PatternType, StringFieldConstraintType
│       │   └── resources/
│       │       ├── application.yml                  # Конфигурация БД, Keycloak, multipart (20MB/25MB), statement-parser (180s)
│       │       └── db/migration/                    # Liquibase-миграции (2026-11-11 .. 2026-12-08)
│       └── test/java/com/flowly/api/                # 8 тестовых классов (JUnit 5 + Mockito)
│
└── statement-parser/                                # Python 3.12+ FastAPI микросервис разбора выписок
    ├── Dockerfile                                   # Контейнер на uv + /app/.venv/bin/uvicorn + HEALTHCHECK
    ├── pyproject.toml & uv.lock
    ├── app/
    │   ├── main.py                                  # FastAPI приложение (/health, /api/v1/parse/statement)
    │   ├── banks/                                   # Детектор и fast-path парсеры (alfa, sber, revolut, moneyflow_csv, table_parser)
    │   ├── core/                                    # config, currency, dates, money
    │   ├── domain/                                  # Доменные модели
    │   ├── ingestion/                               # digital_pdf, document_extractor (PDF/CSV/Image + OCR)
    │   ├── privacy/                                 # pii_masker (текст), visual_pii (изображения)
    │   ├── llm/                                     # chunker, extractor, prompts, resilience (multi-tier fallback), schemas
    │   ├── normalization/                           # normalizer, transfer_classifier
    │   ├── enrichment/                              # categorizer, rules
    │   ├── validation/                              # quality
    │   └── orchestration/                           # pipeline, cache
    ├── experiments/                                 # Датасет, генератор, оценка качества и отчёты
    └── tests/                                       # 12 наборов pytest-тестов
```

---

## 🌐 API

### Auth Service (`auth-service`, порт `8003`, доступен через Gateway `:8080/api/v1`)

Swagger UI (в профиле `local`): `http://localhost:8003/swagger-ui/index.html`

| Метод | Путь | Доступ | Описание |
|-------|------|--------|----------|
| `POST` | `/auth/register` | Публичный | Регистрация пользователя в Keycloak и выдача пары токенов (`keycloakId`, `email`) |
| `POST` | `/auth/login` | Публичный | Получение `access` + `refresh` токенов |
| `POST` | `/auth/refresh` | Публичный | Обновление `access`-токена |
| `POST` | `/auth/logout` | Публичный | Отзыв `refresh`-токена текущей сессии |
| `POST` | `/auth/logout-all` | Bearer JWT | Завершение всех активных сессий пользователя на всех устройствах |
| `POST` | `/auth/change-password` | Bearer JWT | Смена пароля с проверкой текущего, отзывом остальных сессий и выдачей новых токенов |
| `DELETE` | `/auth/me` | Bearer JWT | Самостоятельное удаление аккаунта (с подтверждением пароля) и каскадной очисткой данных |
| `DELETE` | `/admin/users/{keycloakId}` | `ROLE_ADMIN` | Блокировка, очистка данных в core/analytics и удаление пользователя из Keycloak |

### Backend Core API (`finance-service`, порт `8004`, доступен через Gateway `:8080/api/v1`)

Базовый URL через API Gateway: `http://localhost:8080/api/v1`  
Swagger UI (в профиле `local`): `http://localhost:8004/swagger-ui/index.html`

#### Профиль пользователя и внутренний M2M

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` | `/users/me` | Получение (или автоматическое JIT-создание по `sub`) профиля текущего пользователя |
| `PATCH` | `/users/me` | Обновление настроек профиля (`baseCurrency`) |
| `DELETE` | `/internal/v1/users/{keycloakId}` | Внутренний M2M (`ROLE_INTERNAL_SERVICE`, закрыт на Gateway): идемпотентное удаление данных и файлов чеков |

#### Операции

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` | `/operations` | История операций с композитной курсорной пагинацией `(date, id)` (`cursor`, `limit`, `type`, `accountId`…) |
| `POST` | `/operations` | Создание операции или парного перевода |
| `GET` | `/operations/{id}` | Получение операции по ID |
| `PATCH` | `/operations/{id}` | Частичное обновление операции |
| `DELETE` | `/operations/{id}` | Удаление операции |

#### Импорт банковских выписок

| Метод | Путь | Описание |
|-------|------|----------|
| `POST` | `/statements/preview` | Загрузка выписки (`multipart/form-data`: `file`, `accountId`, опционально `timeZone`), разбор, дедупликация и подбор счетов/категорий |
| `POST` | `/statements/confirm` | Пакетное сохранение подтверждённых операций и парных/мультивалютных переводов |

#### Счета, категории и метки

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` / `POST` | `/accounts` | Список счетов / создание нового счёта |
| `GET` / `PATCH` / `DELETE` | `/accounts/{id}` | Просмотр, частичное обновление и удаление счёта |
| `GET` / `POST` | `/categories` | Список категорий (`type`, `includeHidden`, `asTree` до 5 уровней) / создание категории |
| `GET` / `PATCH` / `DELETE` | `/categories/{id}` | Просмотр, редактирование или персональная кастомизация/скрытие, удаление |
| `POST` | `/categories/{id}/reset` | Сброс персональных настроек стандартной категории к значениям по умолчанию |
| `GET` / `POST` | `/tags` | Список меток (`includeHidden`) / создание пользовательской метки |
| `GET` / `PATCH` / `DELETE` | `/tags/{id}` | Просмотр, редактирование или персональная кастомизация/скрытие, удаление |
| `POST` | `/tags/{id}/reset` | Сброс персональных настроек стандартной метки к значениям по умолчанию |

#### Курсы валют и файлы

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` | `/rates` | Актуальные курсы валют (НБРБ) |
| `POST` | `/files/upload` | Загрузка фото-чека (`multipart/form-data`, до 20 МБ) |

#### Формат ответа на ошибку

```json
{
  "status": 400,
  "type": "Bad Request",
  "message": "Некорректные данные в запросе"
}
```

### Statement Parser API (`statement-parser`)

Базовый URL (внутренний сервис): `http://localhost:8001`

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` | `/health` | Проверка готовности сервиса и активной LLM-модели |
| `POST` | `/api/v1/parse/statement` | Разбор файла выписки (`file`, `account_currency`, `categories_json`, `mode`: `hybrid`/`llm`/`baseline`) |

---

## 🚀 Запуск проекта

### Требования

- Java 21+
- Node.js 18+
- Python 3.12+ и `uv` (если запускать `statement-parser` без Docker)
- PostgreSQL 15+
- Docker / Docker Compose (для Keycloak 26 и `statement-parser`)
- Expo Go / Xcode (iOS Simulator или физический iPhone) / Android Emulator

---

### 1. Конфигурация и запуск в Docker

Скопируйте `.env.example` в `.env` в корне репозитория и при необходимости настройте порты и секреты:

```bash
cp .env.example .env
```

- **Полный стек в Docker** (PostgreSQL 16 с отдельными БД `flowly_core`/`keycloak`, Keycloak 26 + автомиграции `keycloak-config-cli`, `statement-parser`, `auth-service`, `finance-service`, Nginx Gateway):
  Укажите в `.env` `AUTH_SERVICE_UPSTREAM=auth-service:8003` и `CORE_SERVICE_UPSTREAM=finance-service:8004` (и `POSTGRES_PORT=5433`, если порт `5432` занят локальным PostgreSQL):
  ```bash
  docker compose --profile app up -d --build
  ```
- **Только инфраструктура в Docker** (если `auth-service` и `finance-service` запускаются локально из IDE):
  Оставьте в `.env` `AUTH_SERVICE_UPSTREAM=host.docker.internal:8003` и `CORE_SERVICE_UPSTREAM=host.docker.internal:8004`:
  ```bash
  docker compose up -d
  ```

Карта портов:
- `8080` — Nginx API Gateway (точка входа для `Flowly`)
- `8081` — Expo / Metro Bundler
- `8001` — `statement-parser`
- `8002` — `analytics-service`
- `8003` — `auth-service`
- `8004` — `finance-service`
- `8180` — Keycloak 26 (`realm: flowly`, клиенты и роли настраиваются автоматически через `keycloak-config-cli`)

---

### 2. Локальный запуск Java-сервисов и тесты (без `--profile app`)

```bash
# auth-service (:8003)
KEYCLOAK_CLIENT_SECRET=change-me-auth-service-secret SPRING_PROFILES_ACTIVE=local ./auth-service/mvnw -f auth-service/pom.xml spring-boot:run

# finance-service (:8004, Liquibase применит миграции автоматически)
KEYCLOAK_CLIENT_SECRET=change-me-backend-m2m-secret SPRING_PROFILES_ACTIVE=local mvn -f finance-service/pom.xml spring-boot:run

# Модульные тесты
./auth-service/mvnw -f auth-service/pom.xml test
mvn -f finance-service/pom.xml test
```

---

### 3. Мобильное приложение (`Flowly`)

#### 3.1 Установка зависимостей

```bash
cd Flowly
npm install
```

#### 3.2 Конфигурация API URL

Создайте файл `.env` в папке `Flowly/`:

```env
# iOS Simulator
EXPO_PUBLIC_API_URL=http://localhost:8080/api/v1

# Android Emulator
# EXPO_PUBLIC_API_URL=http://10.0.2.2:8080/api/v1

# Физическое устройство — укажите локальный IP вашей машины
# EXPO_PUBLIC_API_URL=http://192.168.x.x:8080/api/v1
```

#### 3.3 Запуск и проверка

```bash
# Dev-сервер (Expo Go)
npm start

# Нативный dev-билд на iOS Simulator / физический iPhone
npx expo run:ios
npx expo run:ios --device

# Android Emulator
npm run android

# Тесты, линтер и проверка типов
npm test
npm run lint
npx tsc --noEmit
```

---

## 🗄 Схема базы данных

Схема управляется Liquibase-миграциями (`finance-service/src/main/resources/db/migration/`).

| Таблица | Описание |
|---------|----------|
| `users` | Пользователи (связь с Keycloak через `keycloak_id`, основная валюта `base_currency`) |
| `accounts` | Счета (тип, валюта `currency_type`, баланс, иконка, цвет; устаревшая колонка `account_group` удалена миграцией) |
| `categories` | Системные (`is_system`) и пользовательские категории (`INCOME`/`EXPENSE`, иерархия `parent_id`, иконка, цвет) |
| `user_categories` | Персональные настройки стандартных категорий пользователя (название, цвет, иконка, родитель, скрытие, порядок) |
| `operations` | Финансовые операции (сумма, тип, дата, заметка, место, фото, закрепление, парный `transfer_id` с DB sequence и индексами производительности) |
| `tags` | Системные (`is_system`) и пользовательские метки (название, цвет, иконка) |
| `user_tags` | Персональные настройки стандартных меток пользователя (название, цвет, иконка, скрытие, порядок) |
| `operation_tags` | M2M связь операций и меток |
| `exchange_rates` | Кэш курсов валют (НБРБ) |
| `user_sessions` | JWT refresh-сессии |

> Таблицы `budgets`, `goals`, `crypto_assets`, `merchants`, `logs` созданы в схеме и зарезервированы для будущих фич.

### Ключевые особенности модели `Operation`

```
operation {
  id, account_id, category_id,
  amount, type (INCOME|EXPENSE|TRANSFER),
  currency, date_time,
  note, merchant, place,
  photo_url, is_pinned,
  related_account_id,  ← id связанного счёта (для переводов)
  transfer_id,         ← общий id пары операций из transfer_id sequence
  updated_at
}
```

Переводы хранятся как **две отдельные операции**: списание со счёта-источника и зачисление на счёт-получатель. Они связаны общим `transfer_id` и взаимными `related_account_id`, а клиент объединяет их в одну запись в истории операций.

---

## 👨‍💻 Автор

**Nexodex** — Backend разработчик

- GitHub: [@JetPerl](https://github.com/JetPerl)

---

<div align="center">
  <sub>Сделано с ❤️ и ☕</sub>
</div>
