"""
Common Evaluation Reporting & Visualization Utilities for CareerBridge AI/ML Experiments.

Guarantees consistent machine-readable JSON/CSV schemas, honest NOT EVALUATED handling,
and publication-grade Matplotlib/Seaborn plots saved strictly inside experimental_evaluation/.
"""

import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import seaborn as sns

BASE_DIR = Path(__file__).resolve().parent.parent
DATASETS_DIR = BASE_DIR / "datasets"
ANNOTATIONS_DIR = BASE_DIR / "annotations"
METRICS_DIR = BASE_DIR / "metrics"
VISUALIZATIONS_DIR = BASE_DIR / "visualizations"
RESULTS_DIR = BASE_DIR / "results"
REPORTS_DIR = BASE_DIR / "reports"

for d in [DATASETS_DIR, ANNOTATIONS_DIR, METRICS_DIR, VISUALIZATIONS_DIR, RESULTS_DIR, REPORTS_DIR]:
    d.mkdir(parents=True, exist_ok=True)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def build_standard_report(
    *,
    experiment_name: str,
    model_name: str,
    model_version: str,
    model_origin: str,
    dataset_name: str,
    dataset_source: str,
    evaluated_samples: int,
    status: str,
    metrics: Dict[str, Any],
    configuration: Dict[str, Any],
    limitations: List[str],
    visualizations: Optional[List[str]] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    """Constructs the unified evaluation schema required across all experiments."""
    return {
        "experiment_name": experiment_name,
        "model_name": model_name,
        "model_version": model_version,
        "model_origin": model_origin,
        "dataset_name": dataset_name,
        "dataset_source": dataset_source,
        "number_of_evaluated_samples": evaluated_samples,
        "evaluation_date": utc_now_iso(),
        "status": status,
        "metrics": metrics,
        "configuration_and_thresholds": configuration,
        "limitations": limitations,
        "generated_visualizations": visualizations or [],
        "notes": notes or "",
    }


def save_experiment_outputs(
    slug: str,
    report_payload: Dict[str, Any],
    summary_rows: List[Dict[str, Any]],
    per_sample_rows: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, str]:
    """Persists JSON and CSV outputs into metrics/ and results/."""
    metrics_json = METRICS_DIR / f"{slug}_metrics.json"
    metrics_csv = METRICS_DIR / f"{slug}_summary.csv"

    with open(metrics_json, "w", encoding="utf-8") as f:
        json.dump(report_payload, f, indent=2)

    if summary_rows:
        fieldnames = list(summary_rows[0].keys())
        with open(metrics_csv, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(summary_rows)

    saved = {
        "metrics_json": str(metrics_json),
        "metrics_csv": str(metrics_csv),
    }

    if per_sample_rows is not None:
        samples_csv = RESULTS_DIR / f"{slug}_per_sample_results.csv"
        if per_sample_rows:
            s_fields = list(per_sample_rows[0].keys())
            with open(samples_csv, "w", newline="", encoding="utf-8") as f:
                writer = csv.DictWriter(f, fieldnames=s_fields)
                writer.writeheader()
                writer.writerows(per_sample_rows)
        else:
            with open(samples_csv, "w", encoding="utf-8") as f:
                f.write("status\nNOT_EVALUATED_NO_SAMPLES\n")
        saved["per_sample_csv"] = str(samples_csv)

    return saved


def plot_confusion_matrix(
    cm: np.ndarray,
    labels: List[str],
    title: str,
    output_path: Path,
    cmap: str = "Blues",
) -> str:
    """Renders and saves a crisp annotated confusion matrix."""
    fig, ax = plt.subplots(figsize=(max(5.5, len(labels) * 1.4), max(4.5, len(labels) * 1.1)))
    sns.heatmap(
        cm,
        annot=True,
        fmt="d",
        cmap=cmap,
        xticklabels=labels,
        yticklabels=labels,
        cbar=True,
        square=False,
        ax=ax,
    )
    ax.set_xlabel("Predicted Label", fontsize=11, fontweight="bold")
    ax.set_ylabel("Ground-Truth Label", fontsize=11, fontweight="bold")
    ax.set_title(title, fontsize=12, fontweight="bold", pad=12)
    plt.xticks(rotation=25, ha="right")
    plt.yticks(rotation=0)
    plt.tight_layout()
    fig.savefig(output_path, dpi=180)
    plt.close(fig)
    return str(output_path)


def plot_precision_recall_curves(
    curves: Dict[str, Dict[str, Any]],
    title: str,
    output_path: Path,
) -> str:
    """Plots per-class Precision-Recall curves with AP values."""
    fig, ax = plt.subplots(figsize=(7.5, 5.5))
    for label, data in curves.items():
        recalls = data["recall"]
        precisions = data["precision"]
        ap = data.get("ap", 0.0)
        ax.plot(recalls, precisions, linewidth=2, label=f"{label} (AP={ap:.3f})")

    ax.set_xlim([0.0, 1.02])
    ax.set_ylim([0.0, 1.05])
    ax.set_xlabel("Recall", fontsize=11, fontweight="bold")
    ax.set_ylabel("Precision", fontsize=11, fontweight="bold")
    ax.set_title(title, fontsize=12, fontweight="bold", pad=12)
    ax.grid(True, linestyle="--", alpha=0.35)
    if curves:
        ax.legend(loc="lower left", fontsize=9)
    plt.tight_layout()
    fig.savefig(output_path, dpi=180)
    plt.close(fig)
    return str(output_path)


def plot_metric_bars(
    labels: List[str],
    values: List[float],
    title: str,
    ylabel: str,
    output_path: Path,
    ylim: tuple = (0.0, 1.08),
    color: str = "#2563eb",
) -> str:
    """Renders a clean bar chart with numeric value labels above bars."""
    fig, ax = plt.subplots(figsize=(max(6.5, len(labels) * 1.15), 4.8))
    bars = ax.bar(labels, values, color=color, edgecolor="#1e293b", linewidth=0.7, width=0.58)
    ax.set_ylim(*ylim)
    ax.set_ylabel(ylabel, fontsize=11, fontweight="bold")
    ax.set_title(title, fontsize=12, fontweight="bold", pad=12)
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    for bar, val in zip(bars, values):
        ax.text(
            bar.get_x() + bar.get_width() / 2.0,
            bar.get_height() + (ylim[1] - ylim[0]) * 0.015,
            f"{val:.3f}" if val <= 1.0 else f"{val:.2f}",
            ha="center",
            va="bottom",
            fontsize=9.5,
            fontweight="bold",
        )
    plt.xticks(rotation=20, ha="right")
    plt.tight_layout()
    fig.savefig(output_path, dpi=180)
    plt.close(fig)
    return str(output_path)
