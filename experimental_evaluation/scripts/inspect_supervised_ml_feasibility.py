"""
Read-only Supervised ML Data Suitability Inspection (Section 9).

Inspects CareerBridge's stored exam_history records to determine whether training
candidate supervised ML algorithms (Random Forest, XGBoost, Linear Regression,
Voting Regression + SHAP/LIME) is scientifically valid without target leakage.

Reads database/data/examHistory.json read-only (aggregates only; emits zero PII).
"""

import json
from collections import Counter
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from reporting_utils import (
    VISUALIZATIONS_DIR,
    build_standard_report,
    save_experiment_outputs,
)

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
EXAM_HISTORY_PATH = REPO_ROOT / "database" / "data" / "examHistory.json"


def inspect():
    with open(EXAM_HISTORY_PATH, "r", encoding="utf-8") as f:
        records = json.load(f)

    total = len(records)
    terminated = sum(1 for r in records if r.get("isTerminated"))
    completed = total - terminated

    # Inspect anonymized identity patterns (test vs non-test heuristics, never output raw emails)
    test_like = 0
    unique_users = set()
    skill_counts = Counter()
    completed_pcts = []
    q_counts = []

    for r in records:
        uid = str(r.get("userId", "")).lower().strip()
        if uid:
            unique_users.add(uid)
            if any(tok in uid for tok in ["test", "example.com", "verify", "student_001"]):
                test_like += 1
        for sk in (r.get("skills") or []):
            name = sk.get("name") if isinstance(sk, dict) else str(sk)
            if name:
                skill_counts[name] += 1
        q_counts.append(int(r.get("totalQuestions") or 0))
        if not r.get("isTerminated") and r.get("percentage") is not None:
            completed_pcts.append(float(r["percentage"]))

    # Plot score & termination audit chart
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.4))
    axes[0].bar(["Completed", "Terminated"], [completed, terminated], color=["#10b981", "#ef4444"], edgecolor="#1e293b")
    axes[0].set_title("Exam History Session Breakdown (N=96)", fontweight="bold")
    axes[0].set_ylabel("Session Count", fontweight="bold")
    axes[0].grid(axis="y", linestyle="--", alpha=0.35)
    for i, val in enumerate([completed, terminated]):
        axes[0].text(i, val + 1, str(val), ha="center", fontweight="bold")

    if completed_pcts:
        axes[1].hist(completed_pcts, bins=10, range=(0, 100), color="#3b82f6", edgecolor="#1e293b")
    axes[1].set_title("Completed Assessment Scores Distribution", fontweight="bold")
    axes[1].set_xlabel("Score (%)", fontweight="bold")
    axes[1].set_ylabel("Frequency", fontweight="bold")
    axes[1].grid(axis="y", linestyle="--", alpha=0.35)
    plt.tight_layout()
    chart_path = VISUALIZATIONS_DIR / "exam_history_data_suitability.png"
    fig.savefig(chart_path, dpi=180)
    plt.close(fig)

    findings = {
        "total_records": total,
        "completed_records": completed,
        "terminated_records": terminated,
        "unique_user_identifiers": len(unique_users),
        "test_or_automation_records": test_like,
        "distinct_skills_tested": len(skill_counts),
        "mean_completed_score_pct": round(float(np.mean(completed_pcts)), 2) if completed_pcts else 0.0,
        "independent_external_target_exists": False,
        "supervised_ml_feasible": False,
        "verdict": "NOT FEASIBLE / NOT EVALUATED",
    }

    report = build_standard_report(
        experiment_name="Supervised ML Feasibility Audit (RF, XGBoost, Linear/Voting Regression + XAI)",
        model_name="None Trained (Feasibility & Leakage Audit Only)",
        model_version="N/A",
        model_origin="Not Implemented",
        dataset_name="database/data/examHistory.json (Read-Only Aggregate Audit)",
        dataset_source="Existing CareerBridge exam history JSON store",
        evaluated_samples=total,
        status="NOT EVALUATED",
        metrics={
            "random_forest": "NOT EVALUATED",
            "xgboost": "NOT EVALUATED",
            "linear_regression": "NOT EVALUATED",
            "voting_regression": "NOT EVALUATED",
            "shap_and_lime_xai": "NOT EVALUATED",
            "data_suitability_audit": findings,
        },
        configuration={"audit_mode": "read_only_aggregate_inspection"},
        limitations=[
            "No independent ground-truth label exists (e.g., verified hiring outcome, supervisor rating, or post-training job readiness assessment).",
            "Predicting CareerBridge's own formulaic readinessPercent from exam_history skill percentages would constitute 100% deterministic target leakage rather than genuine ML generalization.",
            f"Of {total} stored exam records, {terminated} ({round(terminated/total*100,1)}%) are terminated sessions and {test_like} come from test/automation identifiers, leaving too few clean longitudinal student samples for robust train/val/test generalization.",
        ],
        visualizations=[str(chart_path)],
        notes="Supervised ML models and SHAP/LIME remain unimplemented until an independent labelled outcome dataset is collected.",
    )

    summary_rows = [{"metric": k, "value": v} for k, v in findings.items()]
    save_experiment_outputs("supervised_ml_feasibility", report, summary_rows, None)
    print(json.dumps(findings, indent=2))


if __name__ == "__main__":
    inspect()
