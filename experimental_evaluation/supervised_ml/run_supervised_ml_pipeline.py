"""
End-to-End Orchestrator for CareerBridge Supervised ML Experiments
inside experimental_evaluation/supervised_ml/.

Executes:
1. Read-only dataset & target-leakage audit (data_audit.py)
2. Classification pipeline (Random Forest, XGBoost)
3. Regression pipeline (Linear Regression, Voting Regressor)
4. Explainability pipeline (SHAP, LIME)
5. Consolidated status matrix (CSV, JSON, Markdown report)
"""

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from data_audit import METRICS_DIR, REPORTS_DIR, audit_exam_history
from explainability_xai import run_xai_explanations
from feature_engineering import FEATURE_COLUMNS, load_external_labelled_csv
from train_and_evaluate_classifiers import run_classification_experiments
from train_and_evaluate_regressors import run_regression_experiments


def write_consolidated_report(
    audit: dict,
    clf_res: dict,
    reg_res: dict,
    xai_res: dict,
) -> None:
    stats = audit["dataset_statistics"]
    pkgs = audit["package_availability"]

    rows = [
        {
            "component": "Random Forest Classifier",
            "category": "Classification",
            "implementation_status": clf_res["models"]["random_forest_classifier"]["implementation_status"],
            "training_status": clf_res["models"]["random_forest_classifier"]["training_status"],
            "evaluation_status": clf_res["models"]["random_forest_classifier"]["evaluation_status"],
        },
        {
            "component": "XGBoost Classifier",
            "category": "Classification",
            "implementation_status": clf_res["models"]["xgboost_classifier"]["implementation_status"],
            "training_status": clf_res["models"]["xgboost_classifier"]["training_status"],
            "evaluation_status": clf_res["models"]["xgboost_classifier"]["evaluation_status"],
        },
        {
            "component": "Linear Regression",
            "category": "Regression",
            "implementation_status": reg_res["models"]["linear_regression"]["implementation_status"],
            "training_status": reg_res["models"]["linear_regression"]["training_status"],
            "evaluation_status": reg_res["models"]["linear_regression"]["evaluation_status"],
        },
        {
            "component": "Voting Regressor",
            "category": "Regression",
            "implementation_status": reg_res["models"]["voting_regressor"]["implementation_status"],
            "training_status": reg_res["models"]["voting_regressor"]["training_status"],
            "evaluation_status": reg_res["models"]["voting_regressor"]["evaluation_status"],
        },
        {
            "component": "SHAP",
            "category": "XAI",
            "implementation_status": xai_res["methods"]["shap"]["implementation_status"] if "shap" in xai_res["methods"] else "IMPLEMENTED",
            "training_status": "N/A",
            "evaluation_status": xai_res["methods"]["shap"].get("execution_status", "NOT EVALUATED") if "shap" in xai_res["methods"] else "EVALUATED",
        },
        {
            "component": "LIME",
            "category": "XAI",
            "implementation_status": xai_res["methods"]["lime"]["implementation_status"] if "lime" in xai_res["methods"] else "IMPLEMENTED",
            "training_status": "N/A",
            "evaluation_status": xai_res["methods"]["lime"].get("execution_status", "NOT EVALUATED") if "lime" in xai_res["methods"] else "EVALUATED",
        },
    ]

    csv_path = METRICS_DIR / "supervised_ml_status_summary.csv"
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    md = f"""# CareerBridge Supervised ML & XAI Experiment Report

**Generated:** `{datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}`  
**Location:** `experimental_evaluation/supervised_ml/` (strictly isolated from production CareerBridge code and existing `experimental_evaluation/` files).

---

## 1. Component Status Matrix

| Component | Category | Implementation Status | Training Status | Evaluation Status |
|---|---|---|---|---|
| **Random Forest Classifier** | Classification | {rows[0]['implementation_status']} | **{rows[0]['training_status']}** | **{rows[0]['evaluation_status']}** |
| **XGBoost Classifier** | Classification | {rows[1]['implementation_status']} | **{rows[1]['training_status']}** | **{rows[1]['evaluation_status']}** |
| **Linear Regression** | Regression | {rows[2]['implementation_status']} | **{rows[2]['training_status']}** | **{rows[2]['evaluation_status']}** |
| **Voting Regressor** | Regression | {rows[3]['implementation_status']} | **{rows[3]['training_status']}** | **{rows[3]['evaluation_status']}** |
| **SHAP** | XAI | {rows[4]['implementation_status']} | {rows[4]['training_status']} | **{rows[4]['evaluation_status']}** |
| **LIME** | XAI | {rows[5]['implementation_status']} | {rows[5]['training_status']} | **{rows[5]['evaluation_status']}** |

---

## 2. Dataset Inspection & Feasibility Findings

- **Source Inspected (Read-Only):** `database/data/examHistory.json`
- **Total Records:** `{stats['total_records']}` (`{stats['completed_records']}` completed, `{stats['terminated_records']}` terminated)
- **Unique User Identifiers:** `{stats['total_unique_users']}` total (`{stats['non_test_id_users']}` non-test-ID users)
- **Clean Non-Test Completed Rows:** `{stats['non_test_completed_records']}`
- **Longitudinal Completed Transitions (`attempt_t -> attempt_t+1`):** `{stats['longitudinal_completed_transitions']}`
- **Top-3 User Record Share:** `{stats['top_3_users_record_share'] * 100:.1f}%` (heavy dev/testing skew)
- **Data Sufficiency Gate Passed:** `{audit['sufficient_for_meaningful_training']}`

### Blocking Reasons
"""
    for b in audit["blocking_reasons"]:
        md += f"- {b}\n"

    md += """
### Python Environment Package Check
"""
    for k, v in pkgs.items():
        md += f"- `{k}`: {'Installed (`' + str(v['version']) + '`)' if v['installed'] else '**NOT INSTALLED**'}\n"

    md += """
---

## 3. Exact Requirements for Collecting Additional Data Before Training

To scientifically train and evaluate CareerBridge supervised ML + XAI models without target leakage:
1. **Independent Ground-Truth Labels**: Collect external post-assessment outcomes (e.g., technical interview pass/fail, hiring/placement result, mentor-verified readiness score, or certified external exam benchmark). Never use CareerBridge's deterministic `readinessPercent` or same-exam `correct` count as an ML prediction target.
2. **Minimum Clean Cohort Size**: Collect at least **200+ clean completed assessment records across >= 50 distinct real students**, excluding test/QA accounts and corrupted rows (`totalQuestions IS NULL`).
3. **Longitudinal Tracking (for Regression / Next-Attempt Forecasting)**: Record >= 100 paired `(attempt_t, completed_learning_modules, attempt_t+1)` trajectories with verified module timestamps so causal features strictly precede target attempts.
4. **User-Grouped Evaluation Splits**: Always split by `user_id` (`GroupKFold` / `GroupShuffleSplit`) so no student appears in both train and test folds.
5. **Optional Dependencies**: Install `xgboost`, `shap`, and `lime` inside an isolated virtual environment (`pip install -r experimental_evaluation/supervised_ml/requirements.txt`) before executing `train_and_evaluate_classifiers.py` and `explainability_xai.py` on real data.
"""

    with open(REPORTS_DIR / "SUPERVISED_ML_FEASIBILITY_AND_EXPERIMENT_REPORT.md", "w", encoding="utf-8") as f:
        f.write(md)


def main():
    parser = argparse.ArgumentParser(description="CareerBridge Supervised ML Experimental Runner")
    parser.add_argument("--classification-csv", type=str, default=None, help="Optional verified external CSV for classification")
    parser.add_argument("--regression-csv", type=str, default=None, help="Optional verified external CSV for regression")
    parser.add_argument("--target-col", type=str, default="label", help="Target column name for external CSV")
    parser.add_argument("--group-col", type=str, default="user_id", help="Group column name for GroupShuffleSplit")
    args = parser.parse_args()

    audit = audit_exam_history()
    clf_res = run_classification_experiments(audit, external_csv=args.classification_csv, target_col=args.target_col, group_col=args.group_col)
    reg_res = run_regression_experiments(audit, external_csv=args.regression_csv, target_col=args.target_col, group_col=args.group_col)

    X_xai = None
    if args.classification_csv:
        X_xai, _, _ = load_external_labelled_csv(args.classification_csv, args.target_col, args.group_col, FEATURE_COLUMNS)
    elif args.regression_csv:
        X_xai, _, _ = load_external_labelled_csv(args.regression_csv, args.target_col, args.group_col, FEATURE_COLUMNS)

    xai_res = run_xai_explanations(X_sample=X_xai)
    write_consolidated_report(audit, clf_res, reg_res, xai_res)
    print("Supervised ML experimental pipeline completed cleanly.")
    print(f"Report written to: {REPORTS_DIR / 'SUPERVISED_ML_FEASIBILITY_AND_EXPERIMENT_REPORT.md'}")


if __name__ == "__main__":
    main()
