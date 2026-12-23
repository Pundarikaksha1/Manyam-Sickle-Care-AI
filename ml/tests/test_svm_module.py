"""Unit tests for the ml/svm module and optional backend svm_service bridge."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

import joblib
import numpy as np
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import svm_service


class TestMobileNetV3SVMIntegration(unittest.TestCase):
    def test_svm_folder_structure_exists(self):
        svm_dir = REPO_ROOT / "ml" / "svm"
        for rel in (
            "__init__.py",
            "train_mobilenetv3_svm.py",
            "predict_mobilenetv3_svm.py",
            "requirements.txt",
            "README.md",
            "data/train",
            "data/val",
            "models",
        ):
            self.assertTrue((svm_dir / rel).exists(), f"Missing ml/svm/{rel}")

    def test_sklearn_svm_pipeline_bundle_roundtrip(self):
        rng = np.random.default_rng(42)
        X = np.vstack([
            rng.normal(loc=-1.0, scale=0.4, size=(20, 576)),
            rng.normal(loc=1.0, scale=0.4, size=(20, 576)),
        ])
        y = np.array([0] * 20 + [1] * 20)
        classes = ["circular", "elongated"]

        pipe = make_pipeline(
            StandardScaler(),
            SVC(kernel="rbf", C=1.0, probability=True, class_weight="balanced", random_state=42),
        )
        pipe.fit(X, y)

        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "mobilenetv3_svm.joblib"
            joblib.dump({"model": pipe, "classes": classes}, out)
            loaded = joblib.load(out)
            probs = loaded["model"].predict_proba(X[:2])[0]
            self.assertEqual(loaded["classes"], classes)
            self.assertAlmostEqual(float(probs.sum()), 1.0, places=5)
            self.assertEqual(loaded["classes"][int(np.argmax(probs))], "circular")

    def test_backend_svm_service_is_safe_when_untrained(self):
        status = svm_service.get_svm_status()
        self.assertEqual(status["name"], "MobileNetV3-Small + RBF SVM")
        if not status["artifact_present"]:
            self.assertIsNone(svm_service.predict_svm_if_available("nonexistent.jpg"))


if __name__ == "__main__":
    unittest.main()
