"""Research analytics aggregation and CSV/PDF export from actual SQLite records."""

from __future__ import annotations

import csv
import io
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from report_store import _connect, init_db
from security_store import init_security_db, list_model_versions

BASE_DIR = Path(__file__).resolve().parent
MODELS_ROOT = BASE_DIR / "models"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_model_performance_records() -> dict[str, Any]:
    """Load genuine held-out test evaluation metrics saved during Phase 4."""
    p4_eval_path = MODELS_ROOT / "evaluation_metrics.json"
    base_eval_path = MODELS_ROOT / "baseline" / "existing_pipeline_test_eval.json"
    splits_path = MODELS_ROOT / "dataset_splits.json"
    gen_path = MODELS_ROOT / "best_model" / "generalization_and_calibration.json"

    splits = json.loads(splits_path.read_text(encoding="utf-8")) if splits_path.is_file() else {}
    p4_eval = json.loads(p4_eval_path.read_text(encoding="utf-8")) if p4_eval_path.is_file() else {}
    base_eval = json.loads(base_eval_path.read_text(encoding="utf-8")) if base_eval_path.is_file() else {}
    gen_eval = json.loads(gen_path.read_text(encoding="utf-8")) if gen_path.is_file() else {}

    test_counts = (splits.get("counts") or {}).get("test") or {}
    dataset_split = (
        f"Held-out test split ({test_counts['total']} images: "
        f"{test_counts['Negative']} Negative, {test_counts['Positive']} Positive)"
        if all(key in test_counts for key in ("total", "Negative", "Positive"))
        else "Held-out test split metadata unavailable"
    )
    eval_date = "2026-12-16"

    models_table = []
    if base_eval.get("metrics_thr_0.25"):
        m = base_eval["metrics_thr_0.25"]
        models_table.append({
            "model_name": "Existing Pipeline Baseline (thr=0.25)",
            "dataset_split": dataset_split,
            "evaluation_date": eval_date,
            "accuracy": m.get("accuracy"),
            "precision": m.get("precision"),
            "recall": m.get("recall"),
            "specificity": m.get("specificity"),
            "f1": m.get("f1"),
            "roc_auc": m.get("roc_auc"),
            "confusion_matrix": {"tn": m.get("tn"), "fp": m.get("fp"), "fn": m.get("fn"), "tp": m.get("tp")},
            "per_class": "Not evaluated",
        })

    for key, label in [
        ("Baseline_Custom_CNN", "Baseline Custom CNN (thr=0.50)"),
        ("Improved_Custom_CNN", "Improved Custom CNN (thr=0.50)"),
        ("MobileNetV2_Transfer_Learning", "MobileNetV2 Transfer Learning (thr=0.50)"),
    ]:
        if key in p4_eval:
            m = p4_eval[key]
            models_table.append({
                "model_name": label,
                "dataset_split": dataset_split,
                "evaluation_date": eval_date,
                "accuracy": m.get("accuracy"),
                "precision": m.get("precision"),
                "recall": m.get("recall"),
                "specificity": m.get("specificity"),
                "f1": m.get("f1"),
                "roc_auc": m.get("roc_auc"),
                "confusion_matrix": {"tn": m.get("tn"), "fp": m.get("fp"), "fn": m.get("fn"), "tp": m.get("tp")},
                "per_class": m.get("per_class", "Not evaluated"),
            })

    if gen_eval.get("val_tuned_test_metrics"):
        tm = gen_eval["val_tuned_test_metrics"]
        models_table.append({
            "model_name": f"MobileNetV2 Transfer Learning (val-tuned thr={tm.get('threshold')})",
            "dataset_split": dataset_split,
            "evaluation_date": eval_date,
            "accuracy": tm.get("accuracy"),
            "precision": tm.get("precision"),
            "recall": tm.get("recall"),
            "specificity": tm.get("specificity"),
            "f1": tm.get("f1"),
            "roc_auc": (p4_eval.get("MobileNetV2_Transfer_Learning") or {}).get("roc_auc"),
            "confusion_matrix": {"tn": tm.get("tn"), "fp": tm.get("fp"), "fn": tm.get("fn"), "tp": tm.get("tp")},
            "per_class": "Not evaluated",
        })

    return {
        "available": len(models_table) > 0,
        "dataset_version": splits.get("dataset_version", "Not available"),
        "dataset_split": dataset_split,
        "limitation_note": (
            "Metrics are from the deduplicated Kaggle image-level held-out test split (85 smears). "
            "Existing 3-class RBC morphology classifier cell-level ground truth is not present in this archive."
        ),
        "models": models_table,
    }


def compute_research_analytics(
    date_from: str | None = None,
    date_to: str | None = None,
    model_version: str | None = None,
    morphology_class: str | None = None,
    image_quality: str | None = None,
    review_status: str | None = None,
    patient_or_sample: str | None = None,
) -> dict[str, Any]:
    init_db()
    init_security_db()

    clauses = []
    params: list[Any] = []
    if date_from:
        clauses.append("substr(ar.created_at, 1, 10) >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("substr(ar.created_at, 1, 10) <= ?")
        params.append(date_to)
    if model_version and model_version != "All":
        clauses.append("ar.model_version = ?")
        params.append(model_version)
    if review_status and review_status != "All":
        clauses.append("ar.review_status = ?")
        params.append(review_status)
    if image_quality and image_quality != "All":
        if image_quality == "Quality Passed":
            clauses.append("ar.image_quality_status = 'Quality Passed'")
        elif image_quality == "Quality Review":
            clauses.append("ar.image_quality_status LIKE 'Quality Review%'")
        elif image_quality == "No Detections":
            clauses.append("ar.detected_candidates = 0")
    if patient_or_sample and patient_or_sample.strip():
        like = f"%{patient_or_sample.strip().lower()}%"
        clauses.append("(LOWER(COALESCE(ar.patient_id, '')) LIKE ? OR LOWER(COALESCE(ar.sample_id, '')) LIKE ?)")
        params.extend([like, like])
    if morphology_class and morphology_class != "All":
        clauses.append(
            "EXISTS (SELECT 1 FROM model_predictions mp WHERE mp.analysis_id = ar.analysis_id AND mp.original_morphology = ?)"
        )
        params.append(morphology_class)

    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""

    with _connect() as conn:
        analyses = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT ar.analysis_id, ar.created_at, ar.patient_id, ar.sample_id,
                       ar.model_name, ar.model_version, ar.prediction_category,
                       ar.detected_candidates, ar.classified_candidates, ar.unclassified_candidates,
                       ar.image_quality_status, ar.review_status
                FROM analysis_records ar
                {where}
                ORDER BY ar.created_at ASC
                """,
                params,
            ).fetchall()
        ]

        aids = [a["analysis_id"] for a in analyses]
        preds: list[dict[str, Any]] = []
        reviews: list[dict[str, Any]] = []
        if aids:
            ph = ",".join("?" for _ in aids)
            preds = [
                dict(r)
                for r in conn.execute(
                    f"SELECT * FROM model_predictions WHERE analysis_id IN ({ph})",
                    aids,
                ).fetchall()
            ]
            reviews = [
                dict(r)
                for r in conn.execute(
                    f"SELECT * FROM review_records WHERE analysis_id IN ({ph}) ORDER BY reviewed_at ASC",
                    aids,
                ).fetchall()
            ]

    # Active model version from registry
    versions = list_model_versions()
    active_morph = next(
        (v for v in versions if v["model_role"] == "morphology_classifier" and v["deployment_status"] == "active"),
        None,
    )
    deployed_version = (
        f"{active_morph['version_id']} ({active_morph['model_name']})"
        if active_morph else "Not configured"
    )

    # Overview counts
    total_analyses = len(analyses)
    distinct_samples = sorted({a["sample_id"] for a in analyses if a.get("sample_id")})
    total_samples = len(distinct_samples)
    total_detected = sum(int(a["detected_candidates"]) for a in analyses)
    total_classified = sum(int(a["classified_candidates"]) for a in analyses)
    total_unclassified = sum(int(a["unclassified_candidates"]) for a in analyses)

    reviewed_analyses = sum(1 for a in analyses if a["review_status"] != "Pending Expert Review")
    pending_analyses = total_analyses - reviewed_analyses

    dates = [a["created_at"][:10] for a in analyses]
    actual_date_range = {
        "from": min(dates) if dates else None,
        "to": max(dates) if dates else None,
    }

    # Dataset analytics
    sample_counts = Counter(a["sample_id"] or "Unassigned" for a in analyses)
    quality_counts = Counter(
        "Quality Passed" if a["image_quality_status"] == "Quality Passed"
        else ("No Detections" if int(a["detected_candidates"]) == 0 else "Quality Review")
        for a in analyses
    )
    time_series_map: dict[str, dict[str, Any]] = defaultdict(lambda: {"date": "", "analyses": 0, "detected": 0, "classified": 0})
    for a in analyses:
        d = a["created_at"][:10]
        time_series_map[d]["date"] = d
        time_series_map[d]["analyses"] += 1
        time_series_map[d]["detected"] += int(a["detected_candidates"])
        time_series_map[d]["classified"] += int(a["classified_candidates"])

    # RBC Morphology analytics (using exact trained model classes: Circular, Elongated, Other)
    filtered_preds = (
        [p for p in preds if p["original_morphology"] == morphology_class]
        if morphology_class and morphology_class != "All"
        else preds
    )
    morph_counts = Counter(p["original_morphology"] for p in filtered_preds)
    supported_classes = ["Circular", "Elongated", "Other"]
    classified_total = sum(morph_counts.get(c, 0) for c in supported_classes)

    morphology_distribution = [
        {
            "name": cls,
            "count": morph_counts.get(cls, 0),
            "percent": round(morph_counts.get(cls, 0) / classified_total * 100.0, 2) if classified_total else 0.0,
        }
        for cls in supported_classes
    ]

    conf_buckets = {"<50%": 0, "50-69%": 0, "70-84%": 0, "85-94%": 0, "95-100%": 0}
    conf_tiers = {"High (>=85%)": 0, "Medium (60-84.9%)": 0, "Low (<60%)": 0}
    for p in filtered_preds:
        c = p.get("original_confidence_pct")
        if c is None:
            continue
        c = float(c)
        if c < 50:
            conf_buckets["<50%"] += 1
        elif c < 70:
            conf_buckets["50-69%"] += 1
        elif c < 85:
            conf_buckets["70-84%"] += 1
        elif c < 95:
            conf_buckets["85-94%"] += 1
        else:
            conf_buckets["95-100%"] += 1

        if c >= 85:
            conf_tiers["High (>=85%)"] += 1
        elif c >= 60:
            conf_tiers["Medium (60-84.9%)"] += 1
        else:
            conf_tiers["Low (<60%)"] += 1

    # Human review analytics (separate from AI predictions)
    agreement_counts = Counter(rv["ai_agreement"] for rv in reviews)
    review_ts_map: dict[str, int] = defaultdict(int)
    total_cell_corrections = 0
    for rv in reviews:
        review_ts_map[rv["reviewed_at"][:10]] += 1
        try:
            corrs = json.loads(rv.get("cell_corrections_json") or "[]")
            total_cell_corrections += len(corrs)
        except Exception:
            pass

    return {
        "generated_at": _utc_now(),
        "applied_filters": {
            "date_from": date_from or None,
            "date_to": date_to or None,
            "model_version": model_version or "All",
            "morphology_class": morphology_class or "All",
            "image_quality": image_quality or "All",
            "review_status": review_status or "All",
            "patient_or_sample": patient_or_sample or None,
        },
        "actual_date_range": actual_date_range,
        "overview": {
            "total_analyses": total_analyses,
            "total_samples": total_samples,
            "total_detected_rbcs": total_detected,
            "total_classified_rbcs": total_classified,
            "total_unclassified_rbcs": total_unclassified,
            "total_reviewed_analyses": reviewed_analyses,
            "total_pending_reviews": pending_analyses,
            "deployed_model_version": deployed_version,
        },
        "dataset_analytics": {
            "sample_distribution": [{"name": k, "count": v} for k, v in sample_counts.most_common(12)],
            "quality_distribution": [{"name": k, "count": v} for k, v in quality_counts.items()],
            "classified_vs_unclassified": [
                {"name": "Classified RBCs", "count": total_classified},
                {"name": "Unclassified RBCs", "count": total_unclassified},
            ],
            "review_split": [
                {"name": "Reviewed", "count": reviewed_analyses},
                {"name": "Pending Review", "count": pending_analyses},
            ],
            "analyses_over_time": [time_series_map[d] for d in sorted(time_series_map.keys())],
        },
        "morphology_analytics": {
            "class_distribution": morphology_distribution,
            "unclassified_count": morph_counts.get("Not Classified", 0),
            "confidence_histogram": [{"bucket": k, "count": v} for k, v in conf_buckets.items()],
            "confidence_tiers": [{"tier": k, "count": v} for k, v in conf_tiers.items()],
            "note": "RBC morphology counts reflect cell-level predictions only and must not be interpreted as patient-level sickle cell disease prevalence.",
        },
        "model_performance": _load_model_performance_records(),
        "model_versions_history": [
            {
                "version_id": v["version_id"],
                "model_name": v["model_name"],
                "model_role": v["model_role"],
                "validation_status": v["validation_status"],
                "deployment_status": v["deployment_status"],
                "created_at": v["created_at"],
            }
            for v in versions
        ],
        "human_review_analytics": {
            "total_reviews_submitted": len(reviews),
            "reviewed_analyses": reviewed_analyses,
            "pending_reviews": pending_analyses,
            "confirmed": agreement_counts.get("Confirmed", 0),
            "disagreed": agreement_counts.get("Disagreed", 0),
            "inconclusive": agreement_counts.get("Uncertain", 0),
            "per_cell_corrections_count": total_cell_corrections,
            "reviews_over_time": [{"date": d, "reviews": review_ts_map[d]} for d in sorted(review_ts_map.keys())],
        },
    }


def export_analytics_csv(analytics: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Manyam Sickle Care AI — Research Analytics Export"])
    writer.writerow(["Generated At (UTC)", analytics["generated_at"]])
    writer.writerow(["Actual Date Range", f"{analytics['actual_date_range']['from'] or 'N/A'} to {analytics['actual_date_range']['to'] or 'N/A'}"])
    writer.writerow(["Applied Filters", json.dumps(analytics["applied_filters"])])
    writer.writerow([])

    writer.writerow(["OVERVIEW METRIC", "VALUE"])
    for k, v in analytics["overview"].items():
        writer.writerow([k, v])
    writer.writerow([])

    writer.writerow(["MORPHOLOGY CLASS", "COUNT", "PERCENT (%)"])
    for row in analytics["morphology_analytics"]["class_distribution"]:
        writer.writerow([row["name"], row["count"], row["percent"]])
    writer.writerow(["Unclassified", analytics["morphology_analytics"]["unclassified_count"], "N/A"])
    writer.writerow([])

    writer.writerow(["HUMAN REVIEW METRIC", "VALUE"])
    for k, v in analytics["human_review_analytics"].items():
        if k != "reviews_over_time":
            writer.writerow([k, v])
    return buf.getvalue()


def export_analytics_pdf(analytics: dict[str, Any]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=0.6 * inch, rightMargin=0.6 * inch, topMargin=0.55 * inch, bottomMargin=0.55 * inch)
    styles = getSampleStyleSheet()
    title_s = ParagraphStyle("AnTitle", parent=styles["Heading1"], fontSize=15, textColor=colors.HexColor("#0f2c4c"), spaceAfter=4)
    h2_s = ParagraphStyle("AnH2", parent=styles["Heading2"], fontSize=11.5, textColor=colors.HexColor("#0d5c63"), spaceBefore=10, spaceAfter=4)
    body_s = ParagraphStyle("AnBody", parent=styles["Normal"], fontSize=9, leading=12)

    ov = analytics["overview"]
    dr = analytics["actual_date_range"]
    story = [
        Paragraph("Manyam Sickle Care AI — Research Analytics Summary", title_s),
        Paragraph(f"Generated (UTC): {analytics['generated_at']} | Date Range: {dr['from'] or 'N/A'} to {dr['to'] or 'N/A'} | Analyses: {ov['total_analyses']} | Samples: {ov['total_samples']}", body_s),
        Paragraph(f"Filters: {json.dumps(analytics['applied_filters'])}", body_s),
        Spacer(1, 8),
        Paragraph("1. Overview Metrics (Actual Database Records)", h2_s),
    ]

    ov_rows = [["Metric", "Value"]] + [[k.replace("_", " ").title(), str(v)] for k, v in ov.items()]
    t_ov = Table(ov_rows, colWidths=[3.0 * inch, 3.8 * inch])
    t_ov.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f2c4c")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_ov)

    story.append(Paragraph("2. RBC Morphology Distribution", h2_s))
    m_rows = [["Class", "Count", "Percent (%)"]] + [
        [r["name"], str(r["count"]), f"{r['percent']}%"] for r in analytics["morphology_analytics"]["class_distribution"]
    ] + [["Unclassified", str(analytics["morphology_analytics"]["unclassified_count"]), "N/A"]]
    t_m = Table(m_rows, colWidths=[2.6 * inch, 2.1 * inch, 2.1 * inch])
    t_m.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0d5c63")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_m)

    hr = analytics["human_review_analytics"]
    story.append(Paragraph("3. Human Review Summary (Separate from AI Predictions)", h2_s))
    story.append(Paragraph(
        f"Reviewed Analyses: {hr['reviewed_analyses']} | Pending: {hr['pending_reviews']} | "
        f"Confirmed: {hr['confirmed']} | Disagreed: {hr['disagreed']} | Inconclusive: {hr['inconclusive']} | "
        f"Per-Cell Corrections Recorded: {hr['per_cell_corrections_count']}",
        body_s,
    ))
    story.append(Spacer(1, 8))
    story.append(Paragraph(
        "<b>Note:</b> RBC morphology counts reflect cell-level predictions on uploaded smears and do not represent patient-level sickle cell disease prevalence.",
        body_s,
    ))

    doc.build(story)
    return buf.getvalue()
