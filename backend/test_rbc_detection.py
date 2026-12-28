"""PHASE 2.2 — Backend, Pipeline & API Tests for Single-Class RBC Object Detection."""

from __future__ import annotations

import io
import os
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(REPO_ROOT / "ml" / "phase2_2_yolov8n") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "ml" / "phase2_2_yolov8n"))

import main
from manyam_engine import load_engine
from rbc_detector_service import annotate_overlap_metadata, compute_iou_xyxy
from report_store import init_db
from security_store import authenticate_user, init_security_db
import train_yolov8n


def _png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _single_rbc_smear_bytes() -> tuple[bytes, int, int]:
    """Build an authentic single-RBC field by isolating one real erythrocyte on smear background."""
    smear_path = BACKEND_DIR / "research_test_images" / "38.jpg"
    with Image.open(smear_path) as im:
        rgb = im.convert("RGB")
    arr = np.asarray(rgb, dtype=np.uint8)
    h, w = arr.shape[:2]
    med = tuple(int(v) for v in np.median(arr.reshape(-1, 3), axis=0))
    blank = Image.new("RGB", (w, h), med)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse((570, 84, 610, 124), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.5))
    blank.paste(rgb, (0, 0), mask)
    return _png_bytes(blank), w, h


class TestPhase22RbcObjectDetection(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        init_security_db()
        main.app.state.models_event = getattr(main.app.state, "models_event", None) or __import__("threading").Event()
        load_engine(main.PACKAGE_DIR)
        main.app.state.models_ready = True
        main.app.state.models_state = "ready"
        auth = authenticate_user("laboratory@ytc", "Laboratoy@ytc")
        cls.lab_headers = {"Authorization": f"Bearer {auth['token']}"}
        cls.client = TestClient(main.app)

    def test_training_gate_stops_without_verified_annotations(self):
        readiness = train_yolov8n.validate_training_readiness(
            REPO_ROOT / "ml" / "phase2_2_yolov8n" / "data.yaml",
            REPO_ROOT / "ml" / "phase2_2_yolov8n" / "prepared_verified" / "verified_manifest.json",
        )
        self.assertFalse(readiness["ready"])
        self.assertGreaterEqual(len(readiness["errors"]), 1)

    def test_models_endpoint_reports_honest_yolov8n_status(self):
        resp = self.client.get("/api/v1/models")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        yolo = next((m for m in body["models"] if m.get("role") == "rbc_object_detector"), None)
        self.assertIsNotNone(yolo)
        self.assertEqual(yolo["classes"], ["RBC"])
        self.assertFalse(yolo["loaded"])
        self.assertEqual(yolo["status"], "awaiting_verified_annotations")

    def test_single_rbc_image_detection(self):
        raw_bytes, w, h = _single_rbc_smear_bytes()
        resp = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("single_rbc.png", raw_bytes, "image/png")},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["image_dimensions"], {"width": w, "height": h})
        self.assertEqual(data["detection_status"], "provisional_localizer_fallback")
        self.assertEqual(data["detection_count"], 1)
        det = data["detections"][0]
        self.assertEqual(det["class_label"], "RBC")
        x1, y1, x2, y2 = det["bbox_xyxy"]
        self.assertTrue(0 <= x1 < x2 <= w)
        self.assertTrue(0 <= y1 < y2 <= h)
        self.assertGreaterEqual(det["confidence"], 0.0)
        self.assertLessEqual(det["confidence"], 1.0)

    def test_multiple_rbc_smear_and_analyze_contract(self):
        smear_path = BACKEND_DIR / "research_test_images" / "38.jpg"
        raw_bytes = smear_path.read_bytes()

        det_resp = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("38.jpg", raw_bytes, "image/jpeg")},
        )
        self.assertEqual(det_resp.status_code, 200)
        det = det_resp.json()
        self.assertGreater(det["detection_count"], 10)
        self.assertEqual(det["errors"], [])
        self.assertGreater(det["processing_time_ms"], 0.0)
        self.assertTrue(det["model_version"])
        self.assertTrue(det["research_only"])
        self.assertFalse(det["clinical_diagnosis"])
        ids = [d["cell_id"] for d in det["detections"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(d["class_label"] == "RBC" for d in det["detections"]))

        ana_resp = self.client.post(
            "/api/v1/analyze-smear",
            headers=self.lab_headers,
            files={"file": ("38.jpg", raw_bytes, "image/jpeg")},
        )
        self.assertEqual(ana_resp.status_code, 200)
        ana = ana_resp.json()
        self.assertEqual(ana["detection_count"], len(ana["detections"]))
        self.assertEqual(ana["image_dimensions"]["width"], ana["image_width"])
        self.assertEqual(ana["image_dimensions"]["height"], ana["image_height"])
        self.assertIn(ana["analysis_status"], {"POSITIVE", "NEGATIVE"})

    def test_no_rbc_blank_field_returns_zero_boxes(self):
        blank = Image.new("RGB", (640, 480), (242, 238, 240))
        resp = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("blank.png", _png_bytes(blank), "image/png")},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["detection_status"], "no_detections")
        self.assertEqual(data["detections"], [])
        self.assertEqual(data["detection_count"], 0)

    def test_low_quality_image_emits_warnings_without_fabricating_boxes(self):
        blurry_low_res = Image.new("RGB", (200, 150), (230, 224, 228)).filter(
            ImageFilter.GaussianBlur(radius=4)
        )
        resp = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("low_quality.png", _png_bytes(blurry_low_res), "image/png")},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["detection_count"], 0)
        self.assertTrue(
            any("resolution" in w.lower() or "sharpness" in w.lower() for w in data["warnings"]),
            f"Expected quality warning, got {data['warnings']}",
        )

    def test_overlapping_cells_metadata_and_iou(self):
        boxes = [
            {"cell_id": 1, "bbox_xyxy": [100, 100, 150, 150]},
            {"cell_id": 2, "bbox_xyxy": [115, 115, 165, 165]},
            {"cell_id": 3, "bbox_xyxy": [300, 300, 350, 350]},
        ]
        iou = compute_iou_xyxy(boxes[0]["bbox_xyxy"], boxes[1]["bbox_xyxy"])
        self.assertAlmostEqual(iou, 1225 / 3775, places=3)
        annotated = annotate_overlap_metadata(boxes, iou_threshold=0.25)
        self.assertTrue(annotated[0]["overlapping_cell"])
        self.assertEqual(annotated[0]["overlaps"][0]["with_cell_id"], 2)
        self.assertFalse(annotated[2]["overlapping_cell"])

    def test_invalid_image_upload_returns_client_error(self):
        bad = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("corrupt.jpg", b"not-a-valid-image", "image/jpeg")},
        )
        self.assertEqual(bad.status_code, 415)

        empty = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            files={"file": ("empty.png", b"", "image/png")},
        )
        self.assertEqual(empty.status_code, 400)

    def test_strict_yolov8n_only_mode_reports_unavailable_cleanly(self):
        raw_bytes, _, _ = _single_rbc_smear_bytes()
        resp = self.client.post(
            "/api/v1/detect-rbc",
            headers=self.lab_headers,
            data={"allow_localizer_fallback": "false"},
            files={"file": ("single_rbc.png", raw_bytes, "image/png")},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["detection_status"], "model_unavailable")
        self.assertEqual(data["detections"], [])
        self.assertEqual(data["detection_count"], 0)
        self.assertGreaterEqual(len(data["errors"]), 1)


if __name__ == "__main__":
    unittest.main()
