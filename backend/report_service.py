"""Automatic PDF (ReportLab) and CSV report generation from stored analysis records."""

from __future__ import annotations

import base64
import csv
import io
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from report_store import (
    REPORTS_STORAGE_DIR,
    get_analysis,
    get_existing_report,
    save_report_metadata,
)


def _decode_data_url_bytes(data_url: str | None) -> bytes | None:
    if not data_url or "," not in data_url:
        return None
    try:
        return base64.b64decode(data_url.split(",", 1)[1])
    except Exception:
        return None


def _summarize_quality_and_confidence(payload: dict[str, Any]) -> dict[str, Any]:
    candidates = payload.get("candidates") or []
    if not candidates:
        return {
            "quality_status": "No RBC candidates detected",
            "quality_passed_count": 0,
            "quality_review_count": 0,
            "mean_morph_conf": "N/A",
            "min_morph_conf": "N/A",
            "max_morph_conf": "N/A",
            "mean_rbc_score": "N/A",
        }

    passed = sum(1 for c in candidates if c.get("Issues") == "None")
    review = len(candidates) - passed
    morph_scores = [float(c["Morphology Score (%)"]) for c in candidates if c.get("Morphology Score (%)") is not None]
    rbc_scores = [float(c["RBC Score (%)"]) for c in candidates if c.get("RBC Score (%)") is not None]

    if passed == len(candidates):
        q_status = "All candidates passed quality checks"
    elif passed > 0:
        q_status = f"Partial Quality Review ({passed}/{len(candidates)} passed, {review} flagged)"
    else:
        q_status = f"Quality Review Required ({review}/{len(candidates)} flagged)"

    return {
        "quality_status": q_status,
        "quality_passed_count": passed,
        "quality_review_count": review,
        "mean_morph_conf": f"{sum(morph_scores)/len(morph_scores):.2f}%" if morph_scores else "N/A",
        "min_morph_conf": f"{min(morph_scores):.2f}%" if morph_scores else "N/A",
        "max_morph_conf": f"{max(morph_scores):.2f}%" if morph_scores else "N/A",
        "mean_rbc_score": f"{sum(rbc_scores)/len(rbc_scores):.2f}%" if rbc_scores else "N/A",
    }


def _build_pdf_file(
    dest_path: Path,
    analysis_record: dict[str, Any],
    patient_id: str | None,
    sample_id: str | None,
    human_review_status: str,
    reviewer_name: str | None,
    reviewer_comments: str | None,
) -> None:
    payload = analysis_record["payload"]
    stats = _summarize_quality_and_confidence(payload)
    counts = payload.get("morphology_counts") or {}
    exp = payload.get("explainability") or {}

    doc = SimpleDocTemplate(
        str(dest_path),
        pagesize=A4,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleCustom", parent=styles["Heading1"], fontSize=16, textColor=colors.HexColor("#0f2c4c"), spaceAfter=4)
    h2_style = ParagraphStyle("H2Custom", parent=styles["Heading2"], fontSize=11.5, textColor=colors.HexColor("#0d5c63"), spaceBefore=10, spaceAfter=4)
    body_style = ParagraphStyle("BodyCustom", parent=styles["Normal"], fontSize=9.2, leading=12.5)
    warn_style = ParagraphStyle("WarnCustom", parent=styles["Normal"], fontSize=8.5, leading=11.5, textColor=colors.HexColor("#7a1f1f"), backColor=colors.HexColor("#fdf2f2"), borderPadding=6)

    story = []
    # 1. App name & title
    story.append(Paragraph("Manyam Sickle Care AI — Experimental Blood Smear Analysis Report", title_style))
    story.append(Paragraph("Automated Research Screening & Explainability Summary (Not a Clinical Diagnosis)", body_style))
    story.append(Spacer(1, 8))

    # 2-4, 12-15. Metadata table
    meta_rows = [
        ["Analysis ID", analysis_record["analysis_id"]],
        ["Analysis Timestamp (UTC)", analysis_record["created_at"]],
        ["Patient ID", patient_id or analysis_record.get("patient_id") or "Not provided"],
        ["Sample ID", sample_id or analysis_record.get("sample_id") or "Not provided"],
        ["Uploaded Image", f"{payload.get('image', 'N/A')} ({payload.get('image_width', '?')} x {payload.get('image_height', '?')} px)"],
        ["Model Architecture & Version", analysis_record["model_version"]],
        ["Training-time preprocessing", "Unverified. Runtime tensor resizing is not proof of training-time parity."],
        ["Human Review Status", human_review_status],
        ["Reviewer", reviewer_name or "Not recorded"],
        ["Reviewer Comments", reviewer_comments or "None recorded"],
    ]
    t_meta = Table(meta_rows, colWidths=[2.1 * inch, 4.9 * inch])
    t_meta.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f0f5f9")),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_meta)

    # 6-9. Quality, Detection & Classification Summary
    story.append(Paragraph("Inconclusive Research Output: CNN Candidate Review", h2_style))
    res_rows = [
        ["Metric", "Value", "Metric", "Value"],
        ["Final Result", str(payload.get("final_result", "INCONCLUSIVE")), "Analysis Status", str(payload.get("analysis_status", "INCONCLUSIVE"))],
        ["Image Quality Status", stats["quality_status"], "Localizer Candidates (not RBC counts)", str(payload.get("detected_candidates", 0))],
        ["Classified Candidates", str(payload.get("classified_candidates", 0)), "Unclassified Candidates", str(payload.get("unclassified_candidates", 0))],
        ["CNN Circular Candidates (provisional)", str(counts.get("Circular", 0)), "CNN Elongated Candidates (mapping unverified)", str(counts.get("Elongated", 0))],
        ["CNN Other Candidates (provisional)", str(counts.get("Other", 0)), "Final result", str(analysis.get("final_result", "INCONCLUSIVE"))],
        ["Mean Validator Score", stats["mean_rbc_score"], "Mean CNN Max Probability", stats["mean_morph_conf"]],
        ["CNN Confidence Range (Min - Max)", f"{stats['min_morph_conf']} - {stats['max_morph_conf']}", "Decision Policy", "Unavailable; no Positive/Negative result issued"],
    ]
    t_res = Table(res_rows, colWidths=[1.6 * inch, 1.9 * inch, 1.65 * inch, 1.85 * inch])
    t_res.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f2c4c")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 1), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.3),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_res)

    # 5, 10, 11. Original image, Grad-CAM heatmap, and Overlay comparison
    story.append(Paragraph("Visual Inspection & Grad-CAM Explainability", h2_style))
    if exp.get("available"):
        story.append(Paragraph(
            f"Target Layer: <b>{exp.get('target_layer', 'N/A')}</b> · "
            f"Top Explained Cell: <b>{exp.get('dominant_predicted_class', 'N/A')}</b> "
            f"({exp.get('dominant_confidence_percent', 'N/A')}%) · "
            f"Cells Explained: {exp.get('cells_explained_count', 0)}",
            body_style,
        ))
        story.append(Spacer(1, 5))
        orig_bytes = _decode_data_url_bytes(exp.get("original_image"))
        heat_bytes = _decode_data_url_bytes(exp.get("heatmap_image"))
        over_bytes = _decode_data_url_bytes(exp.get("overlay_image"))
        img_cells = []
        cap_cells = []
        for label, b in [("Original Smear Image", orig_bytes), ("Grad-CAM Heatmap", heat_bytes), ("Original + Overlay Comparison", over_bytes)]:
            if b:
                img_cells.append(RLImage(io.BytesIO(b), width=2.15 * inch, height=2.15 * inch, kind="proportional"))
            else:
                img_cells.append(Paragraph("Not available", body_style))
            cap_cells.append(Paragraph(f"<b>{label}</b>", body_style))
        t_img = Table([img_cells, cap_cells], colWidths=[2.33 * inch, 2.33 * inch, 2.33 * inch])
        t_img.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("PADDING", (0, 0), (-1, -1), 3)]))
        story.append(t_img)
    else:
        story.append(Paragraph(f"Grad-CAM visualizations unavailable: {exp.get('reason', 'No classified RBC candidates.')}", body_style))

    # 16. Clinical disclaimer
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "<b>CLINICAL DISCLAIMER:</b> This report is generated by an experimental research prototype "
        "(Manyam Sickle Care AI). Candidate counts, morphology labels, and Grad-CAM heatmaps are "
        "provisional research outputs and are NOT a confirmed medical diagnosis of sickle cell disease "
        "or any other condition. Qualified laboratory and clinical expert review is mandatory.",
        warn_style,
    ))

    doc.build(story)


def _build_csv_summary(
    dest_path: Path,
    analysis_record: dict[str, Any],
    patient_id: str | None,
    sample_id: str | None,
    human_review_status: str,
    reviewer_name: str | None,
    reviewer_comments: str | None,
) -> None:
    payload = analysis_record["payload"]
    stats = _summarize_quality_and_confidence(payload)
    counts = payload.get("morphology_counts") or {}
    row = {
        "analysis_id": analysis_record["analysis_id"],
        "patient_id": patient_id or analysis_record.get("patient_id") or "Not provided",
        "sample_id": sample_id or analysis_record.get("sample_id") or "Not provided",
        "image_filename": payload.get("image", "N/A"),
        "analysis_timestamp": analysis_record["created_at"],
        "image_quality_status": stats["quality_status"],
        "localizer_candidate_count_not_rbc_count": payload.get("detected_candidates", 0),
        "classified_localizer_candidates": payload.get("classified_candidates", 0),
        "unclassified_localizer_candidates": payload.get("unclassified_candidates", 0),
        "cnn_circular_candidates_provisional": counts.get("Circular", 0),
        "cnn_elongated_candidates_mapping_unverified": counts.get("Elongated", 0),
        "cnn_other_candidates_provisional": counts.get("Other", 0),
        "analysis_status": payload.get("analysis_status", "INCONCLUSIVE"),
        "final_result": payload.get("final_result", "INCONCLUSIVE"),
        "mean_cnn_max_probability_pct": stats["mean_morph_conf"],
        "mean_rbc_validator_score_pct": stats["mean_rbc_score"],
        "model_version": analysis_record["model_version"],
        "human_review_status": human_review_status,
        "reviewer_name": reviewer_name or "Not recorded",
        "reviewer_comments": reviewer_comments or "None",
    }
    with open(dest_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row.keys()))
        writer.writeheader()
        writer.writerow(row)


def _build_csv_cells(
    dest_path: Path,
    analysis_record: dict[str, Any],
    patient_id: str | None,
) -> None:
    payload = analysis_record["payload"]
    candidates = payload.get("candidates") or []
    fieldnames = [
        "analysis_id",
        "patient_id",
        "image_filename",
        "cell_id",
        "x",
        "y",
        "crop_size",
        "localization_score",
        "rbc_validator_score_pct",
        "cnn_provisional_argmax_class",
        "cnn_class_probabilities",
        "morphology_confidence_pct",
        "safety_result",
        "quality_issues",
        "expert_review_required",
    ]
    pid = patient_id or analysis_record.get("patient_id") or "Not provided"
    img_name = payload.get("image", "N/A")
    with open(dest_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for c in candidates:
            writer.writerow({
                "analysis_id": analysis_record["analysis_id"],
                "patient_id": pid,
                "image_filename": img_name,
                "cell_id": c.get("Cell ID", "N/A"),
                "x": c.get("X", "N/A"),
                "y": c.get("Y", "N/A"),
                "crop_size": c.get("Crop Size", "N/A"),
                "localization_score": c.get("Localization Score", "N/A"),
                "rbc_validator_score_pct": c["RBC Score (%)"] if c.get("RBC Score (%)") is not None else "N/A",
                "cnn_provisional_argmax_class": c.get("Morphology", "Not Classified"),
                "cnn_class_probabilities": json.dumps(c.get("CNN Class Probabilities"), sort_keys=True),
                "morphology_confidence_pct": c["Morphology Score (%)"] if c.get("Morphology Score (%)") is not None else "N/A",
                "safety_result": c.get("Safety Result", "Review Required"),
                "quality_issues": c.get("Issues", "None"),
                "expert_review_required": c.get("Expert Review Required", True),
            })


def generate_report(
    analysis_id: str,
    report_type: str,
    patient_id: str | None = None,
    sample_id: str | None = None,
    human_review_status: str = "Pending Expert Review",
    reviewer_name: str | None = None,
    reviewer_comments: str | None = None,
) -> dict[str, Any]:
    if report_type not in {"pdf", "csv_summary", "csv_cells"}:
        raise ValueError(f"Unsupported report_type: {report_type}")

    analysis_record = get_analysis(analysis_id)
    if analysis_record is None:
        raise KeyError(f"Analysis ID '{analysis_id}' not found")

    existing = get_existing_report(analysis_id, report_type)
    if existing is not None:
        return {**existing, "duplicate_prevented": True}

    ext = "pdf" if report_type == "pdf" else "csv"
    filename = f"manyam_{report_type}_{analysis_id[:8]}.{ext}"
    dest_path = (REPORTS_STORAGE_DIR / filename).resolve()

    if report_type == "pdf":
        _build_pdf_file(dest_path, analysis_record, patient_id, sample_id, human_review_status, reviewer_name, reviewer_comments)
    elif report_type == "csv_summary":
        _build_csv_summary(dest_path, analysis_record, patient_id, sample_id, human_review_status, reviewer_name, reviewer_comments)
    else:
        _build_csv_cells(dest_path, analysis_record, patient_id)

    saved = save_report_metadata(
        analysis_id=analysis_id,
        report_type=report_type,
        filename=filename,
        file_path=dest_path,
        model_version=analysis_record["model_version"],
        human_review_status=human_review_status,
        reviewer_name=reviewer_name,
        reviewer_comments=reviewer_comments,
    )
    return {**saved, "duplicate_prevented": False}
