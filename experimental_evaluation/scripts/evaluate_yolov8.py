"""
CareerBridge YOLOv8n Object Detection Evaluation Pipeline.

Evaluates the actual pretrained ONNX model (models/yolov8n.onnx) using ONNX Runtime
with CareerBridge's exact preprocessing (640x640 RGB [0,1] NCHW) and deployed
confidence thresholds (0.20 for cell phone class 67; 0.45 for laptop 63, book 73, remote 65).

Calculates:
- Bounding-box Precision, Recall, F1-score, mAP@50, mAP@50-95 (with NMS)
- Frame-level alert Confusion Matrix, FPR, FNR at deployed thresholds
- Precision-Recall curves & detection overlays

If annotations/object_detection_ground_truth.json has 0 labelled samples, cleanly marks
the experiment as NOT EVALUATED without fabricating any dataset or results.
"""

import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
import onnxruntime as ort
from sklearn.metrics import confusion_matrix

from reporting_utils import (
    ANNOTATIONS_DIR,
    DATASETS_DIR,
    VISUALIZATIONS_DIR,
    build_standard_report,
    plot_confusion_matrix,
    plot_metric_bars,
    plot_precision_recall_curves,
    save_experiment_outputs,
)

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
YOLOV8_ONNX_PATH = REPO_ROOT / "models" / "yolov8n.onnx"
IMAGES_DIR = DATASETS_DIR / "object_detection" / "images"
ANNOTATIONS_PATH = ANNOTATIONS_DIR / "object_detection_ground_truth.json"

TARGET_CLASSES = {
    67: "cell phone",
    63: "laptop",
    73: "book",
    65: "remote",
}
DEPLOYED_THRESHOLDS = {
    67: 0.20,  # PHONE_CONFIDENCE in useObjectMonitor.js
    63: 0.45,  # OBJECT_CONFIDENCE
    73: 0.45,
    65: 0.45,
}
NMS_IOU_THRESHOLD = 0.45
MIN_EVAL_CONF = 0.05


def compute_iou(box_a: List[float], box_b: List[float]) -> float:
    """Computes IoU between two [x1, y1, x2, y2] boxes."""
    x1 = max(box_a[0], box_b[0])
    y1 = max(box_a[1], box_b[1])
    x2 = min(box_a[2], box_b[2])
    y2 = min(box_a[3], box_b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    area_a = max(0.0, box_a[2] - box_a[0]) * max(0.0, box_a[3] - box_a[1])
    area_b = max(0.0, box_b[2] - box_b[0]) * max(0.0, box_b[3] - box_b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def decode_yolov8_predictions(
    raw_output: np.ndarray,
    orig_w: int,
    orig_h: int,
    conf_floor: float = MIN_EVAL_CONF,
) -> Tuple[List[Dict[str, Any]], Dict[int, float]]:
    """
    Decodes [1, 84, 8400] YOLOv8n ONNX output into:
    1) NMS-filtered bounding boxes in original image coordinates
    2) Frame-level max confidence per target class (matching useObjectMonitor.js)
    """
    preds = raw_output[0]  # shape (84, 8400)
    frame_max_conf = {cid: 0.0 for cid in TARGET_CLASSES}
    candidates = []

    scale_x = orig_w / 640.0
    scale_y = orig_h / 640.0

    for cid in TARGET_CLASSES:
        scores = preds[4 + cid]
        frame_max_conf[cid] = float(np.max(scores))
        idxs = np.where(scores >= conf_floor)[0]
        for idx in idxs:
            cx, cy, w, h = preds[0, idx], preds[1, idx], preds[2, idx], preds[3, idx]
            x1 = float((cx - w / 2.0) * scale_x)
            y1 = float((cy - h / 2.0) * scale_y)
            x2 = float((cx + w / 2.0) * scale_x)
            y2 = float((cy + h / 2.0) * scale_y)
            candidates.append({
                "class_id": cid,
                "class_name": TARGET_CLASSES[cid],
                "score": float(scores[idx]),
                "bbox": [x1, y1, x2, y2],
            })

    # Per-class NMS via OpenCV
    final_boxes = []
    for cid in TARGET_CLASSES:
        cls_boxes = [c for c in candidates if c["class_id"] == cid]
        if not cls_boxes:
            continue
        xywh = [[b["bbox"][0], b["bbox"][1], b["bbox"][2] - b["bbox"][0], b["bbox"][3] - b["bbox"][1]] for b in cls_boxes]
        confs = [b["score"] for b in cls_boxes]
        keep = cv2.dnn.NMSBoxes(xywh, confs, conf_floor, NMS_IOU_THRESHOLD)
        if len(keep) > 0:
            for k in np.array(keep).flatten():
                final_boxes.append(cls_boxes[int(k)])

    return final_boxes, frame_max_conf


def compute_ap_at_iou(
    all_preds: List[Dict[str, Any]],
    gt_by_image: Dict[int, Dict[int, List[List[float]]]],
    class_id: int,
    iou_thresh: float,
) -> Tuple[float, List[float], List[float]]:
    """Computes interpolated Average Precision and PR curve points for one class and IoU threshold."""
    cls_preds = sorted([p for p in all_preds if p["class_id"] == class_id], key=lambda x: x["score"], reverse=True)
    total_gt = sum(len(gt_by_image.get(img_id, {}).get(class_id, [])) for img_id in gt_by_image)
    if total_gt == 0:
        return 0.0, [0.0], [0.0]

    matched = {img_id: [False] * len(gt_by_image.get(img_id, {}).get(class_id, [])) for img_id in gt_by_image}
    tp = np.zeros(len(cls_preds))
    fp = np.zeros(len(cls_preds))

    for i, pred in enumerate(cls_preds):
        img_id = pred["image_id"]
        gts = gt_by_image.get(img_id, {}).get(class_id, [])
        best_iou = 0.0
        best_idx = -1
        for g_idx, gt_box in enumerate(gts):
            iou = compute_iou(pred["bbox"], gt_box)
            if iou > best_iou:
                best_iou = iou
                best_idx = g_idx
        if best_iou >= iou_thresh and best_idx >= 0 and not matched[img_id][best_idx]:
            tp[i] = 1.0
            matched[img_id][best_idx] = True
        else:
            fp[i] = 1.0

    cum_tp = np.cumsum(tp)
    cum_fp = np.cumsum(fp)
    recalls = cum_tp / total_gt
    precisions = cum_tp / np.maximum(cum_tp + cum_fp, 1e-12)

    # All-point interpolation (COCO / PASCAL 2010+ style)
    mrec = np.concatenate(([0.0], recalls, [1.0]))
    mpre = np.concatenate(([0.0], precisions, [0.0]))
    for idx in range(len(mpre) - 1, 0, -1):
        mpre[idx - 1] = max(mpre[idx - 1], mpre[idx])
    i_list = np.where(mrec[1:] != mrec[:-1])[0]
    ap = float(np.sum((mrec[i_list + 1] - mrec[i_list]) * mpre[i_list + 1]))
    return ap, recalls.tolist(), precisions.tolist()


def evaluate():
    if not YOLOV8_ONNX_PATH.exists():
        raise FileNotFoundError(f"Expected YOLOv8n ONNX model at {YOLOV8_ONNX_PATH}")

    with open(ANNOTATIONS_PATH, "r", encoding="utf-8") as f:
        gt_data = json.load(f)

    images = gt_data.get("images", [])
    annotations = gt_data.get("annotations", [])

    # Verify model loads cleanly even when dataset is unpopulated
    session = ort.InferenceSession(str(YOLOV8_ONNX_PATH), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    if len(images) == 0:
        report = build_standard_report(
            experiment_name="CareerBridge YOLOv8n Object Detection Evaluation",
            model_name="YOLOv8n (Ultralytics pretrained COCO -> ONNX)",
            model_version="Ultralytics 8.4.128 / yolov8n.onnx (12.85 MB, opset ONNX)",
            model_origin="Pretrained & Integrated (NOT custom-trained)",
            dataset_name="CareerBridge_Proctoring_Object_Detection_Val_Template",
            dataset_source="Awaiting real manually labelled webcam proctoring frames",
            evaluated_samples=0,
            status="NOT EVALUATED",
            metrics={
                "precision": "NOT EVALUATED",
                "recall": "NOT EVALUATED",
                "f1_score": "NOT EVALUATED",
                "mAP@50": "NOT EVALUATED",
                "mAP@50-95": "NOT EVALUATED",
                "false_positive_rate": "NOT EVALUATED",
                "false_negative_rate": "NOT EVALUATED",
                "confusion_matrix": "NOT EVALUATED",
            },
            configuration={
                "model_path": str(YOLOV8_ONNX_PATH),
                "onnx_input_name": input_name,
                "deployed_thresholds": DEPLOYED_THRESHOLDS,
                "nms_iou_threshold": NMS_IOU_THRESHOLD,
            },
            limitations=[
                "No genuine manually labelled object-detection proctoring dataset exists in the repository.",
                "In accordance with scientific integrity rules, synthetic frames are NOT treated as ground truth; all metrics remain NOT EVALUATED until real annotated frames are added to datasets/object_detection/images/ and annotations/object_detection_ground_truth.json.",
            ],
            notes="Verified yolov8n.onnx loads cleanly in ONNX Runtime CPUExecutionProvider; pipeline ready to score labelled images immediately.",
        )
        summary_rows = [
            {"metric": "Status", "value": "NOT EVALUATED"},
            {"metric": "Evaluated Samples", "value": 0},
            {"metric": "Precision", "value": "NOT EVALUATED"},
            {"metric": "Recall", "value": "NOT EVALUATED"},
            {"metric": "F1-score", "value": "NOT EVALUATED"},
            {"metric": "mAP@50", "value": "NOT EVALUATED"},
            {"metric": "mAP@50-95", "value": "NOT EVALUATED"},
            {"metric": "False Positive Rate", "value": "NOT EVALUATED"},
            {"metric": "False Negative Rate", "value": "NOT EVALUATED"},
        ]
        save_experiment_outputs("yolov8n_object_detection", report, summary_rows, [])
        print("YOLOv8n evaluation: NOT EVALUATED (0 real labelled samples in annotations/object_detection_ground_truth.json). Model verified loadable.")
        return

    # Full evaluation when real labelled images & annotations exist
    gt_by_image: Dict[int, Dict[int, List[List[float]]]] = {}
    for ann in annotations:
        img_id = ann["image_id"]
        cid = int(ann["category_id"])
        if cid not in TARGET_CLASSES:
            continue
        x, y, w, h = ann["bbox"]
        gt_by_image.setdefault(img_id, {}).setdefault(cid, []).append([x, y, x + w, y + h])

    all_preds: List[Dict[str, Any]] = []
    y_true_alert: List[str] = []
    y_pred_alert: List[str] = []
    per_sample_rows: List[Dict[str, Any]] = []
    vis_dir = VISUALIZATIONS_DIR / "yolov8_samples"
    vis_dir.mkdir(parents=True, exist_ok=True)

    for idx, img_meta in enumerate(images):
        img_id = img_meta["id"]
        img_path = IMAGES_DIR / img_meta["file_name"]
        bgr = cv2.imread(str(img_path))
        if bgr is None:
            raise FileNotFoundError(f"Missing annotated image: {img_path}")
        orig_h, orig_w = bgr.shape[:2]
        rgb = cv2.cvtColor(cv2.resize(bgr, (640, 640)), cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        nchw = np.transpose(rgb, (2, 0, 1))[np.newaxis, ...]

        output0 = session.run(None, {input_name: nchw})[0]
        boxes, frame_max = decode_yolov8_predictions(output0, orig_w, orig_h)
        for b in boxes:
            b["image_id"] = img_id
            all_preds.append(b)

        # Deployed frame-level alert classification
        gt_classes = set(gt_by_image.get(img_id, {}).keys())
        if 67 in gt_classes:
            gt_alert = "MOBILE_PHONE"
        elif any(c in gt_classes for c in (63, 73, 65)):
            gt_alert = "SUSPICIOUS_OBJECT"
        else:
            gt_alert = "NONE"

        if frame_max[67] > DEPLOYED_THRESHOLDS[67]:
            pred_alert = "MOBILE_PHONE"
        elif any(frame_max[c] > DEPLOYED_THRESHOLDS[c] for c in (63, 73, 65)):
            pred_alert = "SUSPICIOUS_OBJECT"
        else:
            pred_alert = "NONE"

        y_true_alert.append(gt_alert)
        y_pred_alert.append(pred_alert)
        per_sample_rows.append({
            "image_id": img_id,
            "file_name": img_meta["file_name"],
            "gt_alert": gt_alert,
            "pred_alert": pred_alert,
            "max_phone_conf": round(frame_max[67], 4),
            "max_other_conf": round(max(frame_max[63], frame_max[73], frame_max[65]), 4),
            "correct": gt_alert == pred_alert,
        })

        # Save up to 12 detection visualizations
        if idx < 12:
            vis = bgr.copy()
            for b in boxes:
                if b["score"] >= DEPLOYED_THRESHOLDS[b["class_id"]]:
                    x1, y1, x2, y2 = [int(round(v)) for v in b["bbox"]]
                    cv2.rectangle(vis, (x1, y1), (x2, y2), (0, 0, 255), 2)
                    cv2.putText(vis, f"{b['class_name']} {b['score']:.2f}", (x1, max(16, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 255), 2)
            for cid, g_boxes in gt_by_image.get(img_id, {}).items():
                for gb in g_boxes:
                    gx1, gy1, gx2, gy2 = [int(round(v)) for v in gb]
                    cv2.rectangle(vis, (gx1, gy1), (gx2, gy2), (0, 220, 0), 2)
            cv2.imwrite(str(vis_dir / f"det_{img_meta['file_name']}"), vis)

    # Bounding-box metrics across present classes
    present_cids = [c for c in TARGET_CLASSES if any(c in gt_by_image.get(i, {}) for i in gt_by_image)]
    aps_50, aps_50_95, pr_curves = [], [], {}
    iou_range = [0.50 + 0.05 * i for i in range(10)]
    for cid in present_cids:
        ap50, rec, pre = compute_ap_at_iou(all_preds, gt_by_image, cid, 0.50)
        aps_50.append(ap50)
        pr_curves[TARGET_CLASSES[cid]] = {"recall": rec, "precision": pre, "ap": ap50}
        aps_50_95.append(float(np.mean([compute_ap_at_iou(all_preds, gt_by_image, cid, t)[0] for t in iou_range])))

    map50 = round(float(np.mean(aps_50)), 4) if aps_50 else 0.0
    map50_95 = round(float(np.mean(aps_50_95)), 4) if aps_50_95 else 0.0

    # Deployed-threshold bounding-box TP/FP/FN
    tp_total = fp_total = fn_total = 0
    for cid in present_cids:
        preds_thr = [p for p in all_preds if p["class_id"] == cid and p["score"] >= DEPLOYED_THRESHOLDS[cid]]
        matched = {img_id: [False] * len(gt_by_image.get(img_id, {}).get(cid, [])) for img_id in gt_by_image}
        for p in sorted(preds_thr, key=lambda x: x["score"], reverse=True):
            gts = gt_by_image.get(p["image_id"], {}).get(cid, [])
            best_iou, best_idx = 0.0, -1
            for gi, gb in enumerate(gts):
                iou = compute_iou(p["bbox"], gb)
                if iou > best_iou:
                    best_iou, best_idx = iou, gi
            if best_iou >= 0.50 and best_idx >= 0 and not matched[p["image_id"]][best_idx]:
                tp_total += 1
                matched[p["image_id"]][best_idx] = True
            else:
                fp_total += 1
        fn_total += sum(m.count(False) for m in matched.values())

    precision = round(tp_total / (tp_total + fp_total), 4) if (tp_total + fp_total) else 0.0
    recall = round(tp_total / (tp_total + fn_total), 4) if (tp_total + fn_total) else 0.0
    f1 = round(2 * precision * recall / (precision + recall), 4) if (precision + recall) else 0.0

    labels = ["MOBILE_PHONE", "SUSPICIOUS_OBJECT", "NONE"]
    cm = confusion_matrix(y_true_alert, y_pred_alert, labels=labels)
    # Binary violation vs NONE FPR / FNR
    neg_total = sum(1 for y in y_true_alert if y == "NONE")
    pos_total = sum(1 for y in y_true_alert if y != "NONE")
    fp_alert = sum(1 for yt, yp in zip(y_true_alert, y_pred_alert) if yt == "NONE" and yp != "NONE")
    fn_alert = sum(1 for yt, yp in zip(y_true_alert, y_pred_alert) if yt != "NONE" and yp == "NONE")
    fpr = round(fp_alert / neg_total, 4) if neg_total else 0.0
    fnr = round(fn_alert / pos_total, 4) if pos_total else 0.0

    cm_path = plot_confusion_matrix(cm, labels, "YOLOv8n Alert Confusion Matrix (Deployed Thresholds)", VISUALIZATIONS_DIR / "yolov8_confusion_matrix.png")
    pr_path = plot_precision_recall_curves(pr_curves, "YOLOv8n Precision-Recall Curves (IoU=0.50)", VISUALIZATIONS_DIR / "yolov8_pr_curves.png")
    bar_path = plot_metric_bars(
        ["Precision", "Recall", "F1-score", "mAP@50", "mAP@50-95", "FPR", "FNR"],
        [precision, recall, f1, map50, map50_95, fpr, fnr],
        "YOLOv8n Object Detection Evaluation Summary",
        "Score / Rate",
        VISUALIZATIONS_DIR / "yolov8_metrics_summary.png",
    )

    metrics_payload = {
        "precision": precision,
        "recall": recall,
        "f1_score": f1,
        "mAP@50": map50,
        "mAP@50-95": map50_95,
        "false_positive_rate": fpr,
        "false_negative_rate": fnr,
        "confusion_matrix_labels": labels,
        "confusion_matrix": cm.tolist(),
    }
    report = build_standard_report(
        experiment_name="CareerBridge YOLOv8n Object Detection Evaluation",
        model_name="YOLOv8n (Ultralytics pretrained COCO -> ONNX)",
        model_version="Ultralytics 8.4.128 / yolov8n.onnx",
        model_origin="Pretrained & Integrated (NOT custom-trained)",
        dataset_name="CareerBridge_Proctoring_Object_Detection_Val",
        dataset_source="Manually labelled ground-truth frames in datasets/object_detection/images/",
        evaluated_samples=len(images),
        status="EVALUATED",
        metrics=metrics_payload,
        configuration={"deployed_thresholds": DEPLOYED_THRESHOLDS, "nms_iou": NMS_IOU_THRESHOLD},
        limitations=["Pretrained COCO model evaluated on custom proctoring frames without fine-tuning."],
        visualizations=[cm_path, pr_path, bar_path],
    )
    summary_rows = [{"metric": k, "value": v} for k, v in metrics_payload.items() if k not in ("confusion_matrix", "confusion_matrix_labels")]
    save_experiment_outputs("yolov8n_object_detection", report, summary_rows, per_sample_rows)
    print(json.dumps(metrics_payload, indent=2))


if __name__ == "__main__":
    evaluate()
