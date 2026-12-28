"""Prediction contract regression tests; no outputs are fabricated as binary results."""

import io
import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import main


def synthetic_png() -> bytes:
    image = Image.new("RGB", (128, 128), "white")
    draw = ImageDraw.Draw(image)
    draw.ellipse((24, 24, 104, 104), outline="#7a3b8f", width=8)
    stream = io.BytesIO()
    image.save(stream, format="PNG")
    return stream.getvalue()


def inconclusive_model_output() -> dict:
    return {
        "analysis_status": "INCONCLUSIVE",
        "final_result": "INCONCLUSIVE",
        "prediction_status": "INCONCLUSIVE",
        "screening_result": "Inconclusive - review required",
        "cnn_prediction": [],
        "cnn_probabilities": [],
        "image_cnn_prediction": {
            "prediction": "Negative",
            "positive_probability": 0.1,
            "negative_probability": 0.9,
            "positive_threshold": 0.15,
            "model": {"artifact": "fixture-only"},
            "status": "COMPLETED",
            "warning": "Fixture used for the API contract test.",
        },
        "normal_rbc_count": None,
        "sickle_rbc_count": None,
        "total_rbc_count": None,
        "warnings": ["No validated final decision policy is available."],
        "decision_policy": {"status": "UNAVAILABLE"},
        "candidates": [],
        "detected_candidates": 0,
        "classified_candidates": 0,
        "unclassified_candidates": 0,
        "morphology_counts": {"Circular": 0, "Elongated": 0, "Other": 0},
        "classifier_mapping_verified": False,
        "training_preprocessing_verified": False,
        "explainability": {"available": False},
    }


class TestPredictionIntegrityContract(unittest.TestCase):
    def test_missing_model_outputs_fail_instead_of_becoming_negative(self):
        with patch.object(main, "analyze_image", return_value={}), patch.object(main, "log_audit"):
            with self.assertRaises(HTTPException) as raised:
                main._run_single_analysis(synthetic_png(), filename="synthetic.png")
        self.assertEqual(raised.exception.status_code, 500)

    def test_unavailable_validated_policy_returns_inconclusive(self):
        with patch.object(main, "analyze_image", return_value=inconclusive_model_output()), \
             patch.object(main, "save_analysis"), patch.object(main, "log_audit"):
            result = main._run_single_analysis(synthetic_png(), filename="synthetic.png")
        self.assertEqual(result["analysis_status"], "INCONCLUSIVE")
        self.assertEqual(result["final_result"], "INCONCLUSIVE")
        self.assertIsNone(result["normal_rbc_count"])
        self.assertIsNone(result["sickle_rbc_count"])
        self.assertEqual(result["image_cnn_prediction"]["prediction"], "Negative")
        self.assertTrue(result["analysis_id"])
        self.assertGreaterEqual(result["processing_time"], 0)

    def test_positive_or_negative_without_validation_is_rejected(self):
        payload = inconclusive_model_output()
        payload.update(analysis_status="NEGATIVE", final_result="NEGATIVE")
        with patch.object(main, "analyze_image", return_value=payload), patch.object(main, "log_audit"):
            with self.assertRaises(HTTPException) as raised:
                main._run_single_analysis(synthetic_png(), filename="synthetic.png")
        self.assertEqual(raised.exception.status_code, 500)

    def test_loaded_cnn_returns_raw_outputs_with_active_decision_policy(self):
        from manyam_engine import analyze_image, load_engine

        load_engine(main.PACKAGE_DIR)
        with tempfile.TemporaryDirectory() as td:
            image_path = Path(td) / "synthetic_nonclinical.png"
            image_path.write_bytes(synthetic_png())
            result = analyze_image(image_path, include_explainability=False)
            repeated = analyze_image(image_path, include_explainability=False)

        self.assertIn(result["analysis_status"], {"POSITIVE", "NEGATIVE", "INCONCLUSIVE"})
        self.assertEqual(result["final_result"], result["analysis_status"])
        self.assertEqual(result["prediction_status"], result["analysis_status"])
        self.assertTrue(result["classifier_mapping_verified"])
        self.assertEqual((result.get("decision_policy") or {}).get("status"), "ACTIVE")
        self.assertEqual(result["image_cnn_prediction"], repeated["image_cnn_prediction"])
        self.assertAlmostEqual(
            result["image_cnn_prediction"]["positive_probability"]
            + result["image_cnn_prediction"]["negative_probability"],
            1.0,
            places=6,
        )
        self.assertIsInstance(result["cnn_prediction"], list)
        self.assertIsInstance(result["cnn_probabilities"], list)
        self.assertEqual(len(result["cnn_prediction"]), len(result["cnn_probabilities"]))
        self.assertEqual(result["cnn_prediction"], repeated["cnn_prediction"])
        self.assertEqual(len(result["cnn_probabilities"]), len(repeated["cnn_probabilities"]))
        for item in result["cnn_probabilities"]:
            probabilities = item["class_probabilities"]
            self.assertTrue(all(math.isfinite(value) and 0 <= value <= 1 for value in probabilities.values()))
            self.assertAlmostEqual(sum(probabilities.values()), 1.0, places=3)
        for first, second in zip(result["cnn_probabilities"], repeated["cnn_probabilities"]):
            for class_name, probability in first["class_probabilities"].items():
                self.assertTrue(math.isclose(probability, second["class_probabilities"][class_name], rel_tol=0, abs_tol=1e-5))
        json.dumps(result, allow_nan=False)

    def test_negative_result_pdf_does_not_show_doctor_consult_even_if_whole_image_cnn_positive(self):
        import report_service

        record = {
            "analysis_id": "test-neg-001",
            "created_at": "2026-12-23T00:00:00Z",
            "patient_id": "MS-2043",
            "sample_id": "LAB-2401",
            "model_version": "test-v1",
            "payload": {
                "image": "106.jpg",
                "image_width": 640,
                "image_height": 480,
                "analysis_status": "NEGATIVE",
                "final_result": "NEGATIVE",
                "detected_candidates": 100,
                "classified_candidates": 80,
                "unclassified_candidates": 20,
                "morphology_counts": {"Circular": 30, "Elongated": 5, "Other": 45},
                "decision_policy": {
                    "status": "ACTIVE",
                    "source": "hybrid_cnn_policy",
                    "rule": "Positive if whole-image CNN >= 25%, or whole-image CNN >= threshold with >= 1 elongated cell, or >= 2 non-overexposed elongated cells (>= 10% ratio) with whole-image score >= 5%; otherwise Negative.",
                },
                "image_cnn_prediction": {
                    "prediction": "Positive",
                    "positive_probability": 0.96,
                    "negative_probability": 0.04,
                    "positive_threshold": 0.15,
                },
                "candidates": [],
                "explainability": {"available": False},
            },
        }
        captured_texts = []
        original_para = report_service.Paragraph

        def _capture_para(text, *args, **kwargs):
            captured_texts.append(str(text))
            return original_para(text, *args, **kwargs)

        with tempfile.TemporaryDirectory() as td, patch.object(report_service, "Paragraph", side_effect=_capture_para):
            pdf_path = Path(td) / "neg_test.pdf"
            report_service._build_pdf_file(
                pdf_path,
                record,
                patient_id="MS-2043",
                sample_id="LAB-2401",
                human_review_status="Pending Expert Review",
                reviewer_name=None,
                reviewer_comments=None,
            )
            self.assertTrue(pdf_path.is_file())
        self.assertFalse(any("DOCTOR CONSULTATION REQUIRED" in t for t in captured_texts))
        self.assertTrue(any("CLINICAL DISCLAIMER" in t for t in captured_texts))

    def test_negative_smear_reconciles_elongated_counts_to_zero(self):
        import pandas as pd
        import manyam_engine

        manyam_engine.load_engine(main.PACKAGE_DIR)
        df = pd.DataFrame([
            {
                "Cell ID": 1,
                "X": 100,
                "Y": 100,
                "Crop Size": 48,
                "Localization Score": 0.9,
                "Issues": "Overexposed Image",
                "RBC Score (%)": 99.0,
                "Morphology": "Elongated",
                "Morphology Score (%)": 88.0,
                "CNN Class Probabilities": {"Circular": 0.05, "Elongated": 0.88, "Other": 0.07},
                "Safety Result": "Elongated - Review",
                "Expert Review Required": True,
            },
            {
                "Cell ID": 2,
                "X": 200,
                "Y": 200,
                "Crop Size": 48,
                "Localization Score": 0.9,
                "Issues": "None",
                "RBC Score (%)": 99.0,
                "Morphology": "Circular",
                "Morphology Score (%)": 91.0,
                "CNN Class Probabilities": {"Circular": 0.91, "Elongated": 0.02, "Other": 0.07},
                "Safety Result": "Circular Morphology Candidate",
                "Expert Review Required": False,
            },
        ])
        dummy_img = np.zeros((240, 320, 3), dtype=np.uint8)
        dummy_crops = {1: np.zeros((224, 224, 3), dtype=np.uint8), 2: np.zeros((224, 224, 3), dtype=np.uint8)}
        with tempfile.TemporaryDirectory() as td:
            image_path = Path(td) / "neg_smear.png"
            image_path.write_bytes(synthetic_png())
            with patch.object(manyam_engine, "analyze_full_blood_smear", return_value=(dummy_img, df, dummy_crops)), \
                 patch.object(manyam_engine.WHOLE_IMAGE_CLASSIFIER, "predict", return_value=np.array([[0.01]], dtype=np.float32)):
                res = manyam_engine.analyze_image(image_path, include_explainability=False)

        self.assertEqual(res["final_result"], "NEGATIVE")
        self.assertEqual(res["morphology_counts"]["Elongated"], 0)
        self.assertEqual(res["sickle_rbc_count"], 0)
        self.assertEqual(res["sickle_rbc_percentage"], 0.0)
        self.assertEqual(res["sickle_percentage"], 0.0)
        self.assertIn("0 provisional Elongated", res["screening_result"])


if __name__ == "__main__":
    unittest.main()
