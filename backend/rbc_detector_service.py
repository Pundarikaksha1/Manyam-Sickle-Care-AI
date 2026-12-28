"""PHASE 2.2 — Pluggable YOLOv8n Single-Class RBC Object Detector Service.

Provides:
1. Optional Ultralytics YOLOv8n (``yolov8n_rbc.pt``) inference when trained and verified
   single-class ``RBC`` weights exist.
2. Honest status reporting and provisional ``RBC Localizer V2`` bounding-box extraction
   from measured crop regions when YOLOv8n weights are not yet trained (due to absent
   verified YOLO/COCO/VOC bounding-box labels in the repository datasets).
3. Coordinate clamping, IoU overlap calculation, and single-class ``RBC`` normalization
   without ever fabricating boxes or conflating detection with clinical diagnosis.
"""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_WEIGHT_CANDIDATES = (
    BASE_DIR / "models" / "yolov8n_rbc.pt",
    BASE_DIR.parent / "ml" / "phase2_2_yolov8n" / "runs" / "yolov8n_rbc_v1" / "weights" / "best.pt",
)


def resolve_yolov8n_weights_path() -> Path | None:
    env_path = os.environ.get("MANYAM_YOLOV8N_MODEL_PATH", "").strip()
    if env_path:
        p = Path(env_path)
        return p if p.exists() else p
    for candidate in DEFAULT_WEIGHT_CANDIDATES:
        if candidate.exists():
            return candidate
    return None


def _ultralytics_available() -> bool:
    try:
        import ultralytics  # type: ignore  # noqa: F401
        return True
    except ImportError:
        return False


def get_yolo_detector_status() -> dict[str, Any]:
    weights_path = resolve_yolov8n_weights_path()
    weights_exists = bool(weights_path and weights_path.exists())
    ultralytics_ok = _ultralytics_available()
    yolov8n_ready = weights_exists and ultralytics_ok
    return {
        "name": "YOLOv8n Individual RBC Detector",
        "role": "rbc_object_detector",
        "purpose": "Single-class individual RBC bounding-box localization",
        "architecture": "Ultralytics YOLOv8n",
        "classes": ["RBC"],
        "class_mapping": {"0": "RBC"},
        "weights_path": str(weights_path) if weights_path else None,
        "weights_available": weights_exists,
        "ultralytics_installed": ultralytics_ok,
        "loaded": yolov8n_ready,
        "status": "ready" if yolov8n_ready else "awaiting_verified_annotations",
        "fallback_mode": "RBC Localizer V2 provisional boxes" if not yolov8n_ready else None,
        "clinical_diagnosis": False,
        "morphology_classification_separated": True,
    }


def compute_iou_xyxy(box_a: list[int] | list[float], box_b: list[int] | list[float]) -> float:
    x1 = max(float(box_a[0]), float(box_b[0]))
    y1 = max(float(box_a[1]), float(box_b[1]))
    x2 = min(float(box_a[2]), float(box_b[2]))
    y2 = min(float(box_a[3]), float(box_b[3]))
    inter_w = max(0.0, x2 - x1)
    inter_h = max(0.0, y2 - y1)
    inter = inter_w * inter_h
    if inter <= 0:
        return 0.0
    area_a = max(0.0, float(box_a[2]) - float(box_a[0])) * max(0.0, float(box_a[3]) - float(box_a[1]))
    area_b = max(0.0, float(box_b[2]) - float(box_b[0])) * max(0.0, float(box_b[3]) - float(box_b[1]))
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def clamp_bbox_xyxy(
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    image_width: int,
    image_height: int,
) -> tuple[list[int], list[int]]:
    cx1 = max(0, min(int(round(x1)), max(0, image_width - 1)))
    cy1 = max(0, min(int(round(y1)), max(0, image_height - 1)))
    cx2 = max(cx1 + 1, min(int(round(x2)), image_width))
    cy2 = max(cy1 + 1, min(int(round(y2)), image_height))
    bw = max(1, cx2 - cx1)
    bh = max(1, cy2 - cy1)
    return [cx1, cy1, cx2, cy2], [cx1, cy1, bw, bh]


def annotate_overlap_metadata(detections: list[dict[str, Any]], iou_threshold: float = 0.25) -> list[dict[str, Any]]:
    for idx, det in enumerate(detections):
        overlaps = []
        box_a = det["bbox_xyxy"]
        for jdx, other in enumerate(detections):
            if idx == jdx:
                continue
            iou = compute_iou_xyxy(box_a, other["bbox_xyxy"])
            if iou >= iou_threshold:
                overlaps.append({"with_cell_id": other["cell_id"], "iou": round(iou, 3)})
        det["overlaps"] = overlaps
        det["overlapping_cell"] = len(overlaps) > 0
    return detections


def build_detections_from_localizer_candidates(
    candidates: list[dict[str, Any]],
    image_width: int,
    image_height: int,
) -> list[dict[str, Any]]:
    """Build normalized single-class ``RBC`` detection records from measured Localizer V2 regions."""
    detections: list[dict[str, Any]] = []
    if image_width <= 0 or image_height <= 0:
        return detections

    for idx, cand in enumerate(candidates or [], start=1):
        ox = float(cand.get("X", 0))
        oy = float(cand.get("Y", 0))
        crop_size = max(8.0, float(cand.get("Crop Size", 32)))
        half = crop_size / 2.0
        bbox_xyxy, bbox_xywh = clamp_bbox_xyxy(
            ox - half,
            oy - half,
            ox + half,
            oy + half,
            image_width,
            image_height,
        )
        loc_score = float(cand.get("Localization Score") or 0.0)
        confidence = max(0.0, min(1.0, loc_score))
        cell_id = int(cand.get("Cell ID") or idx)

        edge_clipped = (
            (ox - half) < 0
            or (oy - half) < 0
            or (ox + half) > image_width
            or (oy + half) > image_height
        )
        issues = list(cand.get("Issues") or [])
        detections.append({
            "cell_id": cell_id,
            "class_label": "RBC",
            "bbox": bbox_xyxy,
            "bbox_xyxy": bbox_xyxy,
            "bbox_xywh": bbox_xywh,
            "confidence": round(confidence, 4),
            "confidence_percent": round(confidence * 100.0, 2),
            "center": [int(round(ox)), int(round(oy))],
            "partially_visible": edge_clipped or ("Incomplete Edge Cell" in issues),
            "source": "rbc_localizer_v2_provisional",
            "provisional_morphology": cand.get("Morphology"),
            "provisional_morphology_confidence": cand.get("Morphology Score (%)"),
        })

    return annotate_overlap_metadata(detections)


def assess_image_quality_warnings(image_rgb: np.ndarray) -> list[str]:
    warnings: list[str] = []
    if image_rgb is None or image_rgb.size == 0:
        return ["Empty or unreadable pixel buffer."]
    h, w = image_rgb.shape[:2]
    if w < 320 or h < 240:
        warnings.append(f"Low image resolution ({w}x{h}px); individual RBC box localization may be degraded.")
    gray = cv2.cvtColor(image_rgb, cv2.COLOR_RGB2GRAY)
    blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    contrast_std = float(np.std(gray))
    if blur_var < 25.0:
        warnings.append(f"Low sharpness detected (Laplacian variance={blur_var:.1f}); smear focus may affect RBC boxes.")
    if contrast_std < 10.0:
        warnings.append(f"Very low image contrast (std={contrast_std:.1f}); field may lack clear stained erythrocytes.")
    return warnings


def detect_rbcs_standalone(
    image_path: str | Path,
    *,
    conf_threshold: float = 0.25,
    nms_iou: float = 0.45,
    allow_localizer_fallback: bool = True,
    analyzer_fn=None,
) -> dict[str, Any]:
    """Run individual RBC bounding-box detection on a microscope smear image.

    Prefers trained YOLOv8n weights if installed and present; otherwise either returns
    an explicit ``model_unavailable`` response (when ``allow_localizer_fallback=False``)
    or runs the measured ``RBC Localizer V2`` provisional box fallback via ``analyzer_fn``.
    Never fabricates bounding boxes on failure or empty fields.
    """
    started = time.perf_counter()
    path = Path(image_path)
    bgr = cv2.imread(str(path))
    if bgr is None or bgr.size == 0:
        return {
            "image_dimensions": {"width": 0, "height": 0},
            "detection_status": "failed",
            "detections": [],
            "detection_count": 0,
            "model_version": "unavailable",
            "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "warnings": [],
            "errors": ["Failed to decode image into RGB pixels."],
            "research_only": True,
            "clinical_diagnosis": False,
        }

    image_rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    height, width = image_rgb.shape[:2]
    quality_warnings = assess_image_quality_warnings(image_rgb)
    yolo_status = get_yolo_detector_status()

    # Path A: Genuine Ultralytics YOLOv8n inference when weights & runtime are available
    if yolo_status["loaded"] and yolo_status["weights_path"]:
        try:
            from ultralytics import YOLO  # type: ignore

            model = YOLO(yolo_status["weights_path"])
            preds = model.predict(
                source=str(path),
                conf=conf_threshold,
                iou=nms_iou,
                verbose=False,
            )
            detections: list[dict[str, Any]] = []
            if preds:
                boxes = preds[0].boxes
                if boxes is not None and len(boxes) > 0:
                    xyxy_arr = boxes.xyxy.cpu().numpy()
                    conf_arr = boxes.conf.cpu().numpy()
                    for idx, (box_coords, conf_val) in enumerate(zip(xyxy_arr, conf_arr), start=1):
                        bbox_xyxy, bbox_xywh = clamp_bbox_xyxy(
                            box_coords[0], box_coords[1], box_coords[2], box_coords[3], width, height
                        )
                        detections.append({
                            "cell_id": idx,
                            "class_label": "RBC",
                            "bbox": bbox_xyxy,
                            "bbox_xyxy": bbox_xyxy,
                            "bbox_xywh": bbox_xywh,
                            "confidence": round(float(conf_val), 4),
                            "confidence_percent": round(float(conf_val) * 100.0, 2),
                            "center": [
                                int(round((bbox_xyxy[0] + bbox_xyxy[2]) / 2.0)),
                                int(round((bbox_xyxy[1] + bbox_xyxy[3]) / 2.0)),
                            ],
                            "partially_visible": (
                                bbox_xyxy[0] <= 1
                                or bbox_xyxy[1] <= 1
                                or bbox_xyxy[2] >= width - 1
                                or bbox_xyxy[3] >= height - 1
                            ),
                            "source": "yolov8n_rbc",
                        })
            detections = annotate_overlap_metadata(detections)
            warnings = list(quality_warnings)
            if not detections:
                warnings.append("No RBC bounding boxes exceeded the detection confidence threshold.")
            return {
                "image_dimensions": {"width": width, "height": height},
                "detection_status": "yolov8n_detected" if detections else "no_detections",
                "detections": detections,
                "detection_count": len(detections),
                "model_version": f"YOLOv8n ({Path(yolo_status['weights_path']).name})",
                "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
                "warnings": warnings,
                "errors": [],
                "research_only": True,
                "clinical_diagnosis": False,
            }
        except Exception as exc:
            return {
                "image_dimensions": {"width": width, "height": height},
                "detection_status": "failed",
                "detections": [],
                "detection_count": 0,
                "model_version": "YOLOv8n (runtime error)",
                "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
                "warnings": quality_warnings,
                "errors": [f"YOLOv8n inference failed: {exc}"],
                "research_only": True,
                "clinical_diagnosis": False,
            }

    # Path B: Strict YOLOv8n-only request when trained weights are not installed
    if not allow_localizer_fallback:
        return {
            "image_dimensions": {"width": width, "height": height},
            "detection_status": "model_unavailable",
            "detections": [],
            "detection_count": 0,
            "model_version": "YOLOv8n (weights not trained; awaiting human-verified annotations)",
            "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "warnings": quality_warnings,
            "errors": [
                "YOLOv8n single-class RBC weights are unavailable. Training was stopped by dataset validation because no verified YOLO/COCO/VOC bounding boxes exist yet."
            ],
            "research_only": True,
            "clinical_diagnosis": False,
        }

    # Path C: Provisional RBC Localizer V2 crop boxes (real measured localizer peaks, zero fabrication)
    if analyzer_fn is None:
        return {
            "image_dimensions": {"width": width, "height": height},
            "detection_status": "model_unavailable",
            "detections": [],
            "detection_count": 0,
            "model_version": "unavailable",
            "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "warnings": quality_warnings,
            "errors": ["RBC localizer backend is unavailable."],
            "research_only": True,
            "clinical_diagnosis": False,
        }

    try:
        analysis = analyzer_fn(str(path))
        candidates = analysis.get("candidates") or []
        detections = build_detections_from_localizer_candidates(candidates, width, height)
        warnings = [
            "YOLOv8n trained weights are pending verified bounding-box annotations; displaying provisional RBC Localizer V2 bounding boxes (single-class RBC localization only).",
            *quality_warnings,
        ]
        if not detections:
            warnings.append("No individual RBC candidates were detected in this image.")
        return {
            "image_dimensions": {"width": width, "height": height},
            "detection_status": "provisional_localizer_fallback" if detections else "no_detections",
            "detections": detections,
            "detection_count": len(detections),
            "model_version": "RBC Localizer V2 (provisional boxes; YOLOv8n awaiting verified annotations)",
            "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "warnings": warnings,
            "errors": [],
            "research_only": True,
            "clinical_diagnosis": False,
        }
    except Exception as exc:
        return {
            "image_dimensions": {"width": width, "height": height},
            "detection_status": "failed",
            "detections": [],
            "detection_count": 0,
            "model_version": "RBC Localizer V2",
            "processing_time_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "warnings": quality_warnings,
            "errors": [f"RBC detection failed: {exc}"],
            "research_only": True,
            "clinical_diagnosis": False,
        }
