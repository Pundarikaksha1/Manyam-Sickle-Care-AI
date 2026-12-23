"""Optional runtime bridge for the experimental MobileNetV3-Small + RBF SVM model.

Stays completely inert (zero PyTorch memory overhead) unless both a trained
`mobilenetv3_svm.joblib` artifact and optional `ml/svm/requirements.txt`
dependencies (`torch`, `torchvision`, `scikit-learn`, `joblib`) are present.
"""

from __future__ import annotations

import logging
import os
import sys
import threading
from pathlib import Path
from typing import Any

logger = logging.getLogger("manyam_svm")

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_SVM_MODEL_PATH = Path(
    os.environ.get("MANYAM_SVM_MODEL_PATH")
    or (REPO_ROOT / "ml" / "svm" / "models" / "mobilenetv3_svm.joblib")
).resolve()

_svm_lock = threading.Lock()
_svm_predictor: Any = None
_svm_load_error: str | None = None


def get_svm_status() -> dict[str, Any]:
    artifact_present = DEFAULT_SVM_MODEL_PATH.is_file()
    return {
        "name": "MobileNetV3-Small + RBF SVM",
        "purpose": "Optional experimental feature-embedding + SVM research output",
        "format": "PyTorch + scikit-learn (.joblib)",
        "input_shape": [224, 224, 3],
        "artifact_path": str(DEFAULT_SVM_MODEL_PATH),
        "artifact_present": artifact_present,
        "status": "loaded" if _svm_predictor is not None else ("available" if artifact_present else "not trained"),
        "error": _svm_load_error,
    }


def predict_svm_if_available(image_path: Path | str) -> dict[str, Any] | None:
    """Return an experimental SVM prediction if artifact + deps exist; else None."""
    global _svm_predictor, _svm_load_error

    if not DEFAULT_SVM_MODEL_PATH.is_file():
        return None

    with _svm_lock:
        if _svm_predictor is None and _svm_load_error is None:
            try:
                if str(REPO_ROOT) not in sys.path:
                    sys.path.insert(0, str(REPO_ROOT))
                from ml.svm.predict_mobilenetv3_svm import MobileNetV3SVMPredictor

                _svm_predictor = MobileNetV3SVMPredictor(DEFAULT_SVM_MODEL_PATH)
            except Exception as exc:
                _svm_load_error = str(exc)
                logger.info("Optional MobileNetV3-SVM skipped: %s", exc)
                return None

        if _svm_predictor is None:
            return None

        try:
            return _svm_predictor.predict_image(image_path)
        except Exception as exc:
            logger.warning("MobileNetV3-SVM inference failed: %s", exc)
            return None
