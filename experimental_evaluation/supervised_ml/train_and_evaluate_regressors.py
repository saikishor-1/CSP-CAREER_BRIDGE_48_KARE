"""
Independent Regression Experiments:
1. Linear Regression (StandardScaler + OLS LinearRegression)
2. Voting Regressor (LinearRegression + Ridge + RandomForestRegressor)
3. DummyRegressor Baseline

Enforces user-grouped train/test splitting and ONLY trains/evaluates when valid
labelled data passes the sufficiency gate. Never fabricates metrics.
"""

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor, VotingRegressor
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from feature_engineering import FEATURE_COLUMNS, load_external_labelled_csv

SUPERVISED_DIR = Path(__file__).resolve().parent
METRICS_DIR = SUPERVISED_DIR / "metrics"
MODELS_DIR = SUPERVISED_DIR / "models"


def build_regressor_candidates(random_state: int = 42) -> Dict[str, Any]:
    lin_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("regressor", LinearRegression()),
    ])
    voting = VotingRegressor(
        estimators=[
            ("linear", Pipeline([("scaler", StandardScaler()), ("lr", LinearRegression())])),
            ("ridge", Pipeline([("scaler", StandardScaler()), ("ridge", Ridge(alpha=1.0))])),
            ("rf", RandomForestRegressor(n_estimators=150, max_depth=8, min_samples_leaf=3, random_state=random_state, n_jobs=-1)),
        ]
    )
    return {
        "dummy_baseline": DummyRegressor(strategy="mean"),
        "linear_regression": lin_pipe,
        "voting_regressor": voting,
    }


def run_regression_experiments(
    data_audit: Dict[str, Any],
    external_csv: Optional[str] = None,
    target_col: str = "target_score",
    group_col: str = "user_id",
    feature_cols: Optional[List[str]] = None,
) -> Dict[str, Any]:
    sufficient = bool(data_audit.get("sufficient_for_meaningful_training")) or bool(external_csv)

    if not sufficient:
        empty_metrics = {
            "mae": "NOT EVALUATED",
            "mse": "NOT EVALUATED",
            "rmse": "NOT EVALUATED",
            "r2_score": "NOT EVALUATED",
        }
        result = {
            "task": "supervised_regression",
            "models": {
                "linear_regression": {
                    "implementation_status": "IMPLEMENTED",
                    "training_status": "NOT TRAINED",
                    "evaluation_status": "NOT EVALUATED",
                    "reason": "Blocked by data sufficiency gate: no independent continuous ground-truth target and insufficient non-test student sample size.",
                    "metrics": empty_metrics,
                    "artifact_path": None,
                },
                "voting_regressor": {
                    "implementation_status": "IMPLEMENTED",
                    "training_status": "NOT TRAINED",
                    "evaluation_status": "NOT EVALUATED",
                    "reason": "Blocked by data sufficiency gate: no independent continuous ground-truth target and insufficient non-test student sample size.",
                    "metrics": empty_metrics,
                    "artifact_path": None,
                },
            },
        }
        with open(METRICS_DIR / "regression_experiments.json", "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2)
        return result

    cols = feature_cols or FEATURE_COLUMNS
    X, y, groups = load_external_labelled_csv(external_csv, target_col, group_col, cols)
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups=groups))

    X_train, X_test = X.iloc[train_idx], X.iloc[test_idx]
    y_train, y_test = y.iloc[train_idx], y.iloc[test_idx]

    candidates = build_regressor_candidates()
    model_results: Dict[str, Any] = {}

    for name, reg in candidates.items():
        reg.fit(X_train, y_train)
        preds = reg.predict(X_test)
        mae = float(mean_absolute_error(y_test, preds))
        mse = float(mean_squared_error(y_test, preds))
        rmse = float(np.sqrt(mse))
        r2 = float(r2_score(y_test, preds))

        artifact_path = MODELS_DIR / f"{name}.joblib"
        joblib.dump({"model": reg, "feature_columns": cols}, artifact_path)

        model_results[name] = {
            "implementation_status": "IMPLEMENTED",
            "training_status": "TRAINED",
            "evaluation_status": "EVALUATED",
            "train_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "metrics": {
                "mae": round(mae, 4),
                "mse": round(mse, 4),
                "rmse": round(rmse, 4),
                "r2_score": round(r2, 4),
            },
            "artifact_path": str(artifact_path),
        }

    result = {"task": "supervised_regression", "models": model_results}
    with open(METRICS_DIR / "regression_experiments.json", "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
    return result
