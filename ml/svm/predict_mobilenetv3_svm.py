"""Inference helper for the trained MobileNetV3-Small + RBF SVM model."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import torch
from PIL import Image

from .train_mobilenetv3_svm import DEFAULT_OUTPUT_PATH, build_transform, load_backbone


class MobileNetV3SVMPredictor:
    """Loads a saved MobileNetV3-Small + SVM joblib bundle once for inference."""

    def __init__(self, model_path: Path | str = DEFAULT_OUTPUT_PATH):
        self.model_path = Path(model_path)
        if not self.model_path.is_file():
            raise FileNotFoundError(f"SVM model bundle not found: {self.model_path}")

        bundle = joblib.load(self.model_path)
        self.svm_model = bundle["model"]
        self.classes: list[str] = list(bundle["classes"])
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.transform = build_transform()
        self.backbone = load_backbone(self.device)

    def predict_image(self, image_path: Path | str) -> dict[str, Any]:
        with Image.open(image_path) as img:
            rgb = img.convert("RGB")
            tensor = self.transform(rgb).unsqueeze(0).to(self.device)

        with torch.no_grad():
            features = self.backbone(tensor).cpu().numpy()

        probs = np.asarray(self.svm_model.predict_proba(features)[0], dtype=float)
        pred_idx = int(np.argmax(probs))
        return {
            "model": "MobileNetV3-Small + RBF SVM",
            "artifact": self.model_path.name,
            "predicted_class": self.classes[pred_idx],
            "confidence": round(float(probs[pred_idx]), 4),
            "class_probabilities": {
                cls_name: round(float(prob), 4)
                for cls_name, prob in zip(self.classes, probs)
            },
            "research_only": True,
            "clinical_diagnosis": False,
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run MobileNetV3-Small + SVM prediction on an image.")
    parser.add_argument("image", type=Path, help="Path to JPEG/PNG blood smear or cell crop image.")
    parser.add_argument("--model", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    predictor = MobileNetV3SVMPredictor(args.model)
    print(json.dumps(predictor.predict_image(args.image), indent=2))


if __name__ == "__main__":
    main()
