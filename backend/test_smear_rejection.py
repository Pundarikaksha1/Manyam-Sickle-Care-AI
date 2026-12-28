"""Tests verifying non-blood-smear image rejection and real smear acceptance."""

from __future__ import annotations

import io
import sys
import unittest
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageDraw
import numpy as np

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import main
from manyam_engine import load_engine


def _to_png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class TestSmearValidationGate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        load_engine(main.PACKAGE_DIR)

    def test_real_blood_smear_is_accepted(self):
        smear_bytes = (BACKEND_DIR / "research_test_images" / "38.jpg").read_bytes()
        result = main._run_single_analysis(smear_bytes, filename="38.jpg")
        self.assertIn(result["analysis_status"], {"POSITIVE", "NEGATIVE"})
        self.assertEqual(result["final_result"], result["analysis_status"])
        self.assertGreater(result["detected_candidates"], 10)

    def test_webp_screenshot_smear_is_accepted_and_pdf_generated(self):
        import tempfile
        import report_service

        with Image.open(BACKEND_DIR / "research_test_images" / "38.jpg") as im:
            im_resized = im.convert("RGB").resize((1280, 960))
            buf = io.BytesIO()
            im_resized.save(buf, format="WEBP", quality=90)
            webp_bytes = buf.getvalue()

        result = main._run_single_analysis(webp_bytes, filename="screenshot_smear.webp")
        self.assertIn(result["analysis_status"], {"POSITIVE", "NEGATIVE"})
        self.assertEqual(result["final_result"], result["analysis_status"])
        exp = result.get("explainability") or {}
        self.assertTrue(exp.get("available"))
        self.assertTrue(exp.get("annotated_preview"))
        self.assertTrue(exp.get("cell_explanations"))
        self.assertTrue(exp["cell_explanations"][0].get("original_crop"))
        self.assertTrue(exp["cell_explanations"][0].get("overlay_crop"))

        with tempfile.TemporaryDirectory() as td:
            record = {
                "analysis_id": result["analysis_id"],
                "created_at": "2026-12-23T00:00:00Z",
                "patient_id": "PT-TEST",
                "sample_id": "SMP-TEST",
                "model_version": result.get("model_version", "test"),
                "payload": result,
            }
            pdf_path = Path(td) / "test_report.pdf"
            report_service._build_pdf_file(
                pdf_path,
                record,
                patient_id="PT-TEST",
                sample_id="SMP-TEST",
                human_review_status="Pending",
                reviewer_name=None,
                reviewer_comments=None,
            )
            pdf_bytes = pdf_path.read_bytes()
            self.assertTrue(pdf_bytes.startswith(b"%PDF-"))
            self.assertGreater(len(pdf_bytes), 5000)

    def test_webp_screenshot_non_smear_is_rejected(self):
        im = Image.new("RGB", (1280, 720), (250, 250, 250))
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, 1280, 80), fill=(30, 64, 175))
        buf = io.BytesIO()
        im.save(buf, format="WEBP")
        with self.assertRaises(HTTPException) as ctx:
            main._run_single_analysis(buf.getvalue(), filename="desktop_screenshot.webp")
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_blank_image_is_rejected(self):
        data = _to_png_bytes(Image.new("RGB", (800, 600), "white"))
        with self.assertRaises(HTTPException) as ctx:
            main._run_single_analysis(data, filename="blank.png")
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_random_noise_is_rejected(self):
        noise = np.random.default_rng(0).integers(0, 255, (600, 800, 3), dtype=np.uint8)
        data = _to_png_bytes(Image.fromarray(noise))
        with self.assertRaises(HTTPException) as ctx:
            main._run_single_analysis(data, filename="noise.png")
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_ui_document_image_is_rejected(self):
        im = Image.new("RGB", (800, 600), (245, 248, 250))
        d = ImageDraw.Draw(im)
        d.rectangle((40, 40, 760, 140), fill=(15, 118, 110))
        for y in range(210, 480, 45):
            d.rectangle((80, y, 680, y + 18), fill=(40, 50, 60))
        data = _to_png_bytes(im)
        with self.assertRaises(HTTPException) as ctx:
            main._run_single_analysis(data, filename="ui_doc.png")
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_non_smear_photo_is_rejected(self):
        care_photo = REPO_ROOT / "public" / "landing" / "community-care.webp"
        if care_photo.is_file():
            with Image.open(care_photo) as im:
                data = _to_png_bytes(im.convert("RGB"))
            with self.assertRaises(HTTPException) as ctx:
                main._run_single_analysis(data, filename="community-care.png")
            self.assertEqual(ctx.exception.status_code, 422)
            self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_logo_graphic_is_rejected(self):
        logo = REPO_ROOT / "public" / "brand" / "manyam-emblem.png"
        if logo.is_file():
            with self.assertRaises(HTTPException) as ctx:
                main._run_single_analysis(logo.read_bytes(), filename="manyam-emblem.png")
            self.assertEqual(ctx.exception.status_code, 422)
            self.assertIn("blood smear microscopy image", ctx.exception.detail)

    def test_dim_erythrocytes_idb2_smear_is_accepted(self):
        idb2_smear = (
            REPO_ROOT
            / "dataset"
            / "Version 2, erythrocytesIDB 2017 (1)"
            / "Version 2, erythrocytesIDB"
            / "erythrocytesIDB2"
            / "01erythrocytesIDB2"
            / "source.jpg"
        )
        if idb2_smear.is_file():
            result = main._run_single_analysis(idb2_smear.read_bytes(), filename="01_idb2.jpg")
            self.assertIn(result["analysis_status"], {"POSITIVE", "NEGATIVE"})
            self.assertGreater(result["detected_candidates"], 10)

    def test_sharp_small_smear_screenshot_with_corner_badge_is_accepted(self):
        with Image.open(BACKEND_DIR / "research_test_images" / "106.jpg") as im:
            small = im.convert("RGB").resize((450, 354), Image.Resampling.LANCZOS)
        # Simulate Google Lens / resolution corner badge overlay on a real smear screenshot
        d = ImageDraw.Draw(small)
        d.rectangle((365, 326, 450, 354), fill=(25, 25, 28))
        d.ellipse((14, 306, 52, 344), fill=(40, 40, 44))
        result = main._run_single_analysis(_to_png_bytes(small), filename="smear_screenshot.png")
        self.assertIn(result["analysis_status"], {"POSITIVE", "NEGATIVE"})
        self.assertGreater(result["detected_candidates"], 10)

    def test_awareness_camp_photo_is_rejected(self):
        camp_photo = REPO_ROOT / "public" / "awareness" / "community-health-camp.webp"
        if camp_photo.is_file():
            with self.assertRaises(HTTPException) as ctx:
                main._run_single_analysis(camp_photo.read_bytes(), filename="community-health-camp.webp")
            self.assertEqual(ctx.exception.status_code, 422)
            self.assertIn("blood smear microscopy image", ctx.exception.detail)


if __name__ == "__main__":
    unittest.main()
