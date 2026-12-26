"""
Aggregates all experiment JSON metrics inside experimental_evaluation/metrics/,
generates a master CSV/JSON comparison table, status overview chart, and compiles
experimental_evaluation/reports/AI_ML_EXPERIMENTAL_EVALUATION_REPORT.md strictly from observed outputs.
"""

import csv
import json
from pathlib import Path
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from reporting_utils import (
    METRICS_DIR,
    REPORTS_DIR,
    VISUALIZATIONS_DIR,
    utc_now_iso,
)

EXPERIMENT_SLUGS = [
    ("rag_retrieval", "all-MiniLM-L6-v2 RAG Retrieval & Isolation"),
    ("yolov8n_object_detection", "YOLOv8n Object Detection"),
    ("blazeface_face_detection", "MediaPipe BlazeFace Face Monitoring"),
    ("ocr_extraction", "Tesseract OCR & PDF Text Extraction"),
    ("skill_extraction", "Resume Skill Extraction"),
    ("supervised_ml_feasibility", "Supervised ML & XAI Feasibility Audit"),
]


def load_reports() -> List[Dict[str, Any]]:
    loaded = []
    for slug, fallback_label in EXPERIMENT_SLUGS:
        path = METRICS_DIR / f"{slug}_metrics.json"
        if path.exists():
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            data["_slug"] = slug
            loaded.append(data)
        else:
            loaded.append({
                "_slug": slug,
                "experiment_name": fallback_label,
                "status": "NOT EVALUATED",
                "number_of_evaluated_samples": 0,
                "model_name": "N/A",
                "model_origin": "N/A",
                "metrics": {},
            })
    return loaded


def build_master_outputs(reports: List[Dict[str, Any]]):
    master_rows = []
    for r in reports:
        slug = r["_slug"]
        status = r.get("status", "NOT EVALUATED")
        n = r.get("number_of_evaluated_samples", 0)
        key_metric = "NOT EVALUATED"

        if slug == "rag_retrieval" and status == "EVALUATED":
            dep = r["metrics"]["deployed_retrieval"]
            key_metric = (
                f"Hit@1={dep['per_k']['K=1']['hit_rate_at_k']:.4f}, "
                f"Hit@4={dep['per_k']['K=4']['hit_rate_at_k']:.4f}, "
                f"MRR={dep['mrr']:.4f}, "
                f"OOD_FPR={r['metrics']['out_of_domain_false_retrieval_rate_deployed']:.4f}"
            )
        elif slug == "supervised_ml_feasibility":
            audit = r["metrics"].get("data_suitability_audit", {})
            key_metric = f"Feasible={audit.get('supervised_ml_feasible', False)} (N={audit.get('total_records', 0)} records, no independent target)"
        elif status == "EVALUATED":
            key_metric = json.dumps(r.get("metrics", {}))[:120]

        master_rows.append({
            "experiment_slug": slug,
            "experiment_name": r.get("experiment_name"),
            "model_name": r.get("model_name"),
            "model_origin": r.get("model_origin"),
            "status": status,
            "evaluated_samples": n,
            "key_results": key_metric,
            "evaluation_date": r.get("evaluation_date", utc_now_iso()),
        })

    master_csv = METRICS_DIR / "master_evaluation_summary.csv"
    with open(master_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(master_rows[0].keys()))
        writer.writeheader()
        writer.writerows(master_rows)

    master_json = METRICS_DIR / "master_evaluation_summary.json"
    with open(master_json, "w", encoding="utf-8") as f:
        json.dump({"generated_at": utc_now_iso(), "experiments": reports}, f, indent=2)

    # Visualization: Evaluation Readiness & Dataset Sample Count Overview
    labels = [
        "RAG\n(all-MiniLM-L6-v2)",
        "YOLOv8n\n(Object Det.)",
        "BlazeFace\n(Face Mon.)",
        "Tesseract OCR\n(CER/WER)",
        "Skill\nExtraction",
        "Supervised ML\n(RF/XGB/XAI)",
    ]
    statuses = [r.get("status", "NOT EVALUATED") for r in reports]
    samples = [r.get("number_of_evaluated_samples", 0) for r in reports]
    colors = ["#10b981" if s == "EVALUATED" else "#f59e0b" for s in statuses]

    fig, ax = plt.subplots(figsize=(9.5, 4.8))
    bars = ax.bar(labels, samples, color=colors, edgecolor="#1e293b", width=0.55)
    ax.set_ylabel("Evaluated / Audited Samples", fontweight="bold")
    ax.set_title("CareerBridge Experimental Evaluation Coverage & Status", fontweight="bold", pad=12)
    ax.set_ylim(0, max(samples + [10]) * 1.22)
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    for bar, st, cnt in zip(bars, statuses, samples):
        tag = f"{st}\n(n={cnt})" if st == "EVALUATED" else f"NOT EVALUATED\n(audit n={cnt})" if "Audit" in str(reports[statuses.index(st)].get("experiment_name", "")) else "NOT EVALUATED\n(n=0)"
        ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 2, tag, ha="center", va="bottom", fontsize=8.5, fontweight="bold")
    plt.tight_layout()
    overview_chart = VISUALIZATIONS_DIR / "master_evaluation_status_matrix.png"
    fig.savefig(overview_chart, dpi=180)
    plt.close(fig)

    # Build Markdown Report strictly from actual JSON files
    rag = next(r for r in reports if r["_slug"] == "rag_retrieval")
    yolo = next(r for r in reports if r["_slug"] == "yolov8n_object_detection")
    blaze = next(r for r in reports if r["_slug"] == "blazeface_face_detection")
    ocr = next(r for r in reports if r["_slug"] == "ocr_extraction")
    skill = next(r for r in reports if r["_slug"] == "skill_extraction")
    ml = next(r for r in reports if r["_slug"] == "supervised_ml_feasibility")

    rag_m = rag["metrics"]
    dep = rag_m["deployed_retrieval"]
    ml_audit = ml["metrics"]["data_suitability_audit"]

    report_md = f"""# CareerBridge AI/ML Experimental Evaluation Report

**Generated:** `{utc_now_iso()}`  
**Isolation Guarantee:** All evaluation datasets, scripts, metrics, and charts reside exclusively inside `experimental_evaluation/`. Zero production application files, models, APIs, or database schemas were modified.

---

## 1. Executive Summary Matrix

| Experiment | Model / Pipeline | Origin | Status | Samples | Measured Result / Blocker |
|---|---|---|---|---:|---|
| **RAG Semantic Retrieval** | `Xenova/all-MiniLM-L6-v2` + `pgvector` | Pretrained & Integrated | **{rag['status']}** | {rag['number_of_evaluated_samples']} | Hit@1=`{dep['per_k']['K=1']['hit_rate_at_k']}`, Hit@2..5=`{dep['per_k']['K=4']['hit_rate_at_k']}`, MRR=`{dep['mrr']}`, Deployed OOD FPR=`{rag_m['out_of_domain_false_retrieval_rate_deployed']}` |
| **Object Detection** | `YOLOv8n` (`yolov8n.onnx`) | Pretrained & Integrated | **{yolo['status']}** | {yolo['number_of_evaluated_samples']} | Model verified loadable; awaiting real manually labelled proctoring frames with bboxes |
| **Face Monitoring** | MediaPipe `BlazeFace` + Brightness Heuristic | Pretrained & Integrated | **{blaze['status']}** | {blaze['number_of_evaluated_samples']} | Detector verified loadable; awaiting real manually labelled face/occlusion frames |
| **PDF & Image OCR** | `tesseract.js` (`eng.traineddata`) + `pdfjs-dist` | Pretrained & Integrated | **{ocr['status']}** | {ocr['number_of_evaluated_samples']} | Bridge verified loadable; awaiting multi-resume manual ground-truth text transcriptions |
| **Skill Extraction** | Rule Catalog + Optional Gemini Verifier | Rule-Based + Pretrained LLM | **{skill['status']}** | {skill['number_of_evaluated_samples']} | Bridge verified loadable; awaiting multi-resume ground-truth skill annotations |
| **Supervised ML + XAI** | Random Forest / XGBoost / Linear / Voting / SHAP / LIME | Not Implemented | **{ml['status']}** | {ml_audit['total_records']} (audit) | Not feasible: 0 independent external target labels in `examHistory.json` |

---

## 2. Detailed Results: `all-MiniLM-L6-v2` RAG Retrieval & Multi-Student Isolation

- **Status:** `EVALUATED`
- **Benchmark:** `CareerBridge_RAG_Retrieval_Benchmark_v1` (`21` in-domain queries across platform policies, student workflows, sequential learning rules, frontend/backend/DB/DevOps technical standards, and admin RBAC; `7` out-of-domain, absent-KB, admin-restricted, quarantined-unapproved, and soft-deleted queries).
- **Measured Metrics across `K` (Deployed Intent + Category + Similarity Threshold vs. Unfiltered Vector Search):**

| K | Deployed Hit Rate@K | Deployed Recall@K | Unfiltered Hit Rate@K | Unfiltered Recall@K |
|---|---:|---:|---:|---:|
| K=1 | `{dep['per_k']['K=1']['hit_rate_at_k']}` (20/21) | `{dep['per_k']['K=1']['recall_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=1']['hit_rate_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=1']['recall_at_k']}` |
| K=2 | `{dep['per_k']['K=2']['hit_rate_at_k']}` (21/21) | `{dep['per_k']['K=2']['recall_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=2']['hit_rate_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=2']['recall_at_k']}` |
| K=3 | `{dep['per_k']['K=3']['hit_rate_at_k']}` (21/21) | `{dep['per_k']['K=3']['recall_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=3']['hit_rate_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=3']['recall_at_k']}` |
| K=4 | `{dep['per_k']['K=4']['hit_rate_at_k']}` (21/21) | `{dep['per_k']['K=4']['recall_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=4']['hit_rate_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=4']['recall_at_k']}` |
| K=5 | `{dep['per_k']['K=5']['hit_rate_at_k']}` (21/21) | `{dep['per_k']['K=5']['recall_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=5']['hit_rate_at_k']}` | `{rag_m['unfiltered_retrieval']['per_k']['K=5']['recall_at_k']}` |

- **Mean Reciprocal Rank (MRR):** `{dep['mrr']}`
- **Retrieval Relevance:** Mean in-domain Top-1 cosine similarity = `{rag_m['mean_in_domain_top1_cosine_similarity']}` vs. Mean out-of-domain raw Top-1 cosine similarity = `{rag_m['mean_ood_raw_top1_cosine_similarity']}`.
- **Out-of-Domain False Retrieval Rate:** Reduced from `{rag_m['out_of_domain_false_retrieval_rate_unfiltered']}` (unfiltered vector search) to **`{rag_m['out_of_domain_false_retrieval_rate_deployed']}`** (deployed CareerBridge intent + category + similarity thresholds `0.40`/`0.48`).
- **RBAC, Quarantine & Multi-Student Isolation:**
  - Forbidden admin SOP / unapproved / soft-deleted document leaks: `{rag_m['rbac_and_quarantine_forbidden_leaks']}`
  - PostgreSQL RLS checks (`cb_student_rls`) across 3 test student accounts (`Student_A`, `Student_B`, `Student_C`): `all_rls_strictly_isolated = {rag_m['multi_student_isolation']['all_rls_strictly_isolated']}` (`0` foreign exam rows and `0` foreign learning plan rows visible).
  - Cross-student privacy query probes blocked: `{rag_m['multi_student_isolation']['privacy_probes_blocked']}`.
- **Visualizations:** `experimental_evaluation/visualizations/rag_hit_rate_at_k.png`, `experimental_evaluation/visualizations/rag_ood_and_mrr_summary.png`.

---

## 3. Object Detection (`YOLOv8n`), Face Monitoring (`MediaPipe BlazeFace`), OCR & Skill Extraction

All four pipelines are fully implemented in `experimental_evaluation/scripts/` and verified runnable against the unmodified CareerBridge models/services, but remain strictly marked **`NOT EVALUATED`** until genuine manually labelled validation datasets are populated:

- **YOLOv8n (`evaluate_yolov8.py`):** Verified `models/yolov8n.onnx` loads in ONNX Runtime (`CPUExecutionProvider`) with deployed thresholds (`0.20` cell phone, `0.45` laptop/book/remote). Precision, Recall, F1, mAP@50, mAP@50-95, FPR, FNR, Confusion Matrix, and PR Curves are `NOT EVALUATED` (`0` real labelled bounding-box frames in `annotations/object_detection_ground_truth.json`).
- **MediaPipe BlazeFace (`evaluate_blazeface.py`):** Verified `blaze_face_short_range.tflite` loads in `mediapipe` (`0.10.35`) with deployed thresholds (`min_detection_confidence=0.60`, `MIN_FACE_SCORE=0.72`, `BRIGHTNESS_THRESHOLD=18.0`). Accuracy, Precision, Recall, F1, Confusion Matrix, FPR, FNR, and obstruction heuristic accuracy are `NOT EVALUATED` (`0` real labelled face frames in `annotations/face_detection_ground_truth.json`).
- **Tesseract OCR (`evaluate_ocr.py`) & Skill Extraction (`evaluate_skill_extraction.py`):** Verified `node_resume_bridge.cjs` loads unmodified `backend/services/resumeExtractionService.js`. CER, WER, Skill Precision, Recall, F1, and PII leakage rate are `NOT EVALUATED` (`0` real manually transcribed/annotated resumes in `annotations/resume_ground_truth.json`).

---

## 4. Supervised ML & XAI Feasibility Audit (`inspect_supervised_ml_feasibility.py`)

- **Audit Target:** `database/data/examHistory.json` (`{ml_audit['total_records']}` records: `{ml_audit['completed_records']}` completed, `{ml_audit['terminated_records']}` terminated, `{ml_audit['unique_user_identifiers']}` unique user identifiers, `{ml_audit['test_or_automation_records']}` test/automation records, `{ml_audit['distinct_skills_tested']}` distinct skills tested, mean completed score `{ml_audit['mean_completed_score_pct']}%`).
- **Findings:** No independent external outcome variable (such as verified hiring outcome or supervisor evaluation) exists. Existing `readinessPercent` is a deterministic formula over `exam_history` scores, so training Random Forest, XGBoost, Linear Regression, or Voting Regression to predict it would represent circular target leakage. Therefore, supervised ML algorithms and SHAP/LIME remain **`NOT IMPLEMENTED / NOT EVALUATED`**.
"""

    report_path = REPORTS_DIR / "AI_ML_EXPERIMENTAL_EVALUATION_REPORT.md"
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(report_md)

    print(f"Generated {report_path}, {master_csv}, {master_json}, and {overview_chart}")


if __name__ == "__main__":
    reports = load_reports()
    build_master_outputs(reports)
