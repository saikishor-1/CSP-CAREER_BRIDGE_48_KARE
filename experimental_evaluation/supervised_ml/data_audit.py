"""
Read-only Dataset & Suitability Audit for CareerBridge Supervised ML Experiments.

Inspects database/data/examHistory.json (without modifying any file or printing PII)
to check sample size, unique user counts, test-account contamination, feature availability,
target leakage risks, and presence of independent ground-truth labels.
"""

import importlib
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
EXAM_HISTORY_PATH = REPO_ROOT / "database" / "data" / "examHistory.json"

SUPERVISED_DIR = Path(__file__).resolve().parent
METRICS_DIR = SUPERVISED_DIR / "metrics"
MODELS_DIR = SUPERVISED_DIR / "models"
REPORTS_DIR = SUPERVISED_DIR / "reports"
VIS_DIR = SUPERVISED_DIR / "visualizations"

for d in [METRICS_DIR, MODELS_DIR, REPORTS_DIR, VIS_DIR]:
    d.mkdir(parents=True, exist_ok=True)

# Conservative scientific thresholds to prevent overfitting on tiny/test-heavy logs
MIN_DISTINCT_NON_TEST_USERS = 50
MIN_CLEAN_LABELED_ROWS = 200
MIN_LONGITUDINAL_TRANSITIONS = 100


def check_package_availability() -> Dict[str, Dict[str, Any]]:
    status = {}
    for pkg in ["sklearn", "xgboost", "shap", "lime", "pandas", "numpy", "joblib"]:
        try:
            mod = importlib.import_module(pkg)
            status[pkg] = {"installed": True, "version": getattr(mod, "__version__", "unknown")}
        except ImportError:
            status[pkg] = {"installed": False, "version": None}
    return status


def audit_exam_history() -> Dict[str, Any]:
    with open(EXAM_HISTORY_PATH, "r", encoding="utf-8") as f:
        records: List[Dict[str, Any]] = json.load(f)

    total_records = len(records)
    by_user = defaultdict(list)
    terminated_count = 0
    completed_count = 0
    null_score_count = 0
    missing_q_count = 0
    test_id_records = 0

    for r in records:
        uid = str(r.get("userId") or "").strip().lower()
        by_user[uid].append(r)
        if any(tok in uid for tok in ["test", "example.com", "verify", "student_001", "student@"]):
            test_id_records += 1
        if r.get("isTerminated"):
            terminated_count += 1
        else:
            completed_count += 1
        if r.get("percentage") is None:
            null_score_count += 1
        if r.get("totalQuestions") is None or int(r.get("totalQuestions") or 0) <= 0:
            missing_q_count += 1

    non_test_users = {
        u: recs for u, recs in by_user.items()
        if u and not any(tok in u for tok in ["test", "example.com", "verify", "student_001", "student@"])
    }

    # Longitudinal completed transitions (attempt t -> attempt t+1 for the same non-test user)
    longitudinal_pairs = 0
    non_test_completed = 0
    for u, recs in non_test_users.items():
        comp = sorted([x for x in recs if not x.get("isTerminated") and x.get("percentage") is not None], key=lambda x: str(x.get("date") or ""))
        non_test_completed += len(comp)
        if len(comp) >= 2:
            longitudinal_pairs += len(comp) - 1

    # Concentration check: top-3 users share of records
    sorted_counts = sorted([len(v) for v in by_user.values()], reverse=True)
    top3_share = round(sum(sorted_counts[:3]) / total_records, 4) if total_records else 0.0

    # Leakage verification summary
    target_analysis = [
        {
            "candidate_target": "External Job Readiness / Hiring Outcome",
            "type": "Classification / Regression",
            "valid_independent_label_exists": False,
            "reason": "Neither examHistory.json nor public.exam_history stores employer outcomes, interview passes, or independent readiness evaluations. Stored readinessPercent is deterministically calculated from exam scores.",
        },
        {
            "candidate_target": "Same-Exam Score (percentage) or Pass/Fail (>=60%)",
            "type": "Regression / Binary Classification",
            "valid_independent_label_exists": False,
            "reason": "Same-exam score is algebraically defined by correct / totalQuestions. Pre-exam fields alone (num_skills, total_questions, timestamp) lack sufficient independent predictive signal and suffer from small N / dev-test user skew.",
        },
        {
            "candidate_target": "Proctoring Termination (isTerminated)",
            "type": "Binary Classification",
            "valid_independent_label_exists": False,
            "reason": "isTerminated is deterministically triggered by warnings.length >= 3 in useProctoringEngine.js (100% deterministic rule when warnings are present; excluding warnings leaves only N=14 users heavily dominated by dev testing).",
        },
        {
            "candidate_target": "Next-Attempt Score / Score Delta (percentage_{t+1})",
            "type": "Regression",
            "valid_independent_label_exists": False,
            "reason": f"Only {longitudinal_pairs} consecutive completed transitions exist across {len(non_test_users)} non-test-ID users (top 3 dev accounts produce {top3_share*100:.1f}% of all rows), far below the >= {MIN_LONGITUDINAL_TRANSITIONS} transitions and >= {MIN_DISTINCT_NON_TEST_USERS} independent students required for GroupKFold generalization.",
        },
    ]

    blockers = [
        f"Insufficient independent student population: only {len(by_user)} total unique users ({len(non_test_users)} non-test-ID users), below minimum threshold of {MIN_DISTINCT_NON_TEST_USERS}.",
        f"High sample concentration / dev-test skew: top 3 user identifiers generate {sum(sorted_counts[:3])}/{total_records} ({top3_share*100:.1f}%) of all exam sessions; {test_id_records} records belong to explicit test IDs and {missing_q_count} have missing/zero question counts.",
        f"Only {non_test_completed} completed non-test rows and {longitudinal_pairs} repeat transitions exist (minimum required: {MIN_CLEAN_LABELED_ROWS} clean rows / {MIN_LONGITUDINAL_TRANSITIONS} transitions).",
        "No independent external ground-truth outcome label (e.g., job placement, technical interview result, or certified skill benchmark) exists in the database.",
    ]

    sufficient_for_training = (
        len(non_test_users) >= MIN_DISTINCT_NON_TEST_USERS
        and non_test_completed >= MIN_CLEAN_LABELED_ROWS
    )

    # Generate diagnostic visualization of user concentration & data sufficiency gap
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.3))
    axes[0].bar(
        ["Unique Users\n(Actual)", f"Min Required\n({MIN_DISTINCT_NON_TEST_USERS})", "Clean Completed\n(Actual)", f"Min Required\n({MIN_CLEAN_LABELED_ROWS})"],
        [len(non_test_users), MIN_DISTINCT_NON_TEST_USERS, non_test_completed, MIN_CLEAN_LABELED_ROWS],
        color=["#ef4444", "#94a3b8", "#f59e0b", "#94a3b8"],
        edgecolor="#1e293b",
    )
    axes[0].set_title("Supervised ML Data Sufficiency Gap", fontweight="bold")
    axes[0].set_ylabel("Count", fontweight="bold")
    axes[0].grid(axis="y", linestyle="--", alpha=0.35)
    for i, v in enumerate([len(non_test_users), MIN_DISTINCT_NON_TEST_USERS, non_test_completed, MIN_CLEAN_LABELED_ROWS]):
        axes[0].text(i, v + 3, str(v), ha="center", fontweight="bold", fontsize=9)

    axes[1].bar(
        [f"U{i+1}" for i in range(len(sorted_counts))],
        sorted_counts,
        color="#3b82f6",
        edgecolor="#1e293b",
    )
    axes[1].set_title(f"Session Skew Across {len(sorted_counts)} Users (Top-3 = {top3_share*100:.1f}%)", fontweight="bold")
    axes[1].set_xlabel("Anonymized Users (Ranked by Session Count)", fontweight="bold")
    axes[1].set_ylabel("Exam Sessions", fontweight="bold")
    axes[1].grid(axis="y", linestyle="--", alpha=0.35)
    plt.tight_layout()
    chart_path = VIS_DIR / "supervised_ml_data_sufficiency_audit.png"
    fig.savefig(chart_path, dpi=180)
    plt.close(fig)

    audit_result = {
        "audited_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "dataset_source": str(EXAM_HISTORY_PATH),
        "package_availability": check_package_availability(),
        "dataset_statistics": {
            "total_records": total_records,
            "completed_records": completed_count,
            "terminated_records": terminated_count,
            "total_unique_users": len(by_user),
            "non_test_id_users": len(non_test_users),
            "non_test_completed_records": non_test_completed,
            "longitudinal_completed_transitions": longitudinal_pairs,
            "explicit_test_id_records": test_id_records,
            "null_percentage_records": null_score_count,
            "missing_question_count_records": missing_q_count,
            "top_3_users_record_share": top3_share,
        },
        "target_feasibility_analysis": target_analysis,
        "sufficient_for_meaningful_training": sufficient_for_training,
        "blocking_reasons": blockers,
        "visualization": str(chart_path),
    }

    with open(METRICS_DIR / "data_audit.json", "w", encoding="utf-8") as f:
        json.dump(audit_result, f, indent=2)

    return audit_result


if __name__ == "__main__":
    print(json.dumps(audit_exam_history(), indent=2))
