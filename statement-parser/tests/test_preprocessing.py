import json
from pathlib import Path

from app.banks.moneyflow_csv import parse_money_flow_csv
from app.banks.registry import parse_with_deterministic_router
from app.ingestion.document_extractor import extract_document
from app.privacy.pii_masker import mask_pii
from app.schemas import CategoryInput

DATA_DIR = Path("experiments/data")


def _load_categories() -> list[CategoryInput]:
    raw = json.loads((DATA_DIR / "categories.json").read_text(encoding="utf-8"))
    return [CategoryInput.model_validate(item) for item in raw]


def _find_val_doc(prefix_format: str) -> dict:
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    for item in manifest:
        if item["split"] == "val" and item["sourceFormat"] == prefix_format:
            return item
    raise AssertionError(f"Не найден val-документ формата {prefix_format}")


def test_pii_masking_hides_sensitive_fields() -> None:
    sample = (
        "Клиент: ИВАНОВ ПЕТР СЕРГЕЕВИЧ\n"
        "Паспорт: MP1045821, 3120495A012PB4\n"
        "Адрес регистрации: г. Минск, ул. Независимости, д. 44\n"
        "Счет: BY55ALFA30143012345600001122 | Карта: 4***********2693\n"
        "27.11.2026 | WILDBERRIES | -169.12 BYN"
    )
    res = mask_pii(sample)
    assert "ИВАНОВ" not in res.masked_text
    assert "MP1045821" not in res.masked_text
    assert "3120495A012PB4" not in res.masked_text
    assert "BY55ALFA30143012345600001122" not in res.masked_text
    assert "Независимости" not in res.masked_text
    assert "WILDBERRIES" in res.masked_text
    assert "-169.12 BYN" in res.masked_text
    assert res.counts["IBAN"] == 1
    assert res.counts["PASSPORT"] == 1


def test_digital_pdf_extraction_without_ocr() -> None:
    item = _find_val_doc("ALFA_PDF")
    path = Path(item["file"])
    doc = extract_document(path.read_bytes(), path.name)
    assert doc.used_ocr is False
    assert doc.page_count >= 1
    assert "АЛЬФА-БАНК" in doc.full_text


def test_scan_pdf_triggers_tesseract_ocr() -> None:
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    scan_item = next(m for m in manifest if m["split"] == "val" and m["sourceFormat"].startswith("SCAN_"))
    path = Path(scan_item["file"])
    doc = extract_document(path.read_bytes(), path.name)
    assert doc.used_ocr is True
    assert len(doc.full_text) > 200


def test_csv_parser_matches_ground_truth_count_and_totals() -> None:
    item = _find_val_doc("MONEY_FLOW_CSV")
    path = Path(item["file"])
    gt = json.loads(Path(item["groundTruth"]).read_text(encoding="utf-8"))
    cats = _load_categories()

    doc = extract_document(path.read_bytes(), path.name)
    parsed = parse_money_flow_csv(doc.full_text, cats, fallback_currency="USD")

    assert len(parsed.operations) == len(gt["operations"])
    assert abs((parsed.summary.total_expense or 0) - gt["summary"]["totalExpense"]) < 0.02
    assert abs((parsed.summary.total_income or 0) - gt["summary"]["totalIncome"]) < 0.02


def test_regex_baseline_runs_on_all_val_docs() -> None:
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    cats = _load_categories()
    val_items = [m for m in manifest if m["split"] == "val"]

    for item in val_items:
        path = Path(item["file"])
        doc = extract_document(path.read_bytes(), path.name)
        masked = mask_pii(doc.full_text).masked_text
        if doc.file_kind == "csv":
            res = parse_money_flow_csv(masked, cats, fallback_currency=item["currency"])
        else:
            res = parse_with_deterministic_router(masked, cats, fallback_currency=item["currency"])
        assert res.operations is not None
        assert all(op.amount > 0 for op in res.operations)
