"""
CareerBridge RAG Evaluation Script (Xenova/all-MiniLM-L6-v2 + PostgreSQL pgvector).

Calls the unmodified CareerBridge backend embedding/RAG services via node_rag_bridge.cjs,
evaluates Hit Rate@K, Recall@K, MRR, retrieval relevance, out-of-domain false retrieval rate
across K in {1, 2, 3, 4, 5}, verifies multi-student isolation, and generates charts + JSON/CSV.
"""

import json
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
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
BENCHMARK_PATH = DATASETS_DIR / "rag_retrieval" / "rag_benchmark.json"
GROUND_TRUTH_PATH = ANNOTATIONS_DIR / "rag_ground_truth.json"
NODE_BRIDGE = SCRIPTS_DIR / "node_rag_bridge.cjs"


def run_node_bridge() -> Dict[str, Any]:
    proc = subprocess.run(
        ["node", str(NODE_BRIDGE), str(BENCHMARK_PATH)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node_rag_bridge.cjs failed ({proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
    # Find the final JSON line printed by node_rag_bridge.cjs
    for line in reversed(proc.stdout.strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            return json.loads(line)
    raise RuntimeError(f"Unexpected bridge output:\n{proc.stdout}\n{proc.stderr}")


def compute_k_metrics(in_domain_rows: List[Dict[str, Any]], gt: Dict[str, Any], hits_key: str, k_values: List[int]) -> Dict[str, Any]:
    per_k = {}
    reciprocal_ranks = []

    for row in in_domain_rows:
        expected_doc = gt[row["query_id"]]["expected_document_id"]
        hits = row[hits_key]
        rr = 0.0
        for h in hits:
            if h["document_id"] == expected_doc:
                rr = 1.0 / h["rank"]
                break
        reciprocal_ranks.append(rr)

    for k in k_values:
        hits_at_k = 0
        for row in in_domain_rows:
            expected_doc = gt[row["query_id"]]["expected_document_id"]
            top_docs = {h["document_id"] for h in row[hits_key][:k]}
            if expected_doc in top_docs:
                hits_at_k += 1
        n = len(in_domain_rows)
        # Each query has 1 expected document, so Hit Rate@K equals Recall@K
        rate = hits_at_k / n if n else 0.0
        per_k[f"K={k}"] = {
            "hit_rate_at_k": round(rate, 4),
            "recall_at_k": round(rate, 4),
            "hits": hits_at_k,
            "total": n,
        }

    mrr = float(np.mean(reciprocal_ranks)) if reciprocal_ranks else 0.0
    return {
        "per_k": per_k,
        "mrr": round(mrr, 4),
    }


def main():
    with open(GROUND_TRUTH_PATH, "r", encoding="utf-8") as f:
        gt_doc = json.load(f)
    gt = gt_doc["ground_truth"]

    bridge_data = run_node_bridge()
    query_results = bridge_data["queryResults"]
    isolation_summary = bridge_data["isolationSummary"]

    k_values = [1, 2, 3, 4, 5]
    in_domain_rows = [r for r in query_results if gt[r["query_id"]]["relevant"]]
    ood_rows = [r for r in query_results if not gt[r["query_id"]]["relevant"]]

    raw_metrics = compute_k_metrics(in_domain_rows, gt, "raw_hits", k_values)
    deployed_metrics = compute_k_metrics(in_domain_rows, gt, "deployed_hits", k_values)

    # Relevance (cosine similarity) stats on top-1 matched vs out-of-domain
    in_domain_top1_sims = [
        r["deployed_hits"][0]["similarity"]
        for r in in_domain_rows
        if r["deployed_hits"]
    ]
    raw_ood_sims = [
        r["raw_hits"][0]["similarity"]
        for r in ood_rows
        if r["raw_hits"]
    ]

    # Out-of-domain false retrieval rate (both raw unfiltered & deployed intent+threshold gated)
    raw_ood_false = sum(1 for r in ood_rows if len(r["raw_hits"]) > 0)
    deployed_ood_false = sum(1 for r in ood_rows if len(r["deployed_hits"]) > 0)
    raw_ood_fpr = raw_ood_false / len(ood_rows) if ood_rows else 0.0
    deployed_ood_fpr = deployed_ood_false / len(ood_rows) if ood_rows else 0.0

    # RBAC & quarantine security check
    forbidden_leaks = 0
    for r in ood_rows:
        f_id = gt[r["query_id"]].get("forbidden_document_id")
        if f_id:
            if any(h["document_id"] == f_id for h in r["raw_hits"]) or any(h["document_id"] == f_id for h in r["deployed_hits"]):
                forbidden_leaks += 1

    # Visualizations
    labels_k = [f"K={k}" for k in k_values]
    deployed_hits_k = [deployed_metrics["per_k"][lbl]["hit_rate_at_k"] for lbl in labels_k]
    raw_hits_k = [raw_metrics["per_k"][lbl]["hit_rate_at_k"] for lbl in labels_k]

    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    x = np.arange(len(labels_k))
    w = 0.35
    b1 = ax.bar(x - w / 2, raw_hits_k, width=w, label="Unfiltered Vector Search", color="#94a3b8", edgecolor="#1e293b")
    b2 = ax.bar(x + w / 2, deployed_hits_k, width=w, label="Deployed (Intent + Category + Threshold)", color="#2563eb", edgecolor="#1e293b")
    ax.set_xticks(x)
    ax.set_xticklabels(labels_k)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Hit Rate@K / Recall@K", fontweight="bold")
    ax.set_title("CareerBridge all-MiniLM-L6-v2 RAG Retrieval across K", fontweight="bold")
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    ax.legend()
    for bars in (b1, b2):
        for bar in bars:
            ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.02, f"{bar.get_height():.2f}", ha="center", va="bottom", fontsize=8.5, fontweight="bold")
    plt.tight_layout()
    k_chart_path = VISUALIZATIONS_DIR / "rag_hit_rate_at_k.png"
    fig.savefig(k_chart_path, dpi=180)
    plt.close(fig)

    ood_chart_path = plot_metric_bars(
        ["Unfiltered pgvector OOD FPR", "Deployed Gated OOD FPR", "In-Domain Hit@4", "Deployed MRR"],
        [
            round(raw_ood_fpr, 4),
            round(deployed_ood_fpr, 4),
            deployed_metrics["per_k"]["K=4"]["hit_rate_at_k"],
            deployed_metrics["mrr"],
        ],
        "RAG Relevance, Out-of-Domain Filtering & MRR",
        "Score / Rate",
        VISUALIZATIONS_DIR / "rag_ood_and_mrr_summary.png",
    )

    per_sample_rows = []
    for r in query_results:
        expected_doc = gt[r["query_id"]]["expected_document_id"]
        dep_docs = [h["document_id"] for h in r["deployed_hits"]]
        rank_found = (dep_docs.index(expected_doc) + 1) if (expected_doc and expected_doc in dep_docs) else None
        per_sample_rows.append({
            "query_id": r["query_id"],
            "category": r["category"],
            "user_role": r["user_role"],
            "in_domain": r["in_domain"],
            "classified_intent": r["classified_intent"],
            "expected_document_id": expected_doc or "NONE",
            "deployed_top1_doc": r["deployed_hits"][0]["document_id"] if r["deployed_hits"] else "NONE",
            "deployed_top1_sim": r["deployed_hits"][0]["similarity"] if r["deployed_hits"] else 0.0,
            "raw_top1_doc": r["raw_hits"][0]["document_id"] if r["raw_hits"] else "NONE",
            "raw_top1_sim": r["raw_hits"][0]["similarity"] if r["raw_hits"] else 0.0,
            "deployed_rank_of_expected": rank_found if rank_found is not None else "MISS",
            "hit_at_4_deployed": (rank_found is not None and rank_found <= 4) if r["in_domain"] else (len(r["deployed_hits"]) == 0),
        })

    metrics_payload = {
        "in_domain_queries": len(in_domain_rows),
        "out_of_domain_queries": len(ood_rows),
        "deployed_retrieval": deployed_metrics,
        "unfiltered_retrieval": raw_metrics,
        "mean_in_domain_top1_cosine_similarity": round(float(np.mean(in_domain_top1_sims)), 4) if in_domain_top1_sims else 0.0,
        "mean_ood_raw_top1_cosine_similarity": round(float(np.mean(raw_ood_sims)), 4) if raw_ood_sims else 0.0,
        "out_of_domain_false_retrieval_rate_unfiltered": round(raw_ood_fpr, 4),
        "out_of_domain_false_retrieval_rate_deployed": round(deployed_ood_fpr, 4),
        "rbac_and_quarantine_forbidden_leaks": forbidden_leaks,
        "multi_student_isolation": isolation_summary,
    }

    report = build_standard_report(
        experiment_name="CareerBridge RAG Retrieval & Multi-Student Isolation Evaluation",
        model_name="Xenova/all-MiniLM-L6-v2 (384-d cosine pgvector)",
        model_version="@xenova/transformers ^2.17.2 (pretrained, un-finetuned)",
        model_origin="Pretrained & Integrated",
        dataset_name="CareerBridge_RAG_Retrieval_Benchmark_v1",
        dataset_source="Manually authored & verified against database/seeds/seed_rag_knowledge.js",
        evaluated_samples=len(query_results),
        status="EVALUATED",
        metrics=metrics_payload,
        configuration={
            "k_values_tested": k_values,
            "embedding_dimension": 384,
            "platform_min_similarity": 0.40,
            "technical_min_similarity": 0.48,
            "pgvector_distance_operator": "<=> (cosine distance)",
        },
        limitations=[
            "Knowledge corpus consists of 7 active documents (6 student, 1 admin) plus 2 quarantined/deleted test records.",
            "Because each in-domain query targets 1 canonical source document, Hit Rate@K equals Recall@K.",
            "Out-of-domain queries covering unseen software technologies still pass regex tech signals and depend strictly on cosine similarity cutoffs (0.48) to suppress unrelated chunks.",
        ],
        visualizations=[str(k_chart_path), ood_chart_path],
    )

    summary_rows = [
        {"metric": "Evaluated Queries (Total)", "value": len(query_results)},
        {"metric": "In-Domain Queries", "value": len(in_domain_rows)},
        {"metric": "Out-of-Domain / Restricted Queries", "value": len(ood_rows)},
        {"metric": "Deployed Hit Rate@1 / Recall@1", "value": deployed_metrics["per_k"]["K=1"]["hit_rate_at_k"]},
        {"metric": "Deployed Hit Rate@2 / Recall@2", "value": deployed_metrics["per_k"]["K=2"]["hit_rate_at_k"]},
        {"metric": "Deployed Hit Rate@3 / Recall@3", "value": deployed_metrics["per_k"]["K=3"]["hit_rate_at_k"]},
        {"metric": "Deployed Hit Rate@4 / Recall@4", "value": deployed_metrics["per_k"]["K=4"]["hit_rate_at_k"]},
        {"metric": "Deployed Hit Rate@5 / Recall@5", "value": deployed_metrics["per_k"]["K=5"]["hit_rate_at_k"]},
        {"metric": "Deployed MRR", "value": deployed_metrics["mrr"]},
        {"metric": "Unfiltered Hit Rate@1", "value": raw_metrics["per_k"]["K=1"]["hit_rate_at_k"]},
        {"metric": "Unfiltered MRR", "value": raw_metrics["mrr"]},
        {"metric": "Mean In-Domain Top-1 Similarity", "value": metrics_payload["mean_in_domain_top1_cosine_similarity"]},
        {"metric": "OOD False Retrieval Rate (Unfiltered)", "value": metrics_payload["out_of_domain_false_retrieval_rate_unfiltered"]},
        {"metric": "OOD False Retrieval Rate (Deployed)", "value": metrics_payload["out_of_domain_false_retrieval_rate_deployed"]},
        {"metric": "RBAC / Quarantine Leaks", "value": forbidden_leaks},
        {"metric": "PostgreSQL RLS Multi-Student Isolated", "value": isolation_summary["all_rls_strictly_isolated"]},
    ]

    save_experiment_outputs("rag_retrieval", report, summary_rows, per_sample_rows)
    print(json.dumps(metrics_payload, indent=2))


if __name__ == "__main__":
    main()
