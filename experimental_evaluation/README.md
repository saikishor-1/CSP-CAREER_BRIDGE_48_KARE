# CareerBridge AI/ML Experimental Evaluation Framework

An isolated, reproducible experimental evaluation suite for **CareerBridge**, located strictly inside `experimental_evaluation/`.
**Zero production files, models, database schemas, or APIs are modified by this module.**

## Directory Structure

```text
experimental_evaluation/
├── annotations/                 # Ground-truth annotation files & schemas
├── datasets/                    # Dataset manifests & evaluation inputs (no synthetic GT)
│   ├── face_detection/
│   ├── object_detection/
│   ├── rag_retrieval/
│   └── resume_extraction/
├── metrics/                     # Machine-readable JSON & CSV metric summaries
├── models/                      # Evaluation-only model cache (e.g., BlazeFace TFLite)
├── reports/                     # Compiled Markdown AI/ML evaluation reports
├── results/                     # Per-sample evaluation CSV outputs
├── scripts/                     # Independent Python & Node evaluation bridges
├── visualizations/              # Confusion matrices, PR curves, and summary charts
├── README.md
└── requirements.txt
```

## Setup

```powershell
cd "e:\online exam"
pip install -r experimental_evaluation/requirements.txt
```

Ensure Node.js dependencies in `backend/node_modules` are installed and `backend/.env` is configured for RAG database queries.

## Reproducible Execution Commands

Run from `e:\online exam`:

```powershell
# 1. all-MiniLM-L6-v2 RAG Retrieval & Multi-Student Isolation Evaluation
python experimental_evaluation/scripts/evaluate_rag.py

# 2. YOLOv8n Object Detection Evaluation
python experimental_evaluation/scripts/evaluate_yolov8.py

# 3. MediaPipe BlazeFace & Obstruction Heuristic Evaluation
python experimental_evaluation/scripts/evaluate_blazeface.py

# 4. Tesseract OCR (CER / WER) Evaluation
python experimental_evaluation/scripts/evaluate_ocr.py

# 5. Resume Skill Extraction (Precision / Recall / F1 / PII Guard) Evaluation
python experimental_evaluation/scripts/evaluate_skill_extraction.py

# 6. Supervised ML & XAI Data Suitability Inspection (Read-Only)
python experimental_evaluation/scripts/inspect_supervised_ml_feasibility.py

# 7. Aggregate Metrics, Overview Visualization & Final Markdown Report
python experimental_evaluation/scripts/generate_summary_report.py
```

## Populating Unlabelled Benchmarks

- **Object Detection (`YOLOv8n`)**: Place real webcam frames in `datasets/object_detection/images/` and COCO-format ground-truth bounding boxes (`category_id` in `{67, 63, 73, 65}`) in `annotations/object_detection_ground_truth.json`, then re-run `evaluate_yolov8.py`.
- **Face Monitoring (`BlazeFace`)**: Place real consented frames in `datasets/face_detection/images/` and labels (`single_face`, `no_face`, `multiple_faces`, `partially_covered`, optional `is_obstructed`) in `annotations/face_detection_ground_truth.json`, then re-run `evaluate_blazeface.py`.
- **OCR & Skill Extraction**: Place consented/anonymized resumes in `datasets/resume_extraction/files/` and manually transcribed `ground_truth_text`, `ground_truth_skills`, and `forbidden_pii_terms` in `annotations/resume_ground_truth.json`, then re-run `evaluate_ocr.py` and `evaluate_skill_extraction.py`.
