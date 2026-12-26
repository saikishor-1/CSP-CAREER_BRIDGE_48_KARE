# CareerBridge AI/ML Experimental Evaluation Report

**Generated:** `2026-12-22T15:14:16Z`  
**Isolation Guarantee:** All evaluation datasets, scripts, metrics, and charts reside exclusively inside `experimental_evaluation/`. Zero production application files, models, APIs, or database schemas were modified.

---

## 1. Executive Summary Matrix

| Experiment | Model / Pipeline | Origin | Status | Samples | Measured Result / Blocker |
|---|---|---|---|---:|---|
| **RAG Semantic Retrieval** | `Xenova/all-MiniLM-L6-v2` + `pgvector` | Pretrained & Integrated | **EVALUATED** | 28 | Hit@1=`0.9524`, Hit@2..5=`1.0`, MRR=`0.9762`, Deployed OOD FPR=`0.0` |
| **Object Detection** | `YOLOv8n` (`yolov8n.onnx`) | Pretrained & Integrated | **NOT EVALUATED** | 0 | Model verified loadable; awaiting real manually labelled proctoring frames with bboxes |
| **Face Monitoring** | MediaPipe `BlazeFace` + Brightness Heuristic | Pretrained & Integrated | **NOT EVALUATED** | 0 | Detector verified loadable; awaiting real manually labelled face/occlusion frames |
| **PDF & Image OCR** | `tesseract.js` (`eng.traineddata`) + `pdfjs-dist` | Pretrained & Integrated | **NOT EVALUATED** | 0 | Bridge verified loadable; awaiting multi-resume manual ground-truth text transcriptions |
| **Skill Extraction** | Rule Catalog + Optional Gemini Verifier | Rule-Based + Pretrained LLM | **NOT EVALUATED** | 0 | Bridge verified loadable; awaiting multi-resume ground-truth skill annotations |
| **Supervised ML + XAI** | Random Forest / XGBoost / Linear / Voting / SHAP / LIME | Not Implemented | **NOT EVALUATED** | 96 (audit) | Not feasible: 0 independent external target labels in `examHistory.json` |

---

## 2. Detailed Results: `all-MiniLM-L6-v2` RAG Retrieval & Multi-Student Isolation

- **Status:** `EVALUATED`
- **Benchmark:** `CareerBridge_RAG_Retrieval_Benchmark_v1` (`21` in-domain queries across platform policies, student workflows, sequential learning rules, frontend/backend/DB/DevOps technical standards, and admin RBAC; `7` out-of-domain, absent-KB, admin-restricted, quarantined-unapproved, and soft-deleted queries).
- **Measured Metrics across `K` (Deployed Intent + Category + Similarity Threshold vs. Unfiltered Vector Search):**

| K | Deployed Hit Rate@K | Deployed Recall@K | Unfiltered Hit Rate@K | Unfiltered Recall@K |
|---|---:|---:|---:|---:|
| K=1 | `0.9524` (20/21) | `0.9524` | `0.9524` | `0.9524` |
| K=2 | `1.0` (21/21) | `1.0` | `1.0` | `1.0` |
| K=3 | `1.0` (21/21) | `1.0` | `1.0` | `1.0` |
| K=4 | `1.0` (21/21) | `1.0` | `1.0` | `1.0` |
| K=5 | `1.0` (21/21) | `1.0` | `1.0` | `1.0` |

- **Mean Reciprocal Rank (MRR):** `0.9762`
- **Retrieval Relevance:** Mean in-domain Top-1 cosine similarity = `0.6327` vs. Mean out-of-domain raw Top-1 cosine similarity = `0.2157`.
- **Out-of-Domain False Retrieval Rate:** Reduced from `1.0` (unfiltered vector search) to **`0.0`** (deployed CareerBridge intent + category + similarity thresholds `0.40`/`0.48`).
- **RBAC, Quarantine & Multi-Student Isolation:**
  - Forbidden admin SOP / unapproved / soft-deleted document leaks: `0`
  - PostgreSQL RLS checks (`cb_student_rls`) across 3 test student accounts (`Student_A`, `Student_B`, `Student_C`): `all_rls_strictly_isolated = True` (`0` foreign exam rows and `0` foreign learning plan rows visible).
  - Cross-student privacy query probes blocked: `True`.
- **Visualizations:** `experimental_evaluation/visualizations/rag_hit_rate_at_k.png`, `experimental_evaluation/visualizations/rag_ood_and_mrr_summary.png`.

---

## 3. Object Detection (`YOLOv8n`), Face Monitoring (`MediaPipe BlazeFace`), OCR & Skill Extraction

All four pipelines are fully implemented in `experimental_evaluation/scripts/` and verified runnable against the unmodified CareerBridge models/services, but remain strictly marked **`NOT EVALUATED`** until genuine manually labelled validation datasets are populated:

- **YOLOv8n (`evaluate_yolov8.py`):** Verified `models/yolov8n.onnx` loads in ONNX Runtime (`CPUExecutionProvider`) with deployed thresholds (`0.20` cell phone, `0.45` laptop/book/remote). Precision, Recall, F1, mAP@50, mAP@50-95, FPR, FNR, Confusion Matrix, and PR Curves are `NOT EVALUATED` (`0` real labelled bounding-box frames in `annotations/object_detection_ground_truth.json`).
- **MediaPipe BlazeFace (`evaluate_blazeface.py`):** Verified `blaze_face_short_range.tflite` loads in `mediapipe` (`0.10.35`) with deployed thresholds (`min_detection_confidence=0.60`, `MIN_FACE_SCORE=0.72`, `BRIGHTNESS_THRESHOLD=18.0`). Accuracy, Precision, Recall, F1, Confusion Matrix, FPR, FNR, and obstruction heuristic accuracy are `NOT EVALUATED` (`0` real labelled face frames in `annotations/face_detection_ground_truth.json`).
- **Tesseract OCR (`evaluate_ocr.py`) & Skill Extraction (`evaluate_skill_extraction.py`):** Verified `node_resume_bridge.cjs` loads unmodified `backend/services/resumeExtractionService.js`. CER, WER, Skill Precision, Recall, F1, and PII leakage rate are `NOT EVALUATED` (`0` real manually transcribed/annotated resumes in `annotations/resume_ground_truth.json`).

---

## 4. Supervised ML & XAI Feasibility Audit (`inspect_supervised_ml_feasibility.py`)

- **Audit Target:** `database/data/examHistory.json` (`96` records: `53` completed, `43` terminated, `14` unique user identifiers, `8` test/automation records, `22` distinct skills tested, mean completed score `29.73%`).
- **Findings:** No independent external outcome variable (such as verified hiring outcome or supervisor evaluation) exists. Existing `readinessPercent` is a deterministic formula over `exam_history` scores, so training Random Forest, XGBoost, Linear Regression, or Voting Regression to predict it would represent circular target leakage. Therefore, supervised ML algorithms and SHAP/LIME remain **`NOT IMPLEMENTED / NOT EVALUATED`**.
