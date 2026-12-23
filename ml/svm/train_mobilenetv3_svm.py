"""Train an RBF SVM on frozen MobileNetV3-Small embeddings.

Expected dataset structure:
    data/
      train/
        circular/
        elongated/
      val/
        circular/
        elongated/

Usage:
    python -m ml.svm.train_mobilenetv3_svm --data-dir ml/svm/data --output ml/svm/models/mobilenetv3_svm.joblib
"""

from __future__ import annotations

import argparse
from pathlib import Path

import joblib
import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import classification_report
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from torch.utils.data import DataLoader
from torchvision import datasets, models, transforms

SVM_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_DIR = SVM_DIR / "data"
DEFAULT_OUTPUT_PATH = SVM_DIR / "models" / "mobilenetv3_svm.joblib"

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def build_transform() -> transforms.Compose:
    return transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])


def load_backbone(device: torch.device) -> nn.Module:
    weights = models.MobileNet_V3_Small_Weights.DEFAULT
    backbone = models.mobilenet_v3_small(weights=weights)
    backbone.classifier = nn.Identity()  # Outputs a 576-dim feature vector
    return backbone.to(device).eval()


def extract_features(
    dataloader: DataLoader,
    backbone: nn.Module,
    device: torch.device,
) -> tuple[np.ndarray, np.ndarray]:
    features, labels = [], []
    with torch.no_grad():
        for images, targets in dataloader:
            feats = backbone(images.to(device)).cpu().numpy()
            features.append(feats)
            labels.append(targets.numpy())
    if not features:
        raise ValueError("Dataset loader yielded zero batches.")
    return np.vstack(features), np.concatenate(labels)


def train_and_save(
    data_dir: Path = DEFAULT_DATA_DIR,
    output_path: Path = DEFAULT_OUTPUT_PATH,
    batch_size: int = 32,
) -> Path:
    train_dir = data_dir / "train"
    val_dir = data_dir / "val"
    if not train_dir.is_dir() or not val_dir.is_dir():
        raise FileNotFoundError(
            f"Expected 'train/' and 'val/' subdirectories inside '{data_dir}'."
        )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    transform = build_transform()

    train_dataset = datasets.ImageFolder(str(train_dir), transform=transform)
    val_dataset = datasets.ImageFolder(str(val_dir), transform=transform)
    train_loader = DataLoader(train_dataset, batch_size=batch_size, shuffle=False)
    val_loader = DataLoader(val_dataset, batch_size=batch_size, shuffle=False)

    backbone = load_backbone(device)

    print(f"Extracting MobileNetV3-Small features on {device}...")
    X_train, y_train = extract_features(train_loader, backbone, device)
    X_val, y_val = extract_features(val_loader, backbone, device)

    svm_model = make_pipeline(
        StandardScaler(),
        SVC(
            kernel="rbf",
            C=1.0,
            probability=True,
            class_weight="balanced",
            random_state=42,
        ),
    )
    svm_model.fit(X_train, y_train)

    y_pred = svm_model.predict(X_val)
    print(classification_report(y_val, y_pred, target_names=train_dataset.classes))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"model": svm_model, "classes": list(train_dataset.classes)},
        output_path,
    )
    print(f"Saved to {output_path}")
    return output_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Train MobileNetV3-Small + RBF SVM classifier.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="Root folder with train/ and val/.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH, help="Destination .joblib path.")
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()
    train_and_save(data_dir=args.data_dir, output_path=args.output, batch_size=args.batch_size)


if __name__ == "__main__":
    main()
