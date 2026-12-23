"""Train the 3-class MobileNetV3-Large model with on-the-fly Keras data augmentation.

Expected dataset structure:
    data_dir/
      train/
        circular/
        elongated/
        other/
      val/
        circular/
        elongated/
        other/

Usage (from ml/):
    python -m src.train_mobilenetv3_augmented --data-dir svm/data --output models/checkpoints/mobilenetv3_augmented.keras
"""

from __future__ import annotations

import argparse
from pathlib import Path

import keras

from .model import build_mobilenetv3_augmented_model


def train(
    data_dir: Path,
    output_path: Path,
    epochs: int = 15,
    batch_size: int = 32,
    lr: float = 1e-3,
    input_size: int = 224,
) -> Path:
    train_dir = data_dir / "train"
    val_dir = data_dir / "val"
    if not train_dir.is_dir() or not val_dir.is_dir():
        raise FileNotFoundError(f"Expected 'train/' and 'val/' subdirectories inside '{data_dir}'.")

    train_ds = keras.utils.image_dataset_from_directory(
        train_dir,
        image_size=(input_size, input_size),
        batch_size=batch_size,
        label_mode="categorical",
        shuffle=True,
    )
    val_ds = keras.utils.image_dataset_from_directory(
        val_dir,
        image_size=(input_size, input_size),
        batch_size=batch_size,
        label_mode="categorical",
        shuffle=False,
    )

    num_classes = len(train_ds.class_names)
    model = build_mobilenetv3_augmented_model(num_classes=num_classes, input_size=input_size)
    model.compile(
        optimizer=keras.optimizers.Adam(learning_rate=lr),
        loss="categorical_crossentropy",
        metrics=["accuracy"],
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    callbacks = [
        keras.callbacks.ModelCheckpoint(str(output_path), monitor="val_loss", save_best_only=True),
        keras.callbacks.EarlyStopping(monitor="val_loss", patience=5, restore_best_weights=True),
    ]
    model.fit(train_ds, validation_data=val_ds, epochs=epochs, callbacks=callbacks)
    print(f"Saved augmented MobileNetV3-Large model ({train_ds.class_names}) to {output_path}")
    return output_path


def main() -> None:
    ml_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Train MobileNetV3-Large with on-the-fly augmentation.")
    parser.add_argument("--data-dir", type=Path, default=ml_root / "svm" / "data")
    parser.add_argument("--output", type=Path, default=ml_root / "models" / "checkpoints" / "mobilenetv3_augmented.keras")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    args = parser.parse_args()
    train(data_dir=args.data_dir, output_path=args.output, epochs=args.epochs, batch_size=args.batch_size, lr=args.lr)


if __name__ == "__main__":
    main()
