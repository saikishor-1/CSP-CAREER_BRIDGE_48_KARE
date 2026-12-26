# CareerBridge Supervised ML & XAI Experiment Report

**Generated:** `2026-12-22T15:27:59Z`  
**Location:** `experimental_evaluation/supervised_ml/` (strictly isolated from production CareerBridge code and existing `experimental_evaluation/` files).

---

## 1. Component Status Matrix

| Component | Category | Implementation Status | Training Status | Evaluation Status |
|---|---|---|---|---|
| **Random Forest Classifier** | Classification | IMPLEMENTED | **NOT TRAINED** | **NOT EVALUATED** |
| **XGBoost Classifier** | Classification | IMPLEMENTED (dependency missing: xgboost not installed) | **NOT TRAINED** | **NOT EVALUATED** |
| **Linear Regression** | Regression | IMPLEMENTED | **NOT TRAINED** | **NOT EVALUATED** |
| **Voting Regressor** | Regression | IMPLEMENTED | **NOT TRAINED** | **NOT EVALUATED** |
| **SHAP** | XAI | IMPLEMENTED (dependency missing: shap not installed) | N/A | **NOT EVALUATED** |
| **LIME** | XAI | IMPLEMENTED (dependency missing: lime not installed) | N/A | **NOT EVALUATED** |

---

## 2. Dataset Inspection & Feasibility Findings

- **Source Inspected (Read-Only):** `database/data/examHistory.json`
- **Total Records:** `96` (`53` completed, `43` terminated)
- **Unique User Identifiers:** `14` total (`8` non-test-ID users)
- **Clean Non-Test Completed Rows:** `45`
- **Longitudinal Completed Transitions (`attempt_t -> attempt_t+1`):** `37`
- **Top-3 User Record Share:** `74.0%` (heavy dev/testing skew)
- **Data Sufficiency Gate Passed:** `False`

### Blocking Reasons
- Insufficient independent student population: only 14 total unique users (8 non-test-ID users), below minimum threshold of 50.
- High sample concentration / dev-test skew: top 3 user identifiers generate 71/96 (74.0%) of all exam sessions; 8 records belong to explicit test IDs and 2 have missing/zero question counts.
- Only 45 completed non-test rows and 37 repeat transitions exist (minimum required: 200 clean rows / 100 transitions).
- No independent external ground-truth outcome label (e.g., job placement, technical interview result, or certified skill benchmark) exists in the database.

### Python Environment Package Check
- `sklearn`: Installed (`1.8.0`)
- `xgboost`: **NOT INSTALLED**
- `shap`: **NOT INSTALLED**
- `lime`: **NOT INSTALLED**
- `pandas`: Installed (`3.0.0`)
- `numpy`: Installed (`2.2.6`)
- `joblib`: Installed (`1.5.3`)

---

## 3. Exact Requirements for Collecting Additional Data Before Training

To scientifically train and evaluate CareerBridge supervised ML + XAI models without target leakage:
1. **Independent Ground-Truth Labels**: Collect external post-assessment outcomes (e.g., technical interview pass/fail, hiring/placement result, mentor-verified readiness score, or certified external exam benchmark). Never use CareerBridge's deterministic `readinessPercent` or same-exam `correct` count as an ML prediction target.
2. **Minimum Clean Cohort Size**: Collect at least **200+ clean completed assessment records across >= 50 distinct real students**, excluding test/QA accounts and corrupted rows (`totalQuestions IS NULL`).
3. **Longitudinal Tracking (for Regression / Next-Attempt Forecasting)**: Record >= 100 paired `(attempt_t, completed_learning_modules, attempt_t+1)` trajectories with verified module timestamps so causal features strictly precede target attempts.
4. **User-Grouped Evaluation Splits**: Always split by `user_id` (`GroupKFold` / `GroupShuffleSplit`) so no student appears in both train and test folds.
5. **Optional Dependencies**: Install `xgboost`, `shap`, and `lime` inside an isolated virtual environment (`pip install -r experimental_evaluation/supervised_ml/requirements.txt`) before executing `train_and_evaluate_classifiers.py` and `explainability_xai.py` on real data.
