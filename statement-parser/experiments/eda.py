import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import pandas as pd
import pymupdf

DATA_DIR = Path("experiments/data")
REPORTS_DIR = Path("experiments/reports")
FIGURES_DIR = REPORTS_DIR / "figures"


def inspect_file(path: Path) -> tuple[int, int, float]:
    """Возвращает (число страниц, число символов текстового слоя, размер в КБ)."""
    size_kb = round(path.stat().st_size / 1024, 2)
    if path.suffix.lower() == ".pdf":
        doc = pymupdf.open(str(path))
        pages = len(doc)
        text_chars = sum(len(page.get_text("text").strip()) for page in doc)
        doc.close()
        return pages, text_chars, size_kb
    text = path.read_text(encoding="utf-8-sig")
    return 1, len(text), size_kb


def load_dataset() -> tuple[pd.DataFrame, pd.DataFrame, dict[int, str]]:
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    categories = json.loads((DATA_DIR / "categories.json").read_text(encoding="utf-8"))
    cat_map = {c["id"]: c["name"] for c in categories}

    doc_rows = []
    op_rows = []

    for item in manifest:
        file_path = Path(item["file"])
        gt = json.loads(Path(item["groundTruth"]).read_text(encoding="utf-8"))
        pages, text_chars, size_kb = inspect_file(file_path)

        doc_rows.append(
            {
                "doc_id": item["docId"],
                "split": item["split"],
                "source_format": item["sourceFormat"],
                "bank_name": item["bankName"],
                "currency": item["currency"],
                "pages": pages,
                "text_chars": text_chars,
                "needs_ocr": text_chars < 50,
                "size_kb": size_kb,
                "ops_count": len(gt["operations"]),
                "skipped_zero_count": gt.get("skippedZeroCount", 0),
                "has_balance_header": gt["summary"]["openingBalance"] is not None,
            }
        )

        for op in gt["operations"]:
            op_rows.append(
                {
                    "doc_id": item["docId"],
                    "split": item["split"],
                    "source_format": item["sourceFormat"],
                    "bank_name": item["bankName"],
                    "date_time": op["dateTime"],
                    "amount": op["amount"],
                    "currency": op["currency"],
                    "type": op["type"],
                    "merchant": op["merchant"],
                    "city": op["city"],
                    "mcc": op["mcc"],
                    "category_id": op["suggestedCategoryId"],
                    "category_name": cat_map.get(op["suggestedCategoryId"], "Без категории (перевод)"),
                    "note": op["note"],
                    "is_pending": op["isPending"],
                }
            )

    return pd.DataFrame(doc_rows), pd.DataFrame(op_rows), cat_map


def plot_figures(docs_df: pd.DataFrame, ops_df: pd.DataFrame) -> None:
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    plt.rcParams["font.family"] = "DejaVu Sans"
    plt.rcParams["axes.grid"] = True
    plt.rcParams["grid.alpha"] = 0.25

    # 1. Документы и операции по форматам и сплитам
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))
    split_order = ["train", "val", "test"]

    doc_pivot = docs_df.pivot_table(
        index="source_format", columns="split", values="doc_id", aggfunc="count", fill_value=0
    ).reindex(columns=split_order, fill_value=0)
    doc_pivot.plot(kind="bar", stacked=True, ax=axes[0], colormap="Set2")
    axes[0].set_title("Распределение документов по форматам и выборкам")
    axes[0].set_xlabel("Формат источника")
    axes[0].set_ylabel("Количество документов")
    axes[0].tick_params(axis="x", rotation=30)

    op_pivot = ops_df.pivot_table(
        index="source_format", columns="split", values="amount", aggfunc="count", fill_value=0
    ).reindex(columns=split_order, fill_value=0)
    op_pivot.plot(kind="bar", stacked=True, ax=axes[1], colormap="Set2")
    axes[1].set_title("Распределение операций по форматам и выборкам")
    axes[1].set_xlabel("Формат источника")
    axes[1].set_ylabel("Количество операций")
    axes[1].tick_params(axis="x", rotation=30)

    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "01_docs_and_ops_by_format.png", dpi=300)
    plt.close(fig)

    # 2. Типы операций и категории
    fig, axes = plt.subplots(1, 2, figsize=(14, 5.5))
    type_counts = ops_df["type"].value_counts()
    axes[0].bar(type_counts.index, type_counts.values, color=["#d95f02", "#1b9e77", "#7570b3"])
    axes[0].set_title("Распределение операций по типам")
    axes[0].set_xlabel("Тип операции")
    axes[0].set_ylabel("Количество")
    for idx, val in enumerate(type_counts.values):
        axes[0].text(idx, val + 12, f"{val} ({val / len(ops_df) * 100:.1f}%)", ha="center", fontsize=9)

    cat_counts = ops_df["category_name"].value_counts().head(14).sort_values()
    axes[1].barh(cat_counts.index, cat_counts.values, color="#4c72b0")
    axes[1].set_title("Топ-14 категорий операций")
    axes[1].set_xlabel("Количество операций")

    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "02_types_and_categories.png", dpi=300)
    plt.close(fig)

    # 3. Пропуски по полям в разрезе форматов
    fields = ["merchant", "city", "mcc", "category_id", "note"]
    miss_by_fmt = ops_df[fields].isna().groupby(ops_df["source_format"]).mean() * 100

    fig, ax = plt.subplots(figsize=(10, 5))
    im = ax.imshow(miss_by_fmt.values, cmap="YlOrRd", aspect="auto", vmin=0, vmax=100)
    ax.set_xticks(range(len(fields)))
    ax.set_xticklabels(fields)
    ax.set_yticks(range(len(miss_by_fmt.index)))
    ax.set_yticklabels(miss_by_fmt.index)
    ax.set_title("Доля пропусков (%) по полям в разрезе форматов")
    for i in range(miss_by_fmt.shape[0]):
        for j in range(miss_by_fmt.shape[1]):
            val = miss_by_fmt.values[i, j]
            ax.text(j, i, f"{val:.1f}%", ha="center", va="center", fontsize=8.5, color="black")
    fig.colorbar(im, ax=ax, label="Пропуски (%)")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "03_missing_values_by_format.png", dpi=300)
    plt.close(fig)

    # 4. Распределение сумм по валютам (log-шкала)
    currencies = sorted(ops_df["currency"].unique())
    fig, axes = plt.subplots(1, len(currencies), figsize=(4.5 * len(currencies), 4.2))
    if len(currencies) == 1:
        axes = [axes]
    for ax, cur in zip(axes, currencies):
        vals = ops_df.loc[ops_df["currency"] == cur, "amount"]
        ax.hist(vals, bins=25, color="#55a868", edgecolor="white", alpha=0.85)
        ax.set_xscale("log")
        ax.set_title(f"Суммы операций ({cur}, n={len(vals)})")
        ax.set_xlabel("Сумма (лог. шкала)")
        ax.set_ylabel("Частота")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "04_amount_distributions.png", dpi=300)
    plt.close(fig)


def build_passport(docs_df: pd.DataFrame, ops_df: pd.DataFrame) -> tuple[dict, str]:
    total_docs = len(docs_df)
    total_ops = len(ops_df)

    exact_dups = int(
        ops_df.duplicated(subset=["doc_id", "date_time", "amount", "type", "merchant", "note"]).sum()
    )
    same_dt_amt = int(ops_df.duplicated(subset=["doc_id", "date_time", "amount"]).sum())

    missing_pct = {
        col: round(float(ops_df[col].isna().mean() * 100), 2)
        for col in ["merchant", "city", "mcc", "category_id", "note"]
    }

    amount_stats = {}
    for cur, grp in ops_df.groupby("currency"):
        amount_stats[cur] = {
            "count": int(len(grp)),
            "mean": round(float(grp["amount"].mean()), 2),
            "median": round(float(grp["amount"].median()), 2),
            "std": round(float(grp["amount"].std()), 2),
            "min": round(float(grp["amount"].min()), 2),
            "max": round(float(grp["amount"].max()), 2),
        }

    passport = {
        "total_documents": total_docs,
        "total_operations": total_ops,
        "splits": {
            split: {
                "documents": int((docs_df["split"] == split).sum()),
                "operations": int((ops_df["split"] == split).sum()),
                "ops_share_pct": round(float((ops_df["split"] == split).mean() * 100), 2),
            }
            for split in ["train", "val", "test"]
        },
        "formats": docs_df.groupby("source_format")
        .agg(
            documents=("doc_id", "count"),
            operations=("ops_count", "sum"),
            avg_pages=("pages", "mean"),
            avg_text_chars=("text_chars", "mean"),
            ocr_docs=("needs_ocr", "sum"),
            skipped_zero=("skipped_zero_count", "sum"),
        )
        .round(1)
        .to_dict(orient="index"),
        "operation_types": ops_df["type"].value_counts().to_dict(),
        "missing_values_pct": missing_pct,
        "duplicates": {
            "exact_within_doc": exact_dups,
            "same_datetime_and_amount_within_doc": same_dt_amt,
        },
        "edge_cases": {
            "ocr_documents_without_text_layer": int(docs_df["needs_ocr"].sum()),
            "pending_operations": int(ops_df["is_pending"].sum()),
            "zero_amount_noise_rows_in_source": int(docs_df["skipped_zero_count"].sum()),
            "docs_with_balance_header": int(docs_df["has_balance_header"].sum()),
        },
        "amount_stats_by_currency": amount_stats,
    }

    lines = [
        "# Паспорт синтетического датасета банковских выписок",
        "",
        "## 1. Общие характеристики",
        f"- **Объём датасета:** {total_docs} документов, {total_ops} эталонных операций.",
        "- **Генерация:** детерминированный генератор (`seed=42`) по структурам выписок Альфа-Банка, Сбербанка, БНБ-Банка и экспорта Money Flow CSV + растровые сканы без текстового слоя.",
        f"- **Документов, требующих OCR (`text_chars < 50`):** {passport['edge_cases']['ocr_documents_without_text_layer']}.",
        f"- **Краевые случаи в источниках:** {passport['edge_cases']['zero_amount_noise_rows_in_source']} нулевых строк капитализации (подлежат фильтрации), {passport['edge_cases']['pending_operations']} операций в статусе `В обработке`.",
        f"- **Дубликаты внутри документа:** точных — {exact_dups}, совпадений `(dateTime, amount)` — {same_dt_amt}.",
        "",
        "## 2. Разбиение на выборки (`train / val / test`)",
        "| Выборка | Документов | Операций | Доля операций | Назначение |",
        "| :--- | :---: | :---: | :---: | :--- |",
    ]
    purposes = {
        "train": "Примеры для few-shot промптов",
        "val": "Подбор промптов, чанкинга и отладка валидатора",
        "test": "Отложенная финальная оценка качества (не используется при настройке)",
    }
    for s in ["train", "val", "test"]:
        d = passport["splits"][s]
        lines.append(f"| `{s}` | {d['documents']} | {d['operations']} | {d['ops_share_pct']}% | {purposes[s]} |")

    lines += [
        "",
        "## 3. Статистика по форматам источников",
        "| Формат | Документов | Операций | Ср. страниц | Ср. символов текста | Требуют OCR | Нулевые строки |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for fmt, row in passport["formats"].items():
        lines.append(
            f"| `{fmt}` | {int(row['documents'])} | {int(row['operations'])} | "
            f"{row['avg_pages']} | {row['avg_text_chars']} | {int(row['ocr_docs'])} | {int(row['skipped_zero'])} |"
        )

    lines += [
        "",
        "## 4. Распределение типов операций",
        "| Тип | Количество | Доля |",
        "| :--- | :---: | :---: |",
    ]
    for t, cnt in passport["operation_types"].items():
        lines.append(f"| `{t}` | {cnt} | {cnt / total_ops * 100:.2f}% |")

    lines += [
        "",
        "## 5. Анализ пропусков по полям",
        "| Поле | Доля пропусков (%) | Причина |",
        "| :--- | :---: | :--- |",
        f"| `merchant` | {missing_pct['merchant']}% | В Money Flow CSV контрагент не заполняется для ручных категорий |",
        f"| `city` | {missing_pct['city']}% | Отсутствует в CSV и в части служебных операций БНБ |",
        f"| `mcc` | {missing_pct['mcc']}% | Присутствует только в выписках БНБ (и у карточных покупок) |",
        f"| `category_id` | {missing_pct['category_id']}% | Для операций типа `TRANSFER` категория не назначается |",
        f"| `note` | {missing_pct['note']}% | В Money Flow CSV примечания/метки заполнены не у всех строк |",
        "",
        "## 6. Статистика сумм по валютам",
        "| Валюта | Операций | Среднее | Медиана | Std | Мин | Макс |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for cur, st in amount_stats.items():
        lines.append(
            f"| `{cur}` | {st['count']} | {st['mean']} | {st['median']} | {st['std']} | {st['min']} | {st['max']} |"
        )

    return passport, "\n".join(lines) + "\n"


def main() -> None:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    docs_df, ops_df, _ = load_dataset()
    plot_figures(docs_df, ops_df)
    passport, md = build_passport(docs_df, ops_df)

    (REPORTS_DIR / "dataset_passport.json").write_text(
        json.dumps(passport, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (REPORTS_DIR / "dataset_passport.md").write_text(md, encoding="utf-8")

    print(md)
    print(f"Графики сохранены в: {FIGURES_DIR}")


if __name__ == "__main__":
    main()
