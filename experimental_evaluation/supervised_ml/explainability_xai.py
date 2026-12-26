"""
Explainable AI (SHAP & LIME) Module for Compatible Trained Supervised Models.

Provides global & local attribution workflows (`shap` TreeExplainer / LinearExplainer
and `lime` LimeTabularExplainer). Executes ONLY when:
1) `shap` / `lime` packages are installed, AND
2) A genuine trained model artifact (`models/*.joblib`) exists from valid labelled data.
"""

import importlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

SUPERVISED_DIR = Path(__file__).resolve().parent
METRICS_DIR = SUPERVISED_DIR / "metrics"
MODELS_DIR = SUPERVISED_DIR / "models"
VIS_DIR = SUPERVISED_DIR / "visualizations"


def _pkg_available(name: str) -> bool:
    try:
        importlib.import_module(name)
        return True
    except ImportError:
        return False


def run_xai_explanations(
    X_sample: Optional[pd.DataFrame] = None,
    mode: str = "classification",
) -> Dict[str, Any]:
    shap_ok = _pkg_available("shap")
    lime_ok = _pkg_available("lime")
    trained_artifacts = sorted(MODELS_DIR.glob("*.joblib"))

    if not trained_artifacts or X_sample is None or X_sample.empty:
        result = {
            "task": "explainable_ai",
            "methods": {
                "shap": {
                    "implementation_status": "IMPLEMENTED (dependency missing: shap not installed)" if not shap_ok else "IMPLEMENTED",
                    "execution_status": "NOT EVALUATED",
                    "reason": (
                        "Cannot execute SHAP: `shap` package is not installed AND zero trained model artifacts exist (data sufficiency gate blocked training)."
                        if not shap_ok
                        else "Zero trained model artifacts exist to explain."
                    ),
                    "global_feature_importance": "NOT EVALUATED",
                },
                "lime": {
                    "implementation_status": "IMPLEMENTED (dependency missing: lime not installed)" if not lime_ok else "IMPLEMENTED",
                    "execution_status": "NOT EVALUATED",
                    "reason": (
                        "Cannot execute LIME: `lime` package is not installed AND zero trained model artifacts exist (data sufficiency gate blocked training)."
                        if not lime_ok
                        else "Zero trained model artifacts exist to explain."
                    ),
                    "sample_local_explanation": "NOT EVALUATED",
                },
            },
        }
        with open(METRICS_DIR / "xai_experiments.json", "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2)
        return result

    explanations: Dict[str, Any] = {"shap": {}, "lime": {}}
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    for art in trained_artifacts:
        bundle = joblib.load(art)
        model = bundle["model"]
        feat_cols: List[str] = bundle["feature_columns"]
        model_key = art.stem
        X_sub = X_sample[feat_cols].iloc[:100]

        if shap_ok:
            import shap
            if "random_forest" in model_key or "xgboost" in model_key:
                explainer = shap.TreeExplainer(model)
                shap_vals = explainer.shap_values(X_sub)
            else:
                explainer = shap.Explainer(model.predict, X_sub)
                shap_vals = explainer(X_sub).values

            vals_arr = np.array(shap_vals)
            if vals_arr.ndim == 3:
                vals_arr = vals_arr[:, :, 1]
            mean_abs = np.mean(np.abs(vals_arr), axis=0)
            ranked = sorted(zip(feat_cols, mean_abs.tolist()), key=lambda x: x[1], reverse=True)
            explanations["shap"][model_key] = {
                "status": "EVALUATED",
                "top_features_mean_abs_shap": [{"feature": f, "mean_abs_shap": round(v, 5)} for f, v in ranked[:10]],
            }
            fig, ax = plt.subplots(figsize=(7, 4.5))
            ax.barh([f for f, _ in ranked[:10]][::-1], [v for _, v in ranked[:10]][::-1], color="#2563eb")
            ax.set_title(f"SHAP Global Importance - {model_key}", fontweight="bold")
            ax.set_xlabel("Mean |SHAP value|")
            plt.tight_layout()
            fig.savefig(VIS_DIR / f"shap_{model_key}.png", dpi=180)
            plt.close(fig)

        if lime_ok:
            from lime.lime_tabular import LimeTabularExplainer
            lime_exp = LimeTabularExplainer(
                training_data=X_sub.values,
                feature_names=feat_cols,
                mode=mode,
                random_state=42,
            )
            pred_fn = model.predict_proba if (mode == "classification" and hasattr(model, "predict_proba")) else model.predict
            local_exp = lime_exp.explain_instance(X_sub.iloc[0].values, pred_fn, num_features=min(8, len(feat_cols)))
            explanations["lime"][model_key] = {
                "status": "EVALUATED",
                "instance_0_weights": [{"rule": k, "weight": round(float(w), 5)} for k, w in local_exp.as_list()],
            }

    result = {"task": "explainable_ai", "methods": explanations}
    with open(METRICS_DIR / "xai_experiments.json", "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
    return result
