import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.normalization.normalizer import validate_and_build_response
from app.schemas import CategoryInput, OperationType

client = TestClient(app)


def test_validator_normalizes_negative_amount_skips_zero_and_verifies_balance() -> None:
    cats = [
        CategoryInput(id=1, name="Продукты питания", type=OperationType.EXPENSE),
        CategoryInput(id=14, name="Пополнение счёта", type=OperationType.INCOME),
    ]
    raw_ops = [
        {"date_time": "2026-05-08 18:32:00", "amount": -46.0, "currency": "RUB", "type": "EXPENSE", "category_id": 1},
        {"date_time": "2026-05-08 19:00:00", "amount": 0.0, "currency": "RUB", "type": "INCOME", "category_id": 14},
        {"date_time": "2026-05-09 10:00:00", "amount": 100.0, "currency": "RUB", "type": "INCOME", "category_id": 14},
        {"date_time": "2026-05-09 12:00:00", "amount": 20.0, "currency": "RUB", "type": "TRANSFER", "category_id": 1},
    ]

    res = validate_and_build_response(
        raw_operations=raw_ops,
        categories=cats,
        fallback_currency="RUB",
        bank_name="Сбербанк",
        opening_balance=100.0,
        closing_balance=134.0,
    )

    assert len(res.operations) == 3
    assert all(op.amount > 0 for op in res.operations)
    assert res.operations[0].amount == 46.0
    assert res.operations[2].suggested_category_id is None
    assert res.summary.is_balance_verified is True
    assert res.summary.discrepancy == 0.0
    # Technical zero-row filtering must not leak technical jargon ("amount == 0") into user warnings
    assert not any("amount == 0" in w for w in res.warnings)


def test_health_and_csv_parse_endpoint() -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    manifest = json.loads(Path("experiments/data/manifest.json").read_text(encoding="utf-8"))
    csv_item = next(m for m in manifest if m["split"] == "val" and m["sourceFormat"] == "MONEY_FLOW_CSV")
    csv_path = Path(csv_item["file"])
    cats_json = Path("experiments/data/categories.json").read_text(encoding="utf-8")

    resp = client.post(
        "/api/v1/parse/statement",
        files={"file": (csv_path.name, csv_path.read_bytes(), "text/csv")},
        data={"account_currency": "USD", "categories_json": cats_json, "mode": "llm"},
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["bankName"] == "Money Flow"
    assert len(payload["operations"]) == csv_item["operationsCount"]


def test_empty_file_returns_400() -> None:
    resp = client.post(
        "/api/v1/parse/statement",
        files={"file": ("empty.pdf", b"", "application/pdf")},
        data={"account_currency": "BYN"},
    )
    assert resp.status_code == 400
