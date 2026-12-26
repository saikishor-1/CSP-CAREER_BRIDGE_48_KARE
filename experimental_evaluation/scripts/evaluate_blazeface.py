"""
CareerBridge MediaPipe BlazeFace & Obstruction Heuristic Evaluation Pipeline.

Uses MediaPipe's pretrained blaze_face_short_range.tflite model mirroring the exact
configuration in frontend/src/hooks/useAdvancedFaceMonitor.js:
- FaceDetector min_detection_confidence = 0.60
- Valid unoccluded face confidence filter >= 0.72
- Separate evaluation of the brightness-based camera obstruction heuristic (64x64 avgBrightness < 18)

Never performs identity recognition.
If annotations/face_detection_ground_truth.json contains 0 samples, cleanly marks
the experiment as NOT EVALUATED without fabricating any dataset or metrics.
"""

import json
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support

from reporting_utils import (
    ANNOTATIONS_DIR,
    BASE_DIR,
    DATASETS_DIR,
    VISUALIZATIONS_DIR,
    build_standard_report,
    plot_confusion_matrix,
    plot_metric_bars,
    save_experiment_outputs,
)

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

MODELS_CACHE_DIR = BASE_DIR / "models"
BLAZEFACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
BLAZEFACE_MODEL_PATH = MODELS_CACHE_DIR / "blaze_face_short_range.tflite"
IMAGES_DIR = DATASETS_DIR / "face_detection" / "images"
ANNOTATIONS_PATH = ANNOTATIONS_DIR / "face_detection_ground_truth.json"

MIN_DETECTION_CONFIDENCE = 0.60
MIN_VALID_FACE_SCORE = 0.72
BRIGHTNESS_THRESHOLD = 18.0


def ensure_blazeface_model() -> Path:
    MODELS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not BLAZEFACE_MODEL_PATH.exists():
        urllib.request.urlretrieve(BLAZEFACE_MODEL_URL, str(BLAZEFACE_MODEL_PATH))
    return BLAZEFACE_MODEL_PATH


def predict_brightness_obstruction(bgr_img: np.ndarray) -> Tuple[bool, float]:
    small_rgb = cv2.cvtColor(cv2.resize(bgr_img, (64, 64)), cv2.COLOR_BGR2RGB)
    avg_brightness = float(np.mean(small_rgb))
    return avg_brightness < BRIGHTNESS_THRESHOLD, avg_brightness


def evaluate():
    model_path = ensure_blazeface_model()

    with open(ANNOTATIONS_PATH, "r", encoding="utf-8") as f:
        gt_data = json.load(f)
    samples = gt_data.get("samples", [])

    # Verify MediaPipe FaceDetector initializes cleanly with the pretrained TFLite file
    base_options = mp_python.BaseOptions(model_asset_path=str(model_path))
    options = mp_vision.FaceDetectorOptions(
        base_options=base_options,
        running_mode=mp_vision.RunningMode.IMAGE,
        min_detection_confidence=MIN_DETECTION_CONFIDENCE,
    )
    detector = mp_vision.FaceDetector.create_from_options(options)

    if len(samples) == 0:
        detector.close()
        report = build_standard_report(
            experiment_name="CareerBridge MediaPipe BlazeFace & Obstruction Heuristic Evaluation",
            model_name="MediaPipe BlazeFace Short-Range (blaze_face_short_range.tflite) + Luminance Heuristic",
            model_version=f"mediapipe {mp.__version__} (pretrained, un-finetuned)",
            model_origin="Pretrained & Integrated (NOT custom-trained; NOT identity recognition)",
            dataset_name="CareerBridge_Proctoring_Face_Detection_Val_Template",
            dataset_source="Awaiting real manually labelled webcam face-monitoring frames",
            evaluated_samples=0,
            status="NOT EVALUATED",
            metrics={
                "face_detection": {
                    "accuracy": "NOT EVALUATED",
                    "precision": "NOT EVALUATED",
                    "recall": "NOT EVALUATED",
                    "f1_score": "NOT EVALUATED",
                    "false_positive_rate": "NOT EVALUATED",
                    "false_negative_rate": "NOT EVALUATED",
                    "confusion_matrix": "NOT EVALUATED",
                },
                "occlusion_and_obstruction_heuristics": {
                    "covered_face_rejection_rate": "NOT EVALUATED",
                    "camera_obstruction_accuracy": "NOT EVALUATED",
                    "camera_obstruction_fpr": "NOT EVALUATED",
                },
            },
            configuration={
                "tflite_path": str(model_path),
                "min_detection_confidence": MIN_DETECTION_CONFIDENCE,
                "min_valid_face_score_for_occlusion_filter": MIN_VALID_FACE_SCORE,
                "brightness_obstruction_threshold": BRIGHTNESS_THRESHOLD,
            },
            limitations=[
                "No genuine manually labelled face-proctoring dataset (single, none, multiple, covered, low-light, varied head pose) exists in the repository.",
                "Metrics remain NOT EVALUATED until real labelled frames are placed in datasets/face_detection/images/ and annotations/face_detection_ground_truth.json.",
            ],
            notes="Verified MediaPipe BlazeFace TFLite detector loads cleanly in Python; face detection does not perform identity recognition.",
        )
        summary_rows = [
            {"metric": "Status", "value": "NOT EVALUATED"},
            {"metric": "Evaluated Samples", "value": 0},
            {"metric": "Accuracy", "value": "NOT EVALUATED"},
            {"metric": "Precision", "value": "NOT EVALUATED"},
            {"metric": "Recall", "value": "NOT EVALUATED"},
            {"metric": "F1-score", "value": "NOT EVALUATED"},
            {"metric": "False Positive Rate", "value": "NOT EVALUATED"},
            {"metric": "False Negative Rate", "value": "NOT EVALUATED"},
        ]
        save_experiment_outputs("blazeface_face_detection", report, summary_rows, [])
        print("BlazeFace evaluation: NOT EVALUATED (0 real labelled samples in annotations/face_detection_ground_truth.json). Model verified loadable.")
        return

    y_true_state, y_pred_state = [], []
    # Separate obstruction heuristic tracking
    obs_true, obs_pred = [], []
    # Separate occlusion score (< 0.72) tracking on partially_covered samples
    cov_total = cov_flagged = 0
    per_sample_rows: List[Dict[str, Any]] = []

    for s in samples:
        img_path = IMAGES_DIR / s["file_name"]
        bgr = cv2.imread(str(img_path))
        if bgr is None:
            raise FileNotFoundError(f"Missing face image: {img_path}")
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = detector.detect(mp_img)
        detections = result.detections or []

        raw_scores = [d.categories[0].score for d in detections if d.categories]
        valid_detections = [sc for sc in raw_scores if sc >= MIN_VALID_FACE_SCORE]

        gt_label = s["label"]  # single_face | no_face | multiple_faces | partially_covered
        if gt_label == "partially_covered":
            cov_total += 1
            if len(valid_detections) == 0:
                cov_flagged += 1
            # In CareerBridge, covered faces are treated as invalid/no_face violation
            y_true_state.append("no_face_or_covered")
        elif gt_label == "no_face":
            y_true_state.append("no_face_or_covered")
        elif gt_label == "multiple_faces":
            y_true_state.append("multiple_faces")
        else:
            y_true_state.append("single_face")

        if len(valid_detections) == 0:
            pred_state = "no_face_or_covered"
        elif len(valid_detections) > 1:
            pred_state = "multiple_faces"
        else:
            pred_state = "single_face"
        y_pred_state.append(pred_state)

        is_obs_pred, avg_bright = predict_brightness_obstruction(bgr)
        if "is_obstructed" in s:
            obs_true.append(bool(s["is_obstructed"]))
            obs_pred.append(is_obs_pred)

        per_sample_rows.append({
            "file_name": s["file_name"],
            "gt_label": gt_label,
            "raw_faces_count": len(detections),
            "valid_faces_count": len(valid_detections),
            "top_score": round(max(raw_scores), 4) if raw_scores else 0.0,
            "avg_brightness": round(avg_bright, 2),
            "pred_obstructed": is_obs_pred,
            "pred_state": pred_state,
        })

    detector.close()

    labels = ["single_face", "no_face_or_covered", "multiple_faces"]
    acc = round(float(accuracy_score(y_true_state, y_pred_state)), 4)
    prec, rec, f1, _ = precision_recall_fscore_support(y_true_state, y_pred_state, average="macro", zero_division=0)
    cm = confusion_matrix(y_true_state, y_pred_state, labels=labels)

    # Violation vs Safe (single_face = negative/safe; no_face_or_covered or multiple_faces = positive/violation)
    neg_total = sum(1 for y in y_true_state if y == "single_face")
    pos_total = sum(1 for y in y_true_state if y != "single_face")
    fp_cnt = sum(1 for yt, yp in zip(y_true_state, y_pred_state) if yt == "single_face" and yp != "single_face")
    fn_cnt = sum(1 for yt, yp in zip(y_true_state, y_pred_state) if yt != "single_face" and yp == "single_face")
    fpr = round(fp_cnt / neg_total, 4) if neg_total else 0.0
    fnr = round(fn_cnt / pos_total, 4) if pos_total else 0.0

    cov_rate = round(cov_flagged / cov_total, 4) if cov_total else "NOT EVALUATED"
    obs_acc = round(float(accuracy_score(obs_true, obs_pred)), 4) if obs_true else "NOT EVALUATED"

    cm_path = plot_confusion_matrix(cm, labels, "BlazeFace State Confusion Matrix", VISUALIZATIONS_DIR / "blazeface_confusion_matrix.png")
    bar_path = plot_metric_bars(
        ["Accuracy", "Macro Precision", "Macro Recall", "Macro F1", "Violation FPR", "Violation FNR"],
        [acc, round(float(prec), 4), round(float(rec), 4), round(float(f1), 4), fpr, fnr],
        "MediaPipe BlazeFace Evaluation Summary",
        "Score / Rate",
        VISUALIZATIONS_DIR / "blazeface_metrics_summary.png",
    )

    metrics_payload = {
        "face_detection": {
            "accuracy": acc,
            "precision_macro": round(float(prec), 4),
            "recall_macro": round(float(rec), 4),
            "f1_score_macro": round(float(f1), 4),
            "false_positive_rate": fpr,
            "false_negative_rate": fnr,
            "confusion_matrix_labels": labels,
            "confusion_matrix": cm.tolist(),
        },
        "occlusion_and_obstruction_heuristics": {
            "partially_covered_detection_rate": cov_rate,
            "camera_obstruction_heuristic_accuracy": obs_acc,
        },
    }
    report = build_standard_report(
        experiment_name="CareerBridge MediaPipe BlazeFace & Obstruction Heuristic Evaluation",
        model_name="MediaPipe BlazeFace Short-Range + Luminance Heuristic",
        model_version=f"mediapipe {mp.__version__}",
        model_origin="Pretrained & Integrated",
        dataset_name="CareerBridge_Proctoring_Face_Detection_Val",
        dataset_source="Manually labelled ground-truth webcam frames",
        evaluated_samples=len(samples),
        status="EVALUATED",
        metrics=metrics_payload,
        configuration={
            "min_detection_confidence": MIN_DETECTION_CONFIDENCE,
            "min_valid_face_score": MIN_VALID_FACE_SCORE,
            "brightness_threshold": BRIGHTNESS_THRESHOLD,
        },
        limitations=["Does not perform biometric identity recognition; evaluates presence/count/occlusion only."],
        visualizations=[cm_path, bar_path],
    )
    summary_rows = [
        {"metric": "Accuracy", "value": acc},
        {"metric": "Precision (Macro)", "value": round(float(prec), 4)},
        {"metric": "Recall (Macro)", "value": round(float(rec), 4)},
        {"metric": "F1-score (Macro)", "value": round(float(f1), 4)},
        {"metric": "False Positive Rate", "value": fpr},
        {"metric": "False Negative Rate", "value": fnr},
        {"metric": "Covered Face Detection Rate", "value": cov_rate},
        {"metric": "Camera Obstruction Accuracy", "value": obs_acc},
    ]
    save_experiment_outputs("blazeface_face_detection", report, summary_rows, per_sample_rows)
    print(json.dumps(metrics_payload, indent=2))


if __name__ == "__main__":
    evaluate()
