"""
Leakage-Free Feature Engineering Module for CareerBridge Supervised ML Experiments.

Strictly enforces temporal and causal boundaries:
- Excludes all post-exam or algebraically defining fields (correct, incorrect, unanswered,
  attempted, percentage, skillBreakdown, warnings, terminationReason, gradedQuestions).
- Uses only pre-exam configuration and strictly causal historical lags (timestamps < current).
"""

from datetime import datetime
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd

LEAKY_COLUMNS = {
    "correct",
    "incorrect",
    "unanswered",
    "attempted",
    "percentage",
    "skillBreakdown",
    "warnings",
    "terminationReason",
    "gradedQuestions",
    "gradingDebugLog",
    "readinessPercent",
}

FEATURE_COLUMNS = [
    "num_skills",
    "total_questions",
    "hour_of_day",
    "day_of_week",
    "is_weekend",
    "prior_attempt_count",
    "prior_completed_count",
    "prior_terminated_count",
    "prior_avg_score",
    "prior_termination_rate",
    "has_python",
    "has_javascript",
    "has_sql_or_db",
    "has_react_or_frontend",
    "has_ml_or_ai",
]


def _extract_skill_names(raw_skills) -> List[str]:
    names = []
    for sk in (raw_skills or []):
        name = sk.get("name") if isinstance(sk, dict) else str(sk)
        if name:
            names.append(name.strip().lower())
    return names


def assert_no_leaky_features(columns: List[str]) -> None:
    overlap = set(columns) & LEAKY_COLUMNS
    if overlap:
        raise ValueError(f"Target leakage detected! Prohibited columns present in features: {sorted(overlap)}")


def build_causal_feature_dataframe(
    records: List[Dict],
    exclude_test_ids: bool = True,
) -> pd.DataFrame:
    """
    Constructs a strictly causal per-session feature table ordered by timestamp per user.
    Does NOT generate or fabricate targets; preserves raw outcomes only for downstream gate checks.
    """
    rows = []
    sorted_records = sorted(records, key=lambda r: str(r.get("date") or ""))
    user_history: Dict[str, List[Dict]] = {}

    for r in sorted_records:
        uid = str(r.get("userId") or "").strip().lower()
        if not uid:
            continue
        is_test_id = any(tok in uid for tok in ["test", "example.com", "verify", "student_001", "student@"])
        if exclude_test_ids and is_test_id:
            continue

        total_q = r.get("totalQuestions")
        if total_q is None or int(total_q or 0) <= 0:
            continue

        hist = user_history.get(uid, [])
        prior_attempt_count = len(hist)
        prior_comp = [h for h in hist if not h.get("isTerminated") and h.get("percentage") is not None]
        prior_term_count = sum(1 for h in hist if h.get("isTerminated"))
        prior_avg_score = float(np.mean([float(h["percentage"]) for h in prior_comp])) if prior_comp else 0.0
        prior_term_rate = float(prior_term_count / prior_attempt_count) if prior_attempt_count > 0 else 0.0

        dt_str = str(r.get("date") or "")
        try:
            dt = datetime.fromisoformat(dt_str.replace("Z", "+00:00"))
            hour = dt.hour
            dow = dt.weekday()
        except Exception:
            hour = 12
            dow = 0

        skill_names = _extract_skill_names(r.get("skills"))
        skill_blob = " | ".join(skill_names)

        rows.append({
            "record_id": r.get("id"),
            "user_group": uid,
            "num_skills": len(skill_names),
            "total_questions": int(total_q),
            "hour_of_day": hour,
            "day_of_week": dow,
            "is_weekend": int(dow >= 5),
            "prior_attempt_count": prior_attempt_count,
            "prior_completed_count": len(prior_comp),
            "prior_terminated_count": prior_term_count,
            "prior_avg_score": round(prior_avg_score, 4),
            "prior_termination_rate": round(prior_term_rate, 4),
            "has_python": int("python" in skill_blob),
            "has_javascript": int("javascript" in skill_blob or "typescript" in skill_blob),
            "has_sql_or_db": int(any(k in skill_blob for k in ["sql", "postgres", "mysql", "mongo", "database"])),
            "has_react_or_frontend": int(any(k in skill_blob for k in ["react", "html", "css", "angular", "vue"])),
            "has_ml_or_ai": int(any(k in skill_blob for k in ["machine learning", "artificial intelligence", "deep learning", "scikit", "tensorflow", "pytorch"])),
            "observed_is_terminated": int(bool(r.get("isTerminated"))),
            "observed_percentage": float(r["percentage"]) if r.get("percentage") is not None else np.nan,
        })

        user_history.setdefault(uid, []).append(r)

    df = pd.DataFrame(rows)
    if not df.empty:
        assert_no_leaky_features([c for c in FEATURE_COLUMNS if c in df.columns])
    return df


def load_external_labelled_csv(
    csv_path: str,
    target_column: str,
    group_column: str,
    feature_columns: List[str],
) -> Tuple[pd.DataFrame, pd.Series, pd.Series]:
    """Loads an externally collected, verified labelled dataset with group IDs for leakage-free GroupKFold."""
    assert_no_leaky_features(feature_columns)
    df = pd.read_csv(csv_path)
    df = df.dropna(subset=[target_column, group_column] + feature_columns).copy()
    return df[feature_columns], df[target_column], df[group_column]
