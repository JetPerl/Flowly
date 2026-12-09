import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import time

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import psutil

from app.core.config import settings
from app.llm.extractor import LLMStatementParser
from app.orchestration.pipeline import parse_statement_bytes
from app.schemas import CategoryInput

DATA_DIR = Path("experiments/data")
REPORTS_DIR = Path("experiments/reports")
RUNS_DIR = REPORTS_DIR / "runs"
FIGURES_DIR = REPORTS_DIR / "figures"


def compute_macro_f1(y_true: list[int], y_pred: list[int]) -> float:
    if not y_true:
        return 0.0
    labels = sorted(set(y_true))
    f1_scores: list[float] = []
    for lbl in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p == lbl)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lbl and p == lbl)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p != lbl)
        denom = 2 * tp + fp + fn
        f1_scores.append((2 * tp / denom) if denom > 0 else 0.0)
    return round(float(np.mean(f1_scores)), 4)


def evaluate_document_predictions(
    doc_id: str,
    source_format: str,
    gt: dict,
    pred_ops: list[dict],
) -> dict:
    gt_ops = gt["operations"]

    # Индексируем эталон и предсказания по строгому ключу (date, amount, type)
    gt_buckets: dict[tuple[str, float, str], list[dict]] = defaultdict(list)
    for op in gt_ops:
        key = (op["dateTime"][:10], round(float(op["amount"]), 2), op["type"])
        gt_buckets[key].append(op)

    matched_cat_true: list[int] = []
    matched_cat_pred: list[int] = []
    unmatched_pred: list[dict] = []
    tp = 0

    for op in pred_ops:
        key = (op["dateTime"][:10], round(float(op["amount"]), 2), op["type"])
        if gt_buckets[key]:
            gt_match = gt_buckets[key].pop(0)
            tp += 1
            if gt_match["type"] != "TRANSFER" and gt_match.get("suggestedCategoryId") is not None:
                matched_cat_true.append(int(gt_match["suggestedCategoryId"]))
                pred_cat = op.get("suggestedCategoryId")
                matched_cat_pred.append(int(pred_cat) if pred_cat is not None else -1)
        else:
            unmatched_pred.append(op)

    unmatched_gt: list[dict] = []
    for bucket in gt_buckets.values():
        unmatched_gt.extend(bucket)

    precision = tp / len(pred_ops) if pred_ops else (1.0 if not gt_ops else 0.0)
    recall = tp / len(gt_ops) if gt_ops else (1.0 if not pred_ops else 0.0)
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    # Разбор и классификация ошибок на несовпавших операциях
    errors: list[dict] = []
    rem_pred = list(unmatched_pred)

    for g in unmatched_gt:
        g_date = g["dateTime"][:10]
        g_amt = round(float(g["amount"]), 2)
        g_type = g["type"]

        # 1) Совпали дата и сумма, но неверный тип (WRONG_TYPE)
        match_idx = next(
            (
                i
                for i, p in enumerate(rem_pred)
                if p["dateTime"][:10] == g_date and round(float(p["amount"]), 2) == g_amt
            ),
            None,
        )
        if match_idx is not None:
            p = rem_pred.pop(match_idx)
            errors.append(
                {
                    "docId": doc_id,
                    "sourceFormat": source_format,
                    "errorType": "WRONG_TYPE",
                    "gt": f"{g_date} | {g_amt} | {g_type} | {g.get('merchant')}",
                    "pred": f"{p['dateTime'][:10]} | {p['amount']} | {p['type']} | {p.get('merchant')}",
                }
            )
            continue

        # 2) Совпали сумма и тип, но неверная дата (WRONG_DATE)
        match_idx = next(
            (
                i
                for i, p in enumerate(rem_pred)
                if round(float(p["amount"]), 2) == g_amt and p["type"] == g_type
            ),
            None,
        )
        if match_idx is not None:
            p = rem_pred.pop(match_idx)
            errors.append(
                {
                    "docId": doc_id,
                    "sourceFormat": source_format,
                    "errorType": "WRONG_DATE",
                    "gt": f"{g_date} | {g_amt} | {g_type} | {g.get('merchant')}",
                    "pred": f"{p['dateTime'][:10]} | {p['amount']} | {p['type']} | {p.get('merchant')}",
                }
            )
            continue

        # 3) Совпала дата, но неверная сумма (WRONG_AMOUNT)
        match_idx = next(
            (i for i, p in enumerate(rem_pred) if p["dateTime"][:10] == g_date),
            None,
        )
        if match_idx is not None:
            p = rem_pred.pop(match_idx)
            errors.append(
                {
                    "docId": doc_id,
                    "sourceFormat": source_format,
                    "errorType": "WRONG_AMOUNT",
                    "gt": f"{g_date} | {g_amt} | {g_type} | {g.get('merchant')}",
                    "pred": f"{p['dateTime'][:10]} | {p['amount']} | {p['type']} | {p.get('merchant')}",
                }
            )
            continue

        # 4) Пропущенная строка (MISSED_OPERATION)
        errors.append(
            {
                "docId": doc_id,
                "sourceFormat": source_format,
                "errorType": "MISSED_OPERATION",
                "gt": f"{g_date} | {g_amt} | {g_type} | {g.get('merchant')}",
                "pred": "—",
            }
        )

    for p in rem_pred:
        errors.append(
            {
                "docId": doc_id,
                "sourceFormat": source_format,
                "errorType": "EXTRA_OPERATION",
                "gt": "—",
                "pred": f"{p['dateTime'][:10]} | {p['amount']} | {p['type']} | {p.get('merchant')}",
            }
        )

    return {
        "tp": tp,
        "gtCount": len(gt_ops),
        "predCount": len(pred_ops),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "strictF1": round(f1, 4),
        "catTrue": matched_cat_true,
        "catPred": matched_cat_pred,
        "errors": errors,
    }


def run_evaluation(args: argparse.Namespace) -> Path:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    run_file = RUNS_DIR / f"{args.run_name}.jsonl"

    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    categories = [
        CategoryInput.model_validate(c)
        for c in json.loads((DATA_DIR / "categories.json").read_text(encoding="utf-8"))
    ]
    items = [m for m in manifest if m["split"] == args.split]
    if args.limit:
        items = items[: args.limit]

    done_ids: set[str] = set()
    if args.resume and run_file.exists():
        for line in run_file.read_text(encoding="utf-8").splitlines():
            if line.strip():
                done_ids.add(json.loads(line)["docId"])
        if done_ids:
            print(f"[{args.run_name}] Найдено сохранённых результатов: {len(done_ids)}/{len(items)}, продолжаем...")
    elif run_file.exists():
        run_file.unlink()

    llm_parser: LLMStatementParser | None = None
    if args.mode in {"llm", "hybrid"}:
        llm_parser = LLMStatementParser(
            base_url=args.base_url or settings.llm_base_url,
            api_key=args.api_key or settings.llm_api_key,
            model=args.model or settings.llm_model,
            timeout=args.timeout or settings.llm_timeout_seconds,
        )

    proc = psutil.Process()

    for idx, item in enumerate(items, start=1):
        doc_id = item["docId"]
        if doc_id in done_ids:
            continue

        file_path = Path(item["file"])
        gt = json.loads(Path(item["groundTruth"]).read_text(encoding="utf-8"))

        t0 = time.perf_counter()
        res, meta = parse_statement_bytes(
            file_bytes=file_path.read_bytes(),
            filename=file_path.name,
            categories=categories,
            account_currency=item["currency"],
            mode=args.mode,
            prompt_strategy=args.prompt_strategy,
            chunk_size=args.chunk_size,
            llm_parser=llm_parser,
        )
        latency = round(time.perf_counter() - t0, 3)
        ram_mb = round(proc.memory_info().rss / (1024 * 1024), 1)

        pred_ops = [op.model_dump(by_alias=True, mode="json") for op in res.operations]
        metrics = evaluate_document_predictions(doc_id, item["sourceFormat"], gt, pred_ops)

        has_balance_header = gt["summary"]["openingBalance"] is not None
        record = {
            "runName": args.run_name,
            "mode": args.mode,
            "model": args.model or settings.llm_model if args.mode in {"llm", "hybrid"} else "regex_baseline",
            "promptStrategy": f"{args.mode}:{args.prompt_strategy}" if args.mode in {"llm", "hybrid"} else "rules",
            "split": args.split,
            "docId": doc_id,
            "sourceFormat": item["sourceFormat"],
            "usedOcr": meta.get("used_ocr", False),
            "route": meta.get("route", args.mode),
            "llmCalls": meta.get("llm_calls", 0),
            "latencySec": latency,
            "ramMb": ram_mb,
            "jsonValidityRate": meta.get("json_validity_rate", 1.0),
            "hasBalanceHeader": has_balance_header,
            "isBalanceVerified": res.summary.is_balance_verified,
            "discrepancy": res.summary.discrepancy,
            **metrics,
        }

        with run_file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

        print(
            f"[{idx:2d}/{len(items)}] {doc_id:18s} ({item['sourceFormat']:14s}) | "
            f"F1={metrics['strictF1']:.4f} | Bal={'OK' if res.summary.is_balance_verified else 'DIFF'} | "
            f"route={record['route']:17s} | calls={record['llmCalls']} | t={latency:5.2f}s | RAM={ram_mb}MB"
        )

    return run_file


def summarize_run(records: list[dict]) -> dict:
    total_tp = sum(r["tp"] for r in records)
    total_gt = sum(r["gtCount"] for r in records)
    total_pred = sum(r["predCount"] for r in records)

    micro_p = total_tp / total_pred if total_pred else 0.0
    micro_r = total_tp / total_gt if total_gt else 0.0
    micro_f1 = (2 * micro_p * micro_r / (micro_p + micro_r)) if (micro_p + micro_r) else 0.0

    cat_true: list[int] = []
    cat_pred: list[int] = []
    for r in records:
        cat_true.extend(r["catTrue"])
        cat_pred.extend(r["catPred"])

    bal_docs = [r for r in records if r["hasBalanceHeader"]]
    bal_rate = (
        sum(1 for r in bal_docs if r["isBalanceVerified"]) / len(bal_docs) if bal_docs else None
    )

    latencies = [r["latencySec"] for r in records]
    total_time = sum(latencies)
    throughput = total_gt / total_time if total_time > 0 else 0.0

    return {
        "runName": records[0]["runName"],
        "model": records[0]["model"],
        "strategy": records[0]["promptStrategy"],
        "docs": len(records),
        "opsGt": total_gt,
        "opsPred": total_pred,
        "precision": round(micro_p, 4),
        "recall": round(micro_r, 4),
        "strictF1": round(micro_f1, 4),
        "jsonValidity": round(float(np.mean([r["jsonValidityRate"] for r in records])), 4),
        "balanceRate": round(bal_rate, 4) if bal_rate is not None else None,
        "categoryMacroF1": compute_macro_f1(cat_true, cat_pred),
        "latencyAvg": round(float(np.mean(latencies)), 2),
        "latencyP50": round(float(np.percentile(latencies, 50)), 2),
        "latencyP95": round(float(np.percentile(latencies, 95)), 2),
        "throughputOpsSec": round(throughput, 2),
        "peakRamMb": round(max(r["ramMb"] for r in records), 1),
    }


def generate_reports() -> None:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)

    run_files = sorted(RUNS_DIR.glob("*.jsonl"))
    if not run_files:
        print("Нет файлов прогонов в experiments/reports/runs/")
        return

    all_runs: dict[str, list[dict]] = {}
    summaries: list[dict] = []

    for rf in run_files:
        recs = [json.loads(line) for line in rf.read_text(encoding="utf-8").splitlines() if line.strip()]
        if recs:
            all_runs[rf.stem] = recs
            summaries.append(summarize_run(recs))

    lines = [
        "# Отчёт об оценке качества на отложенной тестовой выборке",
        "",
        "## 1. Сводная таблица сравнения моделей",
        "| Прогон | Модель | Стратегия | Док. | Strict F1 | Precision | Recall | JSON Valid | Balance Match | Cat Macro-F1 | Avg t (с) | p95 t (с) | RAM (МБ) |",
        "| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for s in summaries:
        lines.append(
            f"| `{s['runName']}` | `{s['model']}` | `{s['strategy']}` | {s['docs']} | "
            f"**{s['strictF1']:.4f}** | {s['precision']:.4f} | {s['recall']:.4f} | "
            f"{s['jsonValidity']:.4f} | {(f'{s["balanceRate"]:.4f}' if s['balanceRate'] is not None else '—')} | {s['categoryMacroF1']:.4f} | "
            f"{s['latencyAvg']} | {s['latencyP95']} | {s['peakRamMb']} |"
        )

    lines += ["", "## 2. Анализ качества по подгруппам (форматы и OCR-сканы)"]
    for run_name, recs in all_runs.items():
        lines += [
            f"### Прогон `{run_name}`",
            "| Формат источника | Док. | Операций | Strict F1 | Balance Match | Cat Macro-F1 | Avg t (с) |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
        by_fmt: dict[str, list[dict]] = defaultdict(list)
        for r in recs:
            by_fmt[r["sourceFormat"]].append(r)
        for fmt in sorted(by_fmt):
            sub = summarize_run(by_fmt[fmt])
            lines.append(
                f"| `{fmt}` | {sub['docs']} | {sub['opsGt']} | {sub['strictF1']:.4f} | "
                f"{(f'{sub["balanceRate"]:.4f}' if sub['balanceRate'] is not None else '—')} | {sub['categoryMacroF1']:.4f} | {sub['latencyAvg']} |"
            )
        lines.append("")

    report_md = "\n".join(lines)
    (REPORTS_DIR / "evaluation_report.md").write_text(report_md, encoding="utf-8")
    (REPORTS_DIR / "evaluation_summary.json").write_text(
        json.dumps(summaries, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Формируем разбор ошибок (минимум 15-20 характерных примеров по каждому прогону)
    err_lines = ["# Анализ характерных ошибок на тестовой выборке", ""]
    for run_name, recs in all_runs.items():
        all_errs = [e for r in recs for e in r["errors"]]
        type_counts = Counter(e["errorType"] for e in all_errs)
        err_lines += [
            f"## Прогон `{run_name}` (всего ошибок: {len(all_errs)})",
            "",
            "| Тип ошибки | Количество |",
            "| :--- | :---: |",
        ]
        for et, cnt in type_counts.most_common():
            err_lines.append(f"| `{et}` | {cnt} |")

        err_lines += [
            "",
            "### Примеры ошибок (первые 20 характерных кейсов)",
            "| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |",
            "| :---: | :--- | :--- | :--- | :--- | :--- |",
        ]
        # Выбираем разнообразные примеры по всем типам ошибок
        picked: list[dict] = []
        by_type: dict[str, list[dict]] = defaultdict(list)
        for e in all_errs:
            by_type[e["errorType"]].append(e)
        idx_round = 0
        while len(picked) < 20 and any(len(v) > idx_round for v in by_type.values()):
            for et in sorted(by_type):
                if len(by_type[et]) > idx_round and len(picked) < 20:
                    picked.append(by_type[et][idx_round])
            idx_round += 1

        for i, e in enumerate(picked, start=1):
            err_lines.append(
                f"| {i} | `{e['docId']}` | `{e['sourceFormat']}` | `{e['errorType']}` | {e['gt']} | {e['pred']} |"
            )
        err_lines.append("")

    (REPORTS_DIR / "error_analysis.md").write_text("\n".join(err_lines), encoding="utf-8")

    # Строим сравнительный график
    plt.rcParams["font.family"] = "DejaVu Sans"
    plt.rcParams["axes.grid"] = True
    plt.rcParams["grid.alpha"] = 0.25

    names = [s["runName"] for s in summaries]
    x = np.arange(len(names))
    w = 0.2

    fig, ax = plt.subplots(figsize=(max(8, 2.5 * len(names)), 5))
    ax.bar(x - 1.5 * w, [s["strictF1"] for s in summaries], w, label="Strict Record F1", color="#2b8cbe")
    ax.bar(x - 0.5 * w, [s["jsonValidity"] for s in summaries], w, label="JSON Validity", color="#74c476")
    ax.bar(x + 0.5 * w, [s["balanceRate"] or 0.0 for s in summaries], w, label="Balance Match", color="#fd8d3c")
    ax.bar(x + 1.5 * w, [s["categoryMacroF1"] for s in summaries], w, label="Category Macro-F1", color="#9e9ac8")
    ax.axhline(0.95, color="red", linestyle="--", linewidth=1, label="Целевой порог F1 (0.95)")
    ax.set_xticks(x)
    ax.set_xticklabels(names, rotation=15)
    ax.set_ylim(0, 1.08)
    ax.set_ylabel("Значение метрики")
    ax.set_title("Сравнение моделей на отложенной тестовой выборке")
    ax.legend(loc="lower right", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "05_model_comparison.png", dpi=300)
    plt.close(fig)

    print("\n" + report_md)
    print(f"Отчёты сохранены в {REPORTS_DIR}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Оценка парсера выписок на выборке test/val")
    parser.add_argument("--run-name", default="baseline_regex", help="Имя прогона (файл в runs/)")
    parser.add_argument("--mode", choices=["baseline", "llm", "hybrid"], default="baseline")
    parser.add_argument("--split", choices=["val", "test"], default="test")
    parser.add_argument("--prompt-strategy", choices=["few_shot", "zero_shot"], default="zero_shot")
    parser.add_argument("--chunk-size", type=int, default=40)
    parser.add_argument("--base-url", default=None)
    parser.add_argument("--api-key", default=None)
    parser.add_argument("--model", default=None)
    parser.add_argument("--timeout", type=int, default=None)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--no-resume", action="store_true")
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()
    args.resume = not args.no_resume

    if not args.report_only:
        run_evaluation(args)
    generate_reports()


if __name__ == "__main__":
    main()
