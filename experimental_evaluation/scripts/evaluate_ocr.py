"""
CareerBridge Tesseract OCR & PDF Text Extraction Evaluation Pipeline.

Evaluates the actual unmodified backend/services/resumeExtractionService.js pipeline
(pdfjs-dist + @napi-rs/canvas + tesseract.js eng.traineddata + mammoth) against manually
verified ground-truth transcriptions.

Computes:
- Character Error Rate (CER) via Levenshtein edit distance
- Word Error Rate (WER) via word-level Levenshtein edit distance
- Breakdown by document category (text_based_pdf, scanned_image_pdf, multipage_pdf, noisy)

If annotations/resume_ground_truth.json has 0 samples, cleanly marks the experiment as
NOT EVALUATED while verifying the production extraction service loads cleanly.
"""

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import numpy as np

from reporting_utils import (
    ANNOTATIONS_DIR,
    DATASETS_DIR,
    VISUALIZATIONS_DIR,
    build_standard_report,
    plot_metric_bars,
    save_experiment_outputs,
)

SCRIPTS_DIR = Path(__file__).resolve().parent
NODE_BRIDGE = SCRIPTS_DIR / "node_resume_bridge.cjs"
FILES_DIR = DATASETS_DIR / "resume_extraction" / "files"
ANNOTATIONS_PATH = ANNOTATIONS_DIR / "resume_ground_truth.json"


def levenshtein_distance(seq_a: List[Any], seq_b: List[Any]) -> int:
    """Computes exact Wagner-Fischer Levenshtein edit distance."""
    n, m = len(seq_a), len(seq_b)
    if n == 0:
        return m
    if m == 0:
        return n
    prev = list(range(m + 1))
    for i in range(1, n + 1):
        curr = [i] + [0] * m
        for j in range(1, m + 1):
            cost = 0 if seq_a[i - 1] == seq_b[j - 1] else 1
            curr[j] = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
        prev = curr
    return prev[m]


def normalize_ws(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())


def compute_cer(reference: str, hypothesis: str) -> float:
    ref = normalize_ws(reference)
    hyp = normalize_ws(hypothesis)
    if not ref:
        return 0.0 if not hyp else 1.0
    return levenshtein_distance(list(ref), list(hyp)) / len(ref)


def compute_wer(reference: str, hypothesis: str) -> float:
    ref_words = normalize_ws(reference).split(" ") if normalize_ws(reference) else []
    hyp_words = normalize_ws(hypothesis).split(" ") if normalize_ws(hypothesis) else []
    if not ref_words:
        return 0.0 if not hyp_words else 1.0
    return levenshtein_distance(ref_words, hyp_words) / len(ref_words)


def run_bridge() -> Dict[str, Any]:
    proc = subprocess.run(
        ["node", str(NODE_BRIDGE), str(ANNOTATIONS_PATH), str(FILES_DIR)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node_resume_bridge.cjs failed:\n{proc.stdout}\n{proc.stderr}")
    for line in reversed(proc.stdout.strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            return json.loads(line)
    raise RuntimeError(f"Unexpected bridge output:\n{proc.stdout}\n{proc.stderr}")


def evaluate():
    with open(ANNOTATIONS_PATH, "r", encoding="utf-8") as f:
        gt_doc = json.load(f)
    samples = gt_doc.get("samples", [])
    bridge_out = run_bridge()

    if len(samples) == 0:
        report = build_standard_report(
            experiment_name="CareerBridge Tesseract OCR & PDF Extraction Evaluation",
            model_name="Tesseract OCR (tesseract.js ^7.0.0 + eng.traineddata) & pdfjs-dist",
            model_version="tesseract.js ^7.0.0 / pdfjs-dist ^6.5.438 (pretrained LSTM)",
            model_origin="Pretrained & Integrated (NOT custom-trained)",
            dataset_name="CareerBridge_Resume_OCR_and_Skill_Extraction_Template",
            dataset_source="Awaiting real manually transcribed PDF/scanned resumes",
            evaluated_samples=0,
            status="NOT EVALUATED",
            metrics={
                "character_error_rate_cer": "NOT EVALUATED",
                "word_error_rate_wer": "NOT EVALUATED",
                "ocr_fallback_rate": "NOT EVALUATED",
            },
            configuration={
                "min_page_alnum_chars": 35,
                "min_page_words": 5,
                "max_pdf_pages": 20,
                "render_scale": 2.5,
                "service_verified_loadable": bridge_out.get("serviceLoaded", False),
            },
            limitations=[
                "No multi-resume ground-truth transcription corpus is present in annotations/resume_ground_truth.json.",
                "Existing functional test verify_resume_ocr_and_skills.test.js checks 1 real scanned PDF + synthetic PDFs for skill presence only, not CER/WER.",
                "Metrics remain NOT EVALUATED until real annotated resumes are placed in datasets/resume_extraction/files/.",
            ],
        )
        summary_rows = [
            {"metric": "Status", "value": "NOT EVALUATED"},
            {"metric": "Evaluated Resumes", "value": 0},
            {"metric": "Character Error Rate (CER)", "value": "NOT EVALUATED"},
            {"metric": "Word Error Rate (WER)", "value": "NOT EVALUATED"},
        ]
        save_experiment_outputs("ocr_extraction", report, summary_rows, [])
        print("OCR evaluation: NOT EVALUATED (0 real annotated resumes in annotations/resume_ground_truth.json). Bridge verified loadable.")
        return

    gt_by_id = {s.get("sample_id", s["file_name"]): s for s in samples}
    cers, wers = [], []
    per_sample_rows = []
    by_type: Dict[str, Dict[str, List[float]]] = {}

    for r in bridge_out["results"]:
        gt = gt_by_id[r["sample_id"]]
        ref_text = gt.get("ground_truth_text", "")
        cer = compute_cer(ref_text, r["extracted_text"])
        wer = compute_wer(ref_text, r["extracted_text"])
        cers.append(cer)
        wers.append(wer)
        dtype = r["doc_type"]
        by_type.setdefault(dtype, {"cer": [], "wer": []})
        by_type[dtype]["cer"].append(cer)
        by_type[dtype]["wer"].append(wer)

        per_sample_rows.append({
            "sample_id": r["sample_id"],
            "file_name": r["file_name"],
            "doc_type": dtype,
            "used_ocr": bool(r["extraction_meta"].get("usedOcr", False)),
            "cer": round(cer, 4),
            "wer": round(wer, 4),
            "extracted_chars": len(r["extracted_text"]),
            "ground_truth_chars": len(ref_text),
        })

    mean_cer = round(float(np.mean(cers)), 4)
    mean_wer = round(float(np.mean(wers)), 4)
    breakdown = {
        k: {
            "count": len(v["cer"]),
            "mean_cer": round(float(np.mean(v["cer"])), 4),
            "mean_wer": round(float(np.mean(v["wer"])), 4),
        }
        for k, v in by_type.items()
    }

    chart_path = plot_metric_bars(
        ["Mean CER", "Mean WER"],
        [mean_cer, mean_wer],
        "Tesseract OCR & PDF Text Extraction Error Rates",
        "Error Rate (Lower is Better)",
        VISUALIZATIONS_DIR / "ocr_cer_wer_summary.png",
        ylim=(0.0, max(1.0, mean_wer + 0.15)),
        color="#f59e0b",
    )

    metrics_payload = {
        "character_error_rate_cer": mean_cer,
        "word_error_rate_wer": mean_wer,
        "by_document_type": breakdown,
    }
    report = build_standard_report(
        experiment_name="CareerBridge Tesseract OCR & PDF Extraction Evaluation",
        model_name="Tesseract OCR (eng.traineddata) & pdfjs-dist",
        model_version="tesseract.js ^7.0.0",
        model_origin="Pretrained & Integrated",
        dataset_name="CareerBridge_Resume_OCR_Val",
        dataset_source="Manually transcribed resumes in datasets/resume_extraction/files/",
        evaluated_samples=len(samples),
        status="EVALUATED",
        metrics=metrics_payload,
        configuration={"render_scale": 2.5},
        limitations=["Error rates depend on scan DPI, skew, and multi-column reading order."],
        visualizations=[chart_path],
    )
    summary_rows = [
        {"metric": "Evaluated Resumes", "value": len(samples)},
        {"metric": "Mean CER", "value": mean_cer},
        {"metric": "Mean WER", "value": mean_wer},
    ]
    save_experiment_outputs("ocr_extraction", report, summary_rows, per_sample_rows)
    print(json.dumps(metrics_payload, indent=2))


if __name__ == "__main__":
    evaluate()
