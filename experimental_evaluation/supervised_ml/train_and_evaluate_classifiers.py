"""
Independent Classification Experiments:
1. Random Forest Classifier (scikit-learn)
2. XGBoost Classifier (xgboost)
3. DummyClassifier Baseline

Enforces user-grouped splitting (GroupShuffleSplit / GroupKFold) and ONLY trains/evaluates
when valid labelled data passes the sufficiency gate. Never fabricates metrics.
"""

import importlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupShuffleSplit

from feature_engineering import FEATURE_COLUMNS, load_external_labelled_csv

SUPERVISED_DIR = Path(__file__).resolve().parent
METRICS_DIR = SUPERVISED_DIR / "metrics"
MODELS_DIR = SUPERVISED_DIR / "models"


def _has_xgboost() -> bool:
    try:
        importlib.import_module("xgboost")
        return True
    except ImportError:
        return False


def build_classifier_candidates(random_state: int = 42) -> Dict[str, Any]:
    candidates: Dict[str, Any] = {
        "dummy_baseline": DummyClassifier(strategy="most_frequent"),
        "random_forest_classifier": RandomForestClassifier(
            n_estimators=200,
            max_depth=8,
            min_samples_leaf=3,
            class_weight="balanced",
            random_state=random_state,
            n_jobs=-1,
        ),
    }
    if _has_xgboost():
        from xgboost import XGBClassifier
        candidates["xgboost_classifier"] = XGBClassifier(
            n_estimators=200,
            max_depth=5,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            eval_metric="logloss",
            random_state=random_state,
        )
    return candidates


def run_classification_experiments(
    data_audit: Dict[str, Any],
    external_csv: Optional[str] = None,
    target_col: str = "label",
    group_col: str = "user_id",
    feature_cols: Optional[List[str]] = None,
) -> Dict[str, Any]:
    xgb_installed = _has_xgboost()
    sufficient = bool(data_audit.get("sufficient_for_meaningful_training")) or bool(external_csv)

    if not sufficient:
        result = {
            "task": "supervised_classification",
            "models": {
                "random_forest_classifier": {
                    "implementation_status": "IMPLEMENTED",
                    "training_status": "NOT TRAINED",
                    "evaluation_status": "NOT EVALUATED",
                    "reason": "Blocked by data sufficiency gate: CareerBridge exam_history has insufficient independent labelled users/samples and no external ground-truth classification target.",
                    "metrics": {
                        "accuracy": "NOT EVALUATED",
                        "precision": "NOT EVALUATED",
                        "recall": "NOT EVALUATED",
                        "f1_score": "NOT EVALUATED",
                        "roc_auc": "NOT EVALUATED",
                        "confusion_matrix": "NOT EVALUATED",
                    },
                    "artifact_path": None,
                },
                "xgboost_classifier": {
                    "implementation_status": "IMPLEMENTED (dependency missing: xgboost not installed)" if not xgb_installed else "IMPLEMENTED",
                    "training_status": "NOT TRAINED",
                    "evaluation_status": "NOT EVALUATED",
                    "reason": (
                        "Blocked by missing `xgboost` package in Python environment AND insufficient labelled data."
                        if not xgb_installed
                        else "Blocked by data sufficiency gate."
                    ),
                    "metrics": {
                        "accuracy": "NOT EVALUATED",
                        "precision": "NOT EVALUATED",
                        "recall": "NOT EVALUATED",
                        "f1_score": "NOT EVALUATED",
                        "roc_auc": "NOT EVALUATED",
                        "confusion_matrix": "NOT EVALUATED",
                    },
                    "artifact_path": None,
                },
            },
        }
        with open(METRICS_DIR / "classification_experiments.json", "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2)
        return result

    # Real training & evaluation path when a verified external labelled dataset is supplied
    cols = feature_cols or FEATURE_COLUMNS
    X, y, groups = load_external_labelled_csv(external_csv, target_col, group_col, cols)
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups=groups))

    X_train, X_test = X.iloc[train_idx], X.iloc[test_idx]
    y_train, y_test = y.iloc[train_idx], y.iloc[test_idx]

    candidates = build_classifier_candidates()
    model_results: Dict[str, Any] = {}

    for name, clf in candidates.items():
        clf.fit(X_train, y_train)
        preds = clf.predict(X_test)
        probs = clf.predict_proba(X_test)[:, 1] if hasattr(clf, "predict_proba") and len(np.unique(y_test)) == 2 else None

        artifact_path = MODELS_DIR / f"{name}.joblib"
        joblib.dump({"model": clf, "feature_columns": cols}, artifact_path)

        model_results[name] = {
            "implementation_status": "IMPLEMENTED",
            "training_status": "TRAINED",
            "evaluation_status": "EVALUATED",
            "train_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "metrics": {
                "accuracy": round(float(accuracy_score(y_test, preds)), 4),
                "precision": round(float(precision_score(y_test, preds, average="weighted", zero_division=0)), 4),
                "recall": round(float(recall_score(y_test, preds, average="weighted", zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_test, preds, average="weighted", zero_division=0)), 4),
                "roc_auc": round(float(roc_auc_score(y_test, probs)), 4) if probs is not None else "N/A",
                "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
            },
            "artifact_path": str(artifact_path),
        }

    if not xgb_installed:
        model_results["xgboost_classifier"] = {
            "implementation_status": "IMPLEMENTED (dependency missing: xgboost not installed)",
            "training_status": "NOT TRAINED",
            "evaluation_status": "NOT EVALUATED",
            "metrics": {"accuracy": "NOT EVALUATED"},
            "artifact_path": None,
        }

    result = {"task": "supervised_classification", "models": model_results}
    with open(METRICS_DIR / "classification_experiments.json", "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
    return result
