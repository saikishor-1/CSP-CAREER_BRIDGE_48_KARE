"""
CareerBridge Resume Skill Extraction Evaluation Pipeline.

Evaluates backend/services/resumeExtractionService.js (`extractRelevantSkillsOnly`)
against manually verified `ground_truth_skills` and `forbidden_pii_terms`.

Computes:
- Skill Extraction Precision, Recall, and F1-score (micro-averaged across skill sets)
- PII / Personal Information Leakage Count
- Unsupported / Hallucinated Skill Rate

If annotations/resume_ground_truth.json has 0 samples, cleanly marks the experiment as
NOT EVALUATED without fabricating any dataset or metrics.
"""

import json
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import numpy as np

from reporting_utils import (
    ANNOTATIONS_DIR,
    DATASETS_DIR,
    VISUALIZATIONS_DIR,
    build_standard_report,
    plot_metric_bars,
    save_experiment_outputs,
)

SCRIPTS_DIR = Path(__file__).resolve().parent
NODE_BRIDGE = SCRIPTS_DIR / "node_resume_bridge.cjs"
FILES_DIR = DATASETS_DIR / "resume_extraction" / "files"
ANNOTATIONS_PATH = ANNOTATIONS_DIR / "resume_ground_truth.json"


def run_bridge() -> Dict[str, Any]:
    proc = subprocess.run(
        ["node", str(NODE_BRIDGE), str(ANNOTATIONS_PATH), str(FILES_DIR)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node_resume_bridge.cjs failed:\n{proc.stdout}\n{proc.stderr}")
    for line in reversed(proc.stdout.strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            return json.loads(line)
    raise RuntimeError(f"Unexpected bridge output:\n{proc.stdout}\n{proc.stderr}")


def evaluate():
    with open(ANNOTATIONS_PATH, "r", encoding="utf-8") as f:
        gt_doc = json.load(f)
    samples = gt_doc.get("samples", [])
    bridge_out = run_bridge()

    if len(samples) == 0:
        report = build_standard_report(
            experiment_name="CareerBridge Resume Skill Extraction Evaluation",
            model_name="Deterministic Skill Catalog + Optional Gemini Skill Verifier",
            model_version="resumeExtractionService.js (102-skill catalog + PII/ambiguity filters)",
            model_origin="Rule-Based Pipeline + Optional Pretrained Gemini Verification",
            dataset_name="CareerBridge_Resume_OCR_and_Skill_Extraction_Template",
            dataset_source="Awaiting real manually annotated resumes",
            evaluated_samples=0,
            status="NOT EVALUATED",
            metrics={
                "skill_extraction_precision": "NOT EVALUATED",
                "skill_extraction_recall": "NOT EVALUATED",
                "skill_extraction_f1_score": "NOT EVALUATED",
                "pii_leakage_count": "NOT EVALUATED",
                "unsupported_skill_rate": "NOT EVALUATED",
            },
            configuration={
                "service_verified_loadable": bridge_out.get("serviceLoaded", False),
                "pii_filter_active": True,
                "ambiguity_guard_active": True,
            },
            limitations=[
                "No real multi-resume dataset with manually verified ground-truth skill sets is present.",
                "Metrics remain NOT EVALUATED until real annotated resumes are provided in datasets/resume_extraction/files/ and annotations/resume_ground_truth.json.",
            ],
        )
        summary_rows = [
            {"metric": "Status", "value": "NOT EVALUATED"},
            {"metric": "Evaluated Resumes", "value": 0},
            {"metric": "Skill Extraction Precision", "value": "NOT EVALUATED"},
            {"metric": "Skill Extraction Recall", "value": "NOT EVALUATED"},
            {"metric": "Skill Extraction F1-score", "value": "NOT EVALUATED"},
        ]
        save_experiment_outputs("skill_extraction", report, summary_rows, [])
        print("Skill extraction evaluation: NOT EVALUATED (0 real annotated resumes in annotations/resume_ground_truth.json). Bridge verified loadable.")
        return

    gt_by_id = {s.get("sample_id", s["file_name"]): s for s in samples}
    total_tp = total_fp = total_fn = pii_leaks = 0
    per_sample_rows: List[Dict[str, Any]] = []

    for r in bridge_out["results"]:
        gt = gt_by_id[r["sample_id"]]
        gt_skills = {s.strip().lower() for s in gt.get("ground_truth_skills", []) if s.strip()}
        pred_skills = {s.strip().lower() for s in r.get("extracted_skills", []) if s.strip()}
        forbidden = [t.strip().lower() for t in gt.get("forbidden_pii_terms", []) if t.strip()]

        tp = len(gt_skills & pred_skills)
        fp = len(pred_skills - gt_skills)
        fn = len(gt_skills - pred_skills)
        total_tp += tp
        total_fp += fp
        total_fn += fn

        leaked = [p for p in pred_skills if any(f_term in p for f_term in forbidden)]
        pii_leaks += len(leaked)

        s_prec = tp / (tp + fp) if (tp + fp) else 0.0
        s_rec = tp / (tp + fn) if (tp + fn) else 0.0
        s_f1 = 2 * s_prec * s_rec / (s_prec + s_rec) if (s_prec + s_rec) else 0.0

        per_sample_rows.append({
            "sample_id": r["sample_id"],
            "file_name": r["file_name"],
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(s_prec, 4),
            "recall": round(s_rec, 4),
            "f1_score": round(s_f1, 4),
            "pii_leaks": len(leaked),
        })

    precision = round(total_tp / (total_tp + total_fp), 4) if (total_tp + total_fp) else 0.0
    recall = round(total_tp / (total_tp + total_fn), 4) if (total_tp + total_fn) else 0.0
    f1 = round(2 * precision * recall / (precision + recall), 4) if (precision + recall) else 0.0
    unsupported_rate = round(total_fp / (total_tp + total_fp), 4) if (total_tp + total_fp) else 0.0

    chart_path = plot_metric_bars(
        ["Precision", "Recall", "F1-score", "Unsupported Skill Rate"],
        [precision, recall, f1, unsupported_rate],
        "Resume Skill Extraction Evaluation Metrics",
        "Score / Rate",
        VISUALIZATIONS_DIR / "skill_extraction_metrics_summary.png",
        color="#10b981",
    )

    metrics_payload = {
        "skill_extraction_precision": precision,
        "skill_extraction_recall": recall,
        "skill_extraction_f1_score": f1,
        "total_true_positives": total_tp,
        "total_false_positives": total_fp,
        "total_false_negatives": total_fn,
        "pii_leakage_count": pii_leaks,
        "unsupported_skill_rate": unsupported_rate,
    }
    report = build_standard_report(
        experiment_name="CareerBridge Resume Skill Extraction Evaluation",
        model_name="Deterministic Skill Catalog + Optional Gemini Verifier",
        model_version="resumeExtractionService.js",
        model_origin="Rule-Based Pipeline + Optional Pretrained LLM",
        dataset_name="CareerBridge_Resume_Skill_Extraction_Val",
        dataset_source="Manually annotated resumes in datasets/resume_extraction/files/",
        evaluated_samples=len(samples),
        status="EVALUATED",
        metrics=metrics_payload,
        configuration={"strict_grounding_check": True},
        limitations=["Non-catalog emerging skills require Gemini support or catalog addition."],
        visualizations=[chart_path],
    )
    summary_rows = [{"metric": k, "value": v} for k, v in metrics_payload.items()]
    save_experiment_outputs("skill_extraction", report, summary_rows, per_sample_rows)
    print(json.dumps(metrics_payload, indent=2))


if __name__ == "__main__":
    evaluate()
