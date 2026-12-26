# CareerBridge Supervised ML Experimental Suite (`experimental_evaluation/supervised_ml/`)

Independent supervised ML & XAI research module for CareerBridge.
Strictly isolated from production code (`backend/`, `frontend/`, `database/`) and preserves all existing files in `experimental_evaluation/`.

## Implemented Algorithms & Status Tracking

| Component | Algorithm / Library | Current Status |
|---|---|---|
| Random Forest Classifier | `sklearn.ensemble.RandomForestClassifier` | **IMPLEMENTED** (not trained/evaluated due to insufficient valid data) |
| XGBoost Classifier | `xgboost.XGBClassifier` | **NOT EXECUTABLE / DEPENDENCY MISSING** (`xgboost` not installed; wrapper implemented) |
| Linear Regression | `sklearn.linear_model.LinearRegression` | **IMPLEMENTED** (not trained/evaluated due to insufficient valid data) |
| Voting Regressor | `sklearn.ensemble.VotingRegressor` | **IMPLEMENTED** (not trained/evaluated due to insufficient valid data) |
| SHAP | `shap.TreeExplainer` / `shap.LinearExplainer` | **NOT EXECUTABLE / DEPENDENCY MISSING** (`shap` not installed; code implemented) |
| LIME | `lime.lime_tabular.LimeTabularExplainer` | **NOT EXECUTABLE / DEPENDENCY MISSING** (`lime` not installed; code implemented) |

## Reproducible Execution

```powershell
cd "e:\online exam"
python experimental_evaluation/supervised_ml/run_supervised_ml_pipeline.py
```

When sufficient real labelled data is collected and optional dependencies (`xgboost`, `shap`, `lime`) are installed into an isolated virtual environment:

```powershell
pip install -r experimental_evaluation/supervised_ml/requirements.txt
python experimental_evaluation/supervised_ml/run_supervised_ml_pipeline.py --dataset path/to/labelled_dataset.csv
```
