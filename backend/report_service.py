"""Automatic PDF (ReportLab) and CSV report generation from stored analysis records."""

from __future__ import annotations

import base64
import csv
import io
import json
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


def _reconciled_counts(payload: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    counts = dict(payload.get("morphology_counts") or {})
    final_result = str(payload.get("final_result", "INCONCLUSIVE")).upper()
    if final_result == "NEGATIVE" and int(counts.get("Elongated") or 0) > 0:
        counts["Other"] = int(counts.get("Other") or 0) + int(counts.get("Elongated") or 0)
        counts["Elongated"] = 0
    return final_result, counts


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
    final_result, counts = _reconciled_counts(payload)
    exp = payload.get("explainability") or {}

    from xml.sax.saxutils import escape as _xml_escape

    def _p(text: Any, style: ParagraphStyle) -> Paragraph:
        return Paragraph(_xml_escape(str(text if text is not None else "")), style)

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
    body_style = ParagraphStyle("BodyCustom", parent=styles["Normal"], fontSize=9.0, leading=12.0, wordWrap="CJK")
    cell_style = ParagraphStyle("CellCustom", parent=styles["Normal"], fontSize=8.3, leading=11.0, wordWrap="CJK")
    cell_bold_style = ParagraphStyle("CellBoldCustom", parent=cell_style, fontName="Helvetica-Bold")
    header_cell_style = ParagraphStyle("HeaderCellCustom", parent=cell_bold_style, textColor=colors.white)
    warn_style = ParagraphStyle("WarnCustom", parent=styles["Normal"], fontSize=8.5, leading=11.5, textColor=colors.HexColor("#7a1f1f"), wordWrap="CJK")

    story = []
    # 1. App name & title
    story.append(Paragraph("Manyam Sickle Care AI — Experimental Blood Smear Analysis Report", title_style))
    story.append(Paragraph("Automated Research Screening & Explainability Summary (Not a Clinical Diagnosis)", body_style))
    story.append(Spacer(1, 8))

    # 2-4, 12-15. Metadata table
    preproc_note = (
        "Verified RGB [0, 255] -> 224x224 tensor parity (MobileNetV3Large + ValidatorV2)."
        if payload.get("training_preprocessing_verified")
        else "Unverified. Runtime tensor resizing is not proof of training-time parity."
    )
    meta_rows_raw = [
        ("Analysis ID", analysis_record["analysis_id"]),
        ("Analysis Timestamp (UTC)", analysis_record["created_at"]),
        ("Patient ID", patient_id or analysis_record.get("patient_id") or "Not provided"),
        ("Sample ID", sample_id or analysis_record.get("sample_id") or "Not provided"),
        ("Uploaded Image", f"{payload.get('image', 'N/A')} ({payload.get('image_width', '?')} x {payload.get('image_height', '?')} px)"),
        ("Model Architecture & Version", analysis_record["model_version"]),
        ("Training-time preprocessing", preproc_note),
        ("Human Review Status", human_review_status),
        ("Reviewer", reviewer_name or "Not recorded"),
        ("Reviewer Comments", reviewer_comments or "None recorded"),
    ]
    meta_rows = [[_p(k, cell_bold_style), _p(v, cell_style)] for k, v in meta_rows_raw]
    t_meta = Table(meta_rows, colWidths=[2.35 * inch, 4.65 * inch])
    t_meta.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f0f5f9")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_meta)

    # 6-9. Quality, Detection & Classification Summary (2-column wrapped table, 7.00 in total width)
    analysis_status = str(payload.get("analysis_status", final_result)).upper()
    decision_policy = payload.get("decision_policy") or {}
    policy_rule = decision_policy.get("rule") or "Positive if elongated count >= 1 or elongated ratio >= 5% among classified candidates; otherwise Negative."
    policy_status = decision_policy.get("status")
    policy_text = f"{policy_status}: {policy_rule}" if policy_status else policy_rule

    def _result_colors(val: str) -> tuple[str, str]:
        if val == "POSITIVE":
            return "#991b1b", "#fee2e2"
        if val == "NEGATIVE":
            return "#166534", "#dcfce7"
        return "#854d0e", "#fef9c3"

    res_fg, res_bg = _result_colors(final_result)
    status_fg, status_bg = _result_colors(analysis_status)
    res_val_style = ParagraphStyle("ResVal", parent=cell_bold_style, textColor=colors.HexColor(res_fg))
    status_val_style = ParagraphStyle("StatusVal", parent=cell_bold_style, textColor=colors.HexColor(status_fg))

    story.append(Paragraph(f"Screening Output ({_xml_escape(final_result)}): CNN Candidate Review", h2_style))
    res_rows = [
        [_p("Metric", header_cell_style), _p("Value", header_cell_style)],
        [_p("Final Result", cell_bold_style), _p(final_result, res_val_style)],
        [_p("Analysis Status", cell_bold_style), _p(analysis_status, status_val_style)],
        [_p("Decision Policy", cell_bold_style), _p(policy_text, cell_style)],
        [_p("Image Quality Status (Advisory)", cell_bold_style), _p(stats["quality_status"], cell_style)],
        [_p("Localizer Candidates (not RBC counts)", cell_bold_style), _p(payload.get("detected_candidates", 0), cell_style)],
        [_p("Classified Candidates", cell_bold_style), _p(payload.get("classified_candidates", 0), cell_style)],
        [_p("Unclassified Candidates", cell_bold_style), _p(payload.get("unclassified_candidates", 0), cell_style)],
        [_p("CNN Circular Candidates", cell_bold_style), _p(counts.get("Circular", 0), cell_style)],
        [_p("CNN Elongated Candidates", cell_bold_style), _p(counts.get("Elongated", 0), cell_style)],
        [_p("CNN Other Candidates", cell_bold_style), _p(counts.get("Other", 0), cell_style)],
        [_p("Mean Validator Score", cell_bold_style), _p(stats["mean_rbc_score"], cell_style)],
        [_p("Mean CNN Max Probability", cell_bold_style), _p(stats["mean_morph_conf"], cell_style)],
        [_p("CNN Confidence Range (Min - Max)", cell_bold_style), _p(f"{stats['min_morph_conf']} - {stats['max_morph_conf']}", cell_style)],
    ]
    t_res = Table(res_rows, colWidths=[2.65 * inch, 4.35 * inch], repeatRows=1)
    t_res.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f2c4c")),
        ("BACKGROUND", (0, 1), (0, -1), colors.HexColor("#f8fafc")),
        ("BACKGROUND", (1, 1), (1, 1), colors.HexColor(res_bg)),
        ("BACKGROUND", (1, 2), (1, 2), colors.HexColor(status_bg)),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_res)

    # 5, 10, 11. Original image, Grad-CAM heatmap, Overlay comparison, and Cropped Cell Grid
    story.append(Paragraph("Visual Inspection & Grad-CAM Explainability", h2_style))
    if exp.get("available"):
        story.append(Paragraph(
            f"Target Layer: <b>{_xml_escape(str(exp.get('target_layer', 'N/A')))}</b> · "
            f"Top Explained Cell: <b>{_xml_escape(str(exp.get('dominant_predicted_class', 'N/A')))}</b> "
            f"({_xml_escape(str(exp.get('dominant_confidence_percent', 'N/A')))}%) · "
            f"Cells Explained: {_xml_escape(str(exp.get('cells_explained_count', 0)))}",
            body_style,
        ))
        story.append(Spacer(1, 5))
        orig_bytes = _decode_data_url_bytes(exp.get("original_image"))
        heat_bytes = _decode_data_url_bytes(exp.get("heatmap_image"))
        over_bytes = _decode_data_url_bytes(exp.get("overlay_image") or exp.get("annotated_preview"))
        img_cells = []
        cap_cells = []
        for label, b in [("Original Smear Image", orig_bytes), ("Grad-CAM Heatmap", heat_bytes), ("Annotated + Overlay View", over_bytes)]:
            if b:
                img_cells.append(RLImage(io.BytesIO(b), width=2.15 * inch, height=2.15 * inch, kind="proportional"))
            else:
                img_cells.append(Paragraph("Not available", body_style))
            cap_cells.append(Paragraph(f"<b>{label}</b>", body_style))
        t_img = Table([img_cells, cap_cells], colWidths=[2.33 * inch, 2.33 * inch, 2.34 * inch])
        t_img.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("PADDING", (0, 0), (-1, -1), 3)]))
        story.append(t_img)

        cell_cards = exp.get("cell_explanations") or []
        if cell_cards:
            story.append(Spacer(1, 8))
            story.append(Paragraph("Top Explained Individual Cell Patches (Cropped Grad-CAM Grid)", body_style))
            story.append(Spacer(1, 4))
            grid_rows = [[_p("Cell Crop", header_cell_style), _p("Grad-CAM Overlay", header_cell_style), _p("Cell Classification & Location", header_cell_style)]]
            for card in cell_cards[:8]:
                crop_b = _decode_data_url_bytes(card.get("original_crop") or card.get("crop_image"))
                ov_b = _decode_data_url_bytes(card.get("overlay_crop") or card.get("overlay_image"))
                crop_el = RLImage(io.BytesIO(crop_b), width=1.15 * inch, height=1.15 * inch, kind="proportional") if crop_b else _p("N/A", cell_style)
                ov_el = RLImage(io.BytesIO(ov_b), width=1.15 * inch, height=1.15 * inch, kind="proportional") if ov_b else _p("N/A", cell_style)
                pred_cls = _xml_escape(str(card.get("predicted_class", "N/A")))
                conf_pct = _xml_escape(str(card.get("confidence_percent", "N/A")))
                safety_txt = _xml_escape(str(card.get("safety_result", "N/A")))
                cx = _xml_escape(str(card.get("x", "?")))
                cy = _xml_escape(str(card.get("y", "?")))
                csize = _xml_escape(str(card.get("crop_size", "?")))
                detail_p = Paragraph(
                    f"<b>Cell #{_xml_escape(str(card.get('cell_id', '?')))}</b> · "
                    f"Class: <b>{pred_cls}</b> ({conf_pct}%)<br/>"
                    f"Center: ({cx}, {cy}) · Crop Size: {csize} px<br/>"
                    f"Review Flag: {safety_txt}",
                    cell_style,
                )
                grid_rows.append([crop_el, ov_el, detail_p])
            t_grid = Table(grid_rows, colWidths=[1.35 * inch, 1.35 * inch, 4.30 * inch], repeatRows=1)
            t_grid.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f2c4c")),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("ALIGN", (0, 1), (1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(t_grid)
    else:
        story.append(Paragraph(f"Grad-CAM visualizations unavailable: {_xml_escape(str(exp.get('reason', 'No classified RBC candidates.')))}", body_style))

    # 16. Doctor consultation guidance (for positive/sickle findings) & clinical disclaimer
    image_pred = ((payload.get("image_cnn_prediction") or {}).get("prediction") or "")
    has_sickle_signal = (
        final_result == "POSITIVE"
        or (final_result not in {"POSITIVE", "NEGATIVE"} and (int(counts.get("Elongated") or 0) > 0 or str(image_pred).lower() == "positive"))
    )
    if has_sickle_signal:
        story.append(Spacer(1, 8))
        consult_box = Table(
            [[Paragraph(
                "<b>DOCTOR CONSULTATION REQUIRED:</b> If sickle cell features are present or suspected, "
                "the patient must seek a qualified doctor's consultation promptly for confirmatory laboratory "
                "testing (such as HPLC or hemoglobin electrophoresis) and clinical care.",
                warn_style,
            )]],
            colWidths=[7.0 * inch],
        )
        consult_box.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#fef2f2")),
            ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#dc2626")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(consult_box)
    story.append(Spacer(1, 8))
    disclaimer_box = Table(
        [[Paragraph(
            "<b>CLINICAL DISCLAIMER:</b> This report is generated by an experimental research prototype "
            "(Manyam Sickle Care AI). Candidate counts, morphology labels, and Grad-CAM heatmaps are "
            "provisional research outputs and are NOT a confirmed medical diagnosis of sickle cell disease "
            "or any other condition. Qualified laboratory and clinical expert review is mandatory.",
            warn_style,
        )]],
        colWidths=[7.0 * inch],
    )
    disclaimer_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#fdf2f2")),
        ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#cbd5e1")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(disclaimer_box)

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
    _, counts = _reconciled_counts(payload)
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
        "cnn_circular_candidates": counts.get("Circular", 0),
        "cnn_elongated_candidates": counts.get("Elongated", 0),
        "cnn_other_candidates": counts.get("Other", 0),
        "analysis_status": payload.get("analysis_status", "INCONCLUSIVE"),
        "final_result": payload.get("final_result", "INCONCLUSIVE"),
        "decision_policy_rule": (payload.get("decision_policy") or {}).get("rule", ""),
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
