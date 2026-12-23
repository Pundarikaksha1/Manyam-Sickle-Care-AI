# %% [markdown]
# # Sickle Cell Disease (SCD) Classification Pipeline (Heliyon 2023 Methodology)
#
# **Architecture:** MobileNetV3Large Transfer Learning + Hybrid Feature Extraction (SVM & Random Forest Ablation)
# **Classes:** `Circular` (normal), `Elongated` (sickle-shaped), `Other` (other deformations)
# **Environment:** Local VS Code (`.py` / `# %%` Interactive Cells)
#
# Install required packages:
# ```bash
# pip install tensorflow scikit-learn seaborn matplotlib pandas scipy
# ```
#
# Expected local dataset directory structure:
# ```text
# ./dataset/
# ├── Circular/
# ├── Elongated/
# └── Other/
# ```

# %% Step 0: Configuration & Imports
from __future__ import annotations

import argparse
import os
import random
import tempfile
from pathlib import Path
from typing import Any

# Suppress non-critical TensorFlow info logs before importing TensorFlow
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import matplotlib

matplotlib.use(os.environ.get("MPLBACKEND", "Agg"))
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import tensorflow as tf
from PIL import Image, ImageDraw
from scipy import stats
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from tensorflow.keras import layers

try:
    import seaborn as sns

    HAS_SEABORN = True
except ImportError:
    sns = None
    HAS_SEABORN = False


# ==============================================================================
# Global Experiment Constants (edit here when running interactively in VS Code)
# ==============================================================================
DATA_DIR = Path("./dataset")
OUTPUT_DIR = Path("./outputs")
CLASS_NAMES = ["Circular", "Elongated", "Other"]
NUM_CLASSES = len(CLASS_NAMES)
IMG_SIZE = (224, 224)          # 1:1 square aspect ratio for MobileNetV3
USE_GRAYSCALE = False           # True -> 3-channel Grayscale (224,224,3); False -> RGB
TARGET_PER_CLASS = 3334         # 1:1:1 training balance (3 x 3,334 = 10,002 samples)
BATCH_SIZE = 32
EPOCHS = 30
LEARNING_RATE = 0.001
DROPOUT_RATE = 0.5
RANDOM_STATE = 42
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff"}


def set_global_seeds(seed: int = RANDOM_STATE) -> None:
    """Fix random seeds across Python, NumPy, and TensorFlow for reproducibility."""
    random.seed(seed)
    np.random.seed(seed)
    tf.random.set_seed(seed)


# %% Step 1: Dataset Discovery & Strict Stratified 70 / 15 / 15 Splitting (Zero Leakage)
def _resolve_class_root(root: Path) -> Path:
    """Resolve the directory holding the 3 class folders, skipping __MACOSX."""
    target_set = {name.lower() for name in CLASS_NAMES}
    direct = {d.name.lower() for d in root.iterdir() if d.is_dir() and d.name != "__MACOSX"}
    if target_set.issubset(direct):
        return root

    candidates = [
        d for d in sorted(root.rglob("*"))
        if d.is_dir()
        and "__MACOSX" not in d.parts
        and not d.name.startswith(".")
        and target_set.issubset({sub.name.lower() for sub in d.iterdir() if sub.is_dir() and sub.name != "__MACOSX"})
    ]
    if candidates:
        return candidates[0]
    return root


def collect_image_paths(data_dir: str | Path) -> tuple[list[str], np.ndarray]:
    """Scan `<data_dir>/<class_name>/` for the 3 target RBC classes (skips macOS metadata)."""
    root = Path(data_dir)
    if not root.is_dir():
        raise FileNotFoundError(f"Dataset directory not found: {root}")

    class_root = _resolve_class_root(root)
    if class_root != root:
        print(f"[Dataset] Auto-resolved 3-class root: {class_root}")

    subdirs_by_lower = {
        d.name.lower(): d for d in class_root.iterdir() if d.is_dir() and d.name != "__MACOSX"
    }
    file_paths: list[str] = []
    labels: list[int] = []
    for class_idx, class_name in enumerate(CLASS_NAMES):
        class_dir = class_root / class_name
        if not class_dir.is_dir():
            class_dir = subdirs_by_lower.get(class_name.lower(), class_dir)
        if not class_dir.is_dir():
            raise FileNotFoundError(
                f"Expected class folder '{class_dir}'. Dataset must contain: {CLASS_NAMES}"
            )
        class_files = sorted(
            p
            for p in class_dir.rglob("*")
            if p.is_file()
            and "__MACOSX" not in p.parts
            and not p.name.startswith(".")
            and p.suffix.lower() in ALLOWED_EXTENSIONS
        )
        if not class_files:
            raise ValueError(f"No supported image files found in '{class_dir}'.")
        file_paths.extend(str(p) for p in class_files)
        labels.extend([class_idx] * len(class_files))

    counts = {CLASS_NAMES[i]: int(np.sum(np.asarray(labels) == i)) for i in range(NUM_CLASSES)}
    print(f"[Dataset] Found {len(file_paths)} images -> {counts}")
    return file_paths, np.asarray(labels, dtype=np.int32)


def stratified_split_70_15_15(
    file_paths: list[str],
    labels: np.ndarray,
    seed: int = RANDOM_STATE,
) -> dict[str, tuple[list[str], np.ndarray]]:
    """Split un-augmented images FIRST into Train (70%), Val (15%), and Test (15%).

    Splitting raw image paths prior to any augmentation prevents near-duplicate
    augmented patches from leaking across Train/Val/Test boundaries.
    """
    train_paths, temp_paths, train_y, temp_y = train_test_split(
        file_paths,
        labels,
        test_size=0.30,
        stratify=labels,
        random_state=seed,
    )
    val_paths, test_paths, val_y, test_y = train_test_split(
        temp_paths,
        temp_y,
        test_size=0.50,  # 50% of 30% = 15% of total dataset
        stratify=temp_y,
        random_state=seed,
    )

    # Verify zero overlap across splits
    assert set(train_paths).isdisjoint(val_paths), "Leakage detected between Train and Val!"
    assert set(train_paths).isdisjoint(test_paths), "Leakage detected between Train and Test!"
    assert set(val_paths).isdisjoint(test_paths), "Leakage detected between Val and Test!"

    print(
        f"[Split] Total={len(file_paths)} -> "
        f"Train={len(train_paths)} ({len(train_paths)/len(file_paths):.1%}), "
        f"Val={len(val_paths)} ({len(val_paths)/len(file_paths):.1%}), "
        f"Test={len(test_paths)} ({len(test_paths)/len(file_paths):.1%})"
    )
    splits = {
        "train": (train_paths, train_y),
        "val": (val_paths, val_y),
        "test": (test_paths, test_y),
    }
    print_split_counts("Before 1:1:1 Training Balance", splits)
    return splits


def print_split_counts(
    stage_title: str,
    splits: dict[str, tuple[list[str], np.ndarray]],
) -> None:
    """Print exact per-class and total sample counts for Train, Val, and Test."""
    print(f"\n=== Class Distribution: {stage_title} ===")
    rows = []
    for split_name in ("train", "val", "test"):
        _, y = splits[split_name]
        counts = {CLASS_NAMES[i]: int(np.sum(y == i)) for i in range(NUM_CLASSES)}
        rows.append({
            "Split": split_name.capitalize(),
            **counts,
            "Total": int(len(y)),
        })
    print(pd.DataFrame(rows).to_string(index=False))


def balance_training_split(
    train_paths: list[str],
    train_y: np.ndarray,
    target_per_class: int = TARGET_PER_CLASS,
    seed: int = RANDOM_STATE,
) -> tuple[list[str], np.ndarray]:
    """Balance ONLY the training split to an exact 1:1:1 ratio (`target_per_class` each).

    Validation and Test splits remain untouched (un-augmented) to prevent data leakage.
    """
    if target_per_class <= 0:
        raise ValueError(f"target_per_class must be positive, got {target_per_class}")

    rng = np.random.default_rng(seed)
    balanced_indices: list[int] = []

    for class_idx in range(NUM_CLASSES):
        cls_indices = np.where(train_y == class_idx)[0]
        if len(cls_indices) == 0:
            raise ValueError(f"Training split has 0 samples for class '{CLASS_NAMES[class_idx]}'.")

        if target_per_class >= len(cls_indices):
            # Include every original training image at least once, then oversample uniformly
            extra = rng.choice(
                cls_indices,
                size=target_per_class - len(cls_indices),
                replace=True,
            )
            chosen = np.concatenate([cls_indices, extra])
        else:
            chosen = rng.choice(cls_indices, size=target_per_class, replace=False)

        balanced_indices.extend(chosen.tolist())

    perm = rng.permutation(len(balanced_indices))
    shuffled_idx = [balanced_indices[i] for i in perm]
    bal_paths = [train_paths[i] for i in shuffled_idx]
    bal_y = train_y[shuffled_idx].astype(np.int32)

    # Sanity check: exact 1:1:1 class balance
    for class_idx, class_name in enumerate(CLASS_NAMES):
        cnt = int(np.sum(bal_y == class_idx))
        assert cnt == target_per_class, f"Expected {target_per_class} for {class_name}, got {cnt}"

    return bal_paths, bal_y


# %% Step 2: RGB / Grayscale Image Loading, Preprocessing & Training-Only Augmentation
def build_training_augmentation() -> tf.keras.Sequential:
    """Morphology-preserving augmentation applied ONLY to the Training split.

    - RandomFlip (horizontal & vertical): cells have no canonical orientation.
    - RandomRotation(factor=0.5): rotates within [-180 deg, +180 deg] = full 0-360 deg.
    - RandomZoom(height_factor=(-0.10, -0.05)): mild 5%-10% zoom-in only
      (omitting width_factor preserves aspect ratio so sickle shapes are NOT warped).
    - No shear or non-uniform warping transforms are used.
    """
    return tf.keras.Sequential(
        [
            layers.RandomFlip("horizontal_and_vertical", name="aug_flip"),
            layers.RandomRotation(factor=0.5, fill_mode="reflect", name="aug_rotate_360"),
            layers.RandomZoom(
                height_factor=(-0.10, -0.05),
                width_factor=None,
                fill_mode="reflect",
                name="aug_zoom_in_5_to_10_pct",
            ),
        ],
        name="training_only_augmentation",
    )


def _decode_and_resize(
    path: tf.Tensor,
    label_idx: tf.Tensor,
    color_mode: str = "rgb",
) -> tuple[tf.Tensor, tf.Tensor]:
    """Read an image file, convert to RGB or 3-channel Grayscale, and resize to 224x224.

    Note on MobileNetV3 preprocessing:
    In Keras 3 / TensorFlow 2.x, `MobileNetV3Large` embeds an internal Rescaling
    layer that expects `[0, 255]` float32 pixels, and `mobilenet_v3.preprocess_input`
    is a compatibility pass-through returning `[0, 255]` tensors unchanged. Keeping
    images in `[0, 255]` and passing them through `mobilenet_v3.preprocess_input`
    ensures consistent input scaling without double-normalization.
    """
    raw_bytes = tf.io.read_file(path)
    img = tf.io.decode_image(raw_bytes, channels=3, expand_animations=False)
    # Use letterbox padding to enforce 1:1 square (224x224) WITHOUT stretching cell morphology
    img = tf.image.resize_with_pad(
        img,
        target_height=IMG_SIZE[0],
        target_width=IMG_SIZE[1],
        method=tf.image.ResizeMethod.BILINEAR,
    )

    if color_mode == "grayscale":
        # Convert to single-channel luminance, then stack to 3 identical channels
        # so ImageNet MobileNetV3 (224, 224, 3) accepts pure grayscale intensity inputs.
        gray = tf.image.rgb_to_grayscale(img)
        img = tf.image.grayscale_to_rgb(gray)
    elif color_mode != "rgb":
        raise ValueError(f"Unsupported color_mode '{color_mode}'. Use 'rgb' or 'grayscale'.")

    img = tf.cast(img, tf.float32)
    one_hot = tf.one_hot(label_idx, depth=NUM_CLASSES, dtype=tf.float32)
    return img, one_hot


def build_tf_dataset(
    paths: list[str],
    labels: np.ndarray,
    color_mode: str = "rgb",
    batch_size: int = BATCH_SIZE,
    augment: bool = False,
    shuffle: bool = False,
    seed: int = RANDOM_STATE,
) -> tf.data.Dataset:
    """Create a tf.data.Dataset for Train (augmented) or Val/Test (un-augmented)."""
    ds = tf.data.Dataset.from_tensor_slices((paths, labels))
    if shuffle:
        ds = ds.shuffle(buffer_size=len(paths), seed=seed, reshuffle_each_iteration=True)

    ds = ds.map(
        lambda p, y: _decode_and_resize(p, y, color_mode=color_mode),
        num_parallel_calls=tf.data.AUTOTUNE,
    )
    ds = ds.batch(batch_size)

    aug_layer = build_training_augmentation() if augment else None

    def _prepare_batch(images: tf.Tensor, targets: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
        if aug_layer is not None:
            images = aug_layer(images, training=True)
        images = tf.keras.applications.mobilenet_v3.preprocess_input(images)
        return images, targets

    ds = ds.map(_prepare_batch, num_parallel_calls=tf.data.AUTOTUNE)
    return ds.prefetch(tf.data.AUTOTUNE)


# %% Step 3: Phase 1 - Transfer Learning Base Model (MobileNetV3Large)
def build_mobilenetv3_classifier(
    weights: str | None = "imagenet",
    learning_rate: float = LEARNING_RATE,
    dropout_rate: float = DROPOUT_RATE,
    trainable_backbone: bool = False,
) -> tf.keras.Model:
    """Build MobileNetV3Large base classifier: GAP -> Dropout(0.5) -> Dense(3, softmax)."""
    base_model = tf.keras.applications.MobileNetV3Large(
        input_shape=(*IMG_SIZE, 3),
        include_top=False,
        weights=weights,
    )
    base_model.trainable = trainable_backbone

    inputs = tf.keras.Input(shape=(*IMG_SIZE, 3), name="rbc_image_input")
    # Pass training=False so frozen BatchNorm layers keep ImageNet moving statistics
    x = base_model(inputs, training=False)
    x = layers.GlobalAveragePooling2D(name="global_avg_pool")(x)
    x = layers.Dropout(dropout_rate, name="head_dropout")(x)
    outputs = layers.Dense(NUM_CLASSES, activation="softmax", name="scd_softmax_head")(x)

    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="MobileNetV3Large_SCD")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=learning_rate),
        loss="categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def save_augmentation_preview(
    train_paths: list[str],
    train_y: np.ndarray,
    color_mode: str,
    output_dir: Path,
) -> Path:
    """Save comparison grid: Original vs. 224x224 Padded vs. Padded + Augmented (3 classes)."""
    aug_layer = build_training_augmentation()
    fig, axes = plt.subplots(NUM_CLASSES, 3, figsize=(11, 10.5))

    for row_idx, class_name in enumerate(CLASS_NAMES):
        cls_positions = np.where(train_y == row_idx)[0]
        sample_path = Path(train_paths[int(cls_positions[0])])
        with Image.open(sample_path) as orig_pil:
            orig_rgb = np.asarray(orig_pil.convert("RGB"), dtype=np.uint8)

        padded_tensor, _ = _decode_and_resize(
            tf.constant(str(sample_path)),
            tf.constant(row_idx, dtype=tf.int32),
            color_mode=color_mode,
        )
        aug_tensor = aug_layer(tf.expand_dims(padded_tensor, axis=0), training=True)[0]

        padded_vis = np.clip(padded_tensor.numpy(), 0, 255).astype(np.uint8)
        aug_vis = np.clip(aug_tensor.numpy(), 0, 255).astype(np.uint8)

        panels = [
            (orig_rgb, f"{class_name} - Original ({orig_rgb.shape[1]}x{orig_rgb.shape[0]})"),
            (padded_vis, f"224x224 Padded ({color_mode.upper()})"),
            (aug_vis, "224x224 Padded + Augmented"),
        ]
        for col_idx, (img_arr, title) in enumerate(panels):
            ax = axes[row_idx, col_idx]
            ax.imshow(img_arr)
            ax.set_title(title, fontsize=9.5)
            ax.axis("off")

    fig.suptitle(
        f"1:1 Aspect-Preserving Resize (resize_with_pad) & Augmentation Preview ({color_mode.upper()})",
        fontsize=12,
        fontweight="bold",
    )
    plt.tight_layout()
    out_path = output_dir / "augmentation_preview.png"
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"[Preview] Saved augmentation verification grid -> {out_path}")
    return out_path


def train_phase1_mobilenetv3(
    splits: dict[str, tuple[list[str], np.ndarray]],
    balanced_train: tuple[list[str], np.ndarray],
    color_mode: str = "rgb",
    epochs: int = EPOCHS,
    batch_size: int = BATCH_SIZE,
    weights: str | None = "imagenet",
) -> tuple[tf.keras.Model, tf.keras.callbacks.History, dict[str, np.ndarray]]:
    """Train Base MobileNetV3Large on balanced 1:1:1 Train split and evaluate Val/Test."""
    train_paths, train_y = balanced_train
    val_paths, val_y = splits["val"]
    test_paths, test_y = splits["test"]

    train_ds = build_tf_dataset(
        train_paths, train_y, color_mode=color_mode, batch_size=batch_size, augment=True, shuffle=True
    )
    val_ds = build_tf_dataset(
        val_paths, val_y, color_mode=color_mode, batch_size=batch_size, augment=False, shuffle=False
    )
    test_ds = build_tf_dataset(
        test_paths, test_y, color_mode=color_mode, batch_size=batch_size, augment=False, shuffle=False
    )

    model = build_mobilenetv3_classifier(weights=weights)
    early_stopping = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss",
        patience=5,
        restore_best_weights=True,
        verbose=1,
    )

    print(f"\n[Phase 1] Training MobileNetV3Large ({color_mode.upper()}) for up to {epochs} epochs...")
    history = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=epochs,
        callbacks=[early_stopping],
        verbose=1,
    )

    val_probs = model.predict(val_ds, verbose=0)
    test_probs = model.predict(test_ds, verbose=0)
    preds = {
        "val_pred": np.argmax(val_probs, axis=1),
        "test_pred": np.argmax(test_probs, axis=1),
    }
    return model, history, preds


# %% Step 4: Phase 2 - Ablation Experiment (Feature Extraction + GridSearchCV SVM & RF)
def build_feature_extractor(trained_model: tf.keras.Model) -> tf.keras.Model:
    """Remove Dropout and Dense(softmax) head, returning GlobalAveragePooling2D features."""
    gap_layer = trained_model.get_layer("global_avg_pool")
    return tf.keras.Model(
        inputs=trained_model.input,
        outputs=gap_layer.output,
        name="MobileNetV3Large_FeatureExtractor",
    )


def extract_split_features(
    feature_extractor: tf.keras.Model,
    splits: dict[str, tuple[list[str], np.ndarray]],
    color_mode: str = "rgb",
    batch_size: int = BATCH_SIZE,
) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """Extract un-augmented feature vectors cleanly for Train, Val, and Test sets."""
    extracted: dict[str, tuple[np.ndarray, np.ndarray]] = {}
    for split_name in ("train", "val", "test"):
        paths, y = splits[split_name]
        # Note: augment=False & shuffle=False ensure deterministic 1:1 alignment with labels
        ds = build_tf_dataset(
            paths, y, color_mode=color_mode, batch_size=batch_size, augment=False, shuffle=False
        )
        feats = feature_extractor.predict(ds, verbose=0)
        extracted[split_name] = (feats, y)
        print(f"[Feature Extractor] {split_name:5s}: features shape = {feats.shape}")
    return extracted


def train_hybrid_ml_classifiers(
    extracted: dict[str, tuple[np.ndarray, np.ndarray]],
    seed: int = RANDOM_STATE,
) -> dict[str, dict[str, Any]]:
    """Tune and train SVM and Random Forest via GridSearchCV on extracted MobileNetV3 features."""
    X_train, y_train = extracted["train"]
    X_val, _ = extracted["val"]
    X_test, _ = extracted["test"]

    min_class_count = int(np.bincount(y_train).min())
    cv_splits = max(2, min(5, min_class_count))
    cv = StratifiedKFold(n_splits=cv_splits, shuffle=True, random_state=seed)

    # 4a. MobileNetV3 + SVM (StandardScaler inside Pipeline prevents CV fold leakage)
    print(f"\n[Phase 2a] GridSearchCV for SVM (cv={cv_splits})...")
    svm_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("svm", SVC(probability=True, random_state=seed)),
    ])
    svm_param_grid = {
        "svm__C": [0.1, 1, 10],
        "svm__kernel": ["linear", "rbf"],
    }
    svm_grid = GridSearchCV(
        svm_pipe,
        param_grid=svm_param_grid,
        cv=cv,
        scoring="accuracy",
        n_jobs=-1,
        refit=True,
    )
    svm_grid.fit(X_train, y_train)
    print(f"[Phase 2a] Best SVM Params: {svm_grid.best_params_} | Best CV Acc: {svm_grid.best_score_:.4f}")

    # 4b. MobileNetV3 + Random Forest
    print(f"\n[Phase 2b] GridSearchCV for Random Forest (cv={cv_splits})...")
    rf_clf = RandomForestClassifier(random_state=seed, n_jobs=-1)
    rf_param_grid = {
        "n_estimators": [50, 100, 200],
        "max_depth": [None, 10, 20],
        "min_samples_split": [2, 5, 10],
    }
    rf_grid = GridSearchCV(
        rf_clf,
        param_grid=rf_param_grid,
        cv=cv,
        scoring="accuracy",
        n_jobs=-1,
        refit=True,
    )
    rf_grid.fit(X_train, y_train)
    print(f"[Phase 2b] Best RF Params:  {rf_grid.best_params_} | Best CV Acc: {rf_grid.best_score_:.4f}")

    return {
        "MobileNetV3 + SVM": {
            "estimator": svm_grid.best_estimator_,
            "best_params": svm_grid.best_params_,
            "val_pred": svm_grid.best_estimator_.predict(X_val),
            "test_pred": svm_grid.best_estimator_.predict(X_test),
        },
        "MobileNetV3 + RF": {
            "estimator": rf_grid.best_estimator_,
            "best_params": rf_grid.best_params_,
            "val_pred": rf_grid.best_estimator_.predict(X_val),
            "test_pred": rf_grid.best_estimator_.predict(X_test),
        },
    }


# %% Step 5: Evaluation, Visualization & Paired t-Test
def plot_training_curves(
    history: tf.keras.callbacks.History,
    color_mode: str,
    output_dir: Path,
) -> Path:
    """Save Training vs. Validation Accuracy & Loss curves for Base MobileNetV3."""
    hist = history.history
    epochs_range = range(1, len(hist.get("loss", [])) + 1)

    fig, axes = plt.subplots(1, 2, figsize=(12, 4.5))
    axes[0].plot(epochs_range, hist.get("accuracy", []), marker="o", label="Train Accuracy")
    axes[0].plot(epochs_range, hist.get("val_accuracy", []), marker="s", label="Validation Accuracy")
    axes[0].set_title(f"MobileNetV3Large Accuracy ({color_mode.upper()})")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Accuracy")
    axes[0].legend()
    axes[0].grid(alpha=0.3)

    axes[1].plot(epochs_range, hist.get("loss", []), marker="o", label="Train Loss")
    axes[1].plot(epochs_range, hist.get("val_loss", []), marker="s", label="Validation Loss")
    axes[1].set_title(f"MobileNetV3Large Loss ({color_mode.upper()})")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("Categorical Cross-Entropy")
    axes[1].legend()
    axes[1].grid(alpha=0.3)

    plt.tight_layout()
    out_path = output_dir / f"training_curves_{color_mode}.png"
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out_path


def evaluate_and_plot_confusion_matrix(
    model_name: str,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    color_mode: str,
    output_dir: Path,
) -> tuple[pd.DataFrame, Path]:
    """Compute pd.crosstab confusion matrix, plot heatmap, and print classification report."""
    true_labels = [CLASS_NAMES[i] for i in y_true]
    pred_labels = [CLASS_NAMES[i] for i in y_pred]

    cm_df = pd.crosstab(
        pd.Series(true_labels, name="Actual"),
        pd.Series(pred_labels, name="Predicted"),
        dropna=False,
    ).reindex(index=CLASS_NAMES, columns=CLASS_NAMES, fill_value=0)

    print(f"\n=== Classification Report: {model_name} ({color_mode.upper()} Test Set) ===")
    print(
        classification_report(
            y_true,
            y_pred,
            labels=list(range(NUM_CLASSES)),
            target_names=CLASS_NAMES,
            digits=4,
            zero_division=0,
        )
    )
    print("Confusion Matrix (pd.crosstab):")
    print(cm_df)

    fig, ax = plt.subplots(figsize=(5.5, 4.5))
    if HAS_SEABORN:
        sns.heatmap(cm_df, annot=True, fmt="d", cmap="Blues", cbar=True, ax=ax)
    else:
        im = ax.imshow(cm_df.values, cmap="Blues")
        fig.colorbar(im, ax=ax)
        ax.set_xticks(range(NUM_CLASSES))
        ax.set_yticks(range(NUM_CLASSES))
        ax.set_xticklabels(CLASS_NAMES)
        ax.set_yticklabels(CLASS_NAMES)
        for i in range(NUM_CLASSES):
            for j in range(NUM_CLASSES):
                ax.text(j, i, str(cm_df.iloc[i, j]), ha="center", va="center", color="black")

    ax.set_title(f"{model_name} ({color_mode.upper()} Test)")
    ax.set_xlabel("Predicted Class")
    ax.set_ylabel("Actual Class")
    plt.tight_layout()

    safe_name = model_name.lower().replace(" ", "_").replace("+", "plus")
    out_path = output_dir / f"cm_{safe_name}_{color_mode}.png"
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return cm_df, out_path


def run_paired_ttest(
    y_true: np.ndarray,
    base_pred: np.ndarray,
    svm_pred: np.ndarray,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Perform a paired t-test on per-sample test correctness: MobileNetV3+SVM vs Base."""
    svm_correct = (svm_pred == y_true).astype(np.float64)
    base_correct = (base_pred == y_true).astype(np.float64)
    diff = svm_correct - base_correct

    if np.allclose(diff, 0.0):
        t_stat, p_val = 0.0, 1.0
    else:
        t_res = stats.ttest_rel(svm_correct, base_correct)
        t_stat = float(0.0 if np.isnan(t_res.statistic) else t_res.statistic)
        p_val = float(1.0 if np.isnan(t_res.pvalue) else t_res.pvalue)

    significant = bool(p_val < alpha)
    print("\n=== Paired t-Test: MobileNetV3 + SVM vs. Base MobileNetV3 (Test Set) ===")
    print(f"Base MobileNetV3 Test Acc:  {base_correct.mean():.4f}")
    print(f"MobileNetV3+SVM Test Acc:   {svm_correct.mean():.4f}")
    print(f"Mean Accuracy Difference:   {diff.mean():+.4f}")
    print(f"t-statistic = {t_stat:.4f}, p-value = {p_val:.6f} (alpha={alpha})")
    print(
        f"Statistically significant improvement at alpha={alpha}? "
        f"{'YES (reject H0)' if significant else 'NO (fail to reject H0)'}"
    )
    return {
        "t_statistic": t_stat,
        "p_value": p_val,
        "mean_diff": float(diff.mean()),
        "significant": significant,
    }


def run_experiment_for_color_mode(
    splits: dict[str, tuple[list[str], np.ndarray]],
    balanced_train: tuple[list[str], np.ndarray],
    color_mode: str,
    output_dir: Path,
    epochs: int = EPOCHS,
    batch_size: int = BATCH_SIZE,
    weights: str | None = "imagenet",
) -> dict[str, Any]:
    """Run Phase 1 + Phase 2 + Evaluation end-to-end for one color mode ('rgb' or 'grayscale')."""
    mode_dir = output_dir / color_mode
    mode_dir.mkdir(parents=True, exist_ok=True)
    _, val_y = splits["val"]
    _, test_y = splits["test"]

    raw_train_paths, raw_train_y = splits["train"]
    preview_path = save_augmentation_preview(raw_train_paths, raw_train_y, color_mode, output_dir)

    # Phase 1: Base MobileNetV3Large (trained on 1:1:1 balanced & augmented Training split)
    base_model, history, base_preds = train_phase1_mobilenetv3(
        splits=splits,
        balanced_train=balanced_train,
        color_mode=color_mode,
        epochs=epochs,
        batch_size=batch_size,
        weights=weights,
    )
    curves_path = plot_training_curves(history, color_mode, mode_dir)

    # Phase 2: Feature Extraction + SVM & Random Forest GridSearchCV
    feature_extractor = build_feature_extractor(base_model)
    extracted = extract_split_features(
        feature_extractor=feature_extractor,
        splits=splits,
        color_mode=color_mode,
        batch_size=batch_size,
    )
    ml_results = train_hybrid_ml_classifiers(extracted)

    # Save trained artifacts for downstream inference / reproducibility
    base_model.save(mode_dir / f"mobilenetv3_base_{color_mode}.keras")
    try:
        import joblib

        joblib.dump(
            {"estimator": ml_results["MobileNetV3 + SVM"]["estimator"], "classes": CLASS_NAMES, "best_params": ml_results["MobileNetV3 + SVM"]["best_params"]},
            mode_dir / f"mobilenetv3_svm_{color_mode}.joblib",
        )
        joblib.dump(
            {"estimator": ml_results["MobileNetV3 + RF"]["estimator"], "classes": CLASS_NAMES, "best_params": ml_results["MobileNetV3 + RF"]["best_params"]},
            mode_dir / f"mobilenetv3_rf_{color_mode}.joblib",
        )
    except ImportError:
        import pickle

        with open(mode_dir / f"mobilenetv3_svm_{color_mode}.pkl", "wb") as f:
            pickle.dump(ml_results["MobileNetV3 + SVM"]["estimator"], f)
        with open(mode_dir / f"mobilenetv3_rf_{color_mode}.pkl", "wb") as f:
            pickle.dump(ml_results["MobileNetV3 + RF"]["estimator"], f)

    # Evaluation across all 3 models
    model_eval_inputs = [
        ("Base MobileNetV3", base_preds["val_pred"], base_preds["test_pred"]),
        ("MobileNetV3 + SVM", ml_results["MobileNetV3 + SVM"]["val_pred"], ml_results["MobileNetV3 + SVM"]["test_pred"]),
        ("MobileNetV3 + RF", ml_results["MobileNetV3 + RF"]["val_pred"], ml_results["MobileNetV3 + RF"]["test_pred"]),
    ]

    summary_rows: list[dict[str, Any]] = []
    for name, val_pred, test_pred in model_eval_inputs:
        evaluate_and_plot_confusion_matrix(name, test_y, test_pred, color_mode, mode_dir)
        summary_rows.append({
            "Color Mode": color_mode.upper(),
            "Model": name,
            "Val Accuracy": round(float(accuracy_score(val_y, val_pred)), 4),
            "Test Accuracy": round(float(accuracy_score(test_y, test_pred)), 4),
        })

    summary_df = pd.DataFrame(summary_rows)
    print(f"\n=== Accuracy Comparison Table ({color_mode.upper()}) ===")
    print(summary_df.to_string(index=False))
    summary_df.to_csv(mode_dir / f"accuracy_summary_{color_mode}.csv", index=False)

    # Paired t-test (MobileNetV3 + SVM vs. Base MobileNetV3)
    ttest_res = run_paired_ttest(
        y_true=test_y,
        base_pred=base_preds["test_pred"],
        svm_pred=ml_results["MobileNetV3 + SVM"]["test_pred"],
    )

    return {
        "color_mode": color_mode,
        "summary_df": summary_df,
        "ttest": ttest_res,
        "curves_path": curves_path,
        "preview_path": preview_path,
    }


# %% Step 6: Synthetic Smoke-Test Generator (optional verification without external dataset)
def _create_synthetic_rbc_dataset(root: Path, per_class: int = 24) -> None:
    """Create minimal synthetic non-square Circular / Elongated / Other cell images."""
    rng = np.random.default_rng(RANDOM_STATE)
    sizes = [(180, 140), (200, 120), (160, 175)]
    for cls_idx, class_name in enumerate(CLASS_NAMES):
        cls_dir = root / class_name
        cls_dir.mkdir(parents=True, exist_ok=True)
        w, h = sizes[cls_idx % len(sizes)]
        for idx in range(per_class):
            bg = (242, 238, 246)
            img = Image.new("RGB", (w, h), bg)
            draw = ImageDraw.Draw(img)
            cx, cy = w // 2 + int(rng.integers(-8, 9)), h // 2 + int(rng.integers(-8, 9))
            fill = (165, 85, 145)
            if class_name == "Circular":
                r = int(rng.integers(30, 42))
                draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill, outline=(110, 50, 95), width=3)
            elif class_name == "Elongated":
                draw.polygon(
                    [(cx - 52, cy - 8), (cx, cy - 20), (cx + 52, cy - 6), (cx + 12, cy + 14), (cx - 16, cy + 14)],
                    fill=fill,
                )
            else:
                draw.polygon(
                    [(cx - 34, cy - 28), (cx + 38, cy - 20), (cx + 26, cy + 34), (cx - 30, cy + 22)],
                    fill=(140, 100, 165),
                )
            img.save(cls_dir / f"{class_name.lower()}_{idx:03d}.png")


# %% Step 7: CLI / Main Entrypoint
def parse_args() -> argparse.Namespace:
    default_mode = "grayscale" if USE_GRAYSCALE else "rgb"
    parser = argparse.ArgumentParser(
        description="Heliyon (2023)-inspired MobileNetV3 + SVM/RF Sickle Cell Classification Pipeline"
    )
    parser.add_argument(
        "--data-dir",
        type=str,
        default=str(DATA_DIR),
        help="Path to local dataset directory containing Circular/, Elongated/, Other/ subfolders.",
    )
    parser.add_argument(
        "--color-mode",
        choices=["rgb", "grayscale", "both"],
        default=default_mode,
        help="Run RGB, Grayscale, or both experiments (defaults to USE_GRAYSCALE setting).",
    )
    parser.add_argument(
        "--target-per-class",
        type=int,
        default=TARGET_PER_CLASS,
        help="Number of training samples per class after 1:1:1 balancing (default 3334 -> 10,002 total).",
    )
    parser.add_argument("--epochs", type=int, default=EPOCHS, help="Max Phase 1 epochs.")
    parser.add_argument("--batch-size", type=int, default=BATCH_SIZE, help="Batch size (default 32).")
    parser.add_argument(
        "--weights",
        type=str,
        default="imagenet",
        help="Keras backbone weights ('imagenet' or 'none' for offline testing).",
    )
    parser.add_argument(
        "--output-dir",
        type=str,
        default=str(OUTPUT_DIR),
        help="Directory to write plots, models, augmentation_preview.png, and CSV summaries.",
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Run full pipeline on an auto-generated synthetic 3-class RBC dataset.",
    )
    return parser.parse_args()


def main() -> None:
    set_global_seeds(RANDOM_STATE)
    args = parse_args()
    weights = None if args.weights.lower() == "none" else args.weights
    color_modes = ["rgb", "grayscale"] if args.color_mode == "both" else [args.color_mode]

    if args.smoke_test:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_root = Path(tmpdir)
            synth_data = tmp_root / "synthetic_data"
            synth_out = tmp_root / "outputs"
            _create_synthetic_rbc_dataset(synth_data, per_class=24)
            file_paths, labels = collect_image_paths(synth_data)
            splits = stratified_split_70_15_15(file_paths, labels, seed=RANDOM_STATE)
            smoke_target = min(args.target_per_class, 30)
            bal_paths, bal_y = balance_training_split(
                *splits["train"], target_per_class=smoke_target, seed=RANDOM_STATE
            )
            print_split_counts(
                f"After 1:1:1 Training Balance (TARGET_PER_CLASS={smoke_target})",
                {"train": (bal_paths, bal_y), "val": splits["val"], "test": splits["test"]},
            )
            all_summaries = []
            for mode in color_modes:
                res = run_experiment_for_color_mode(
                    splits=splits,
                    balanced_train=(bal_paths, bal_y),
                    color_mode=mode,
                    output_dir=synth_out,
                    epochs=args.epochs,
                    batch_size=args.batch_size,
                    weights=weights,
                )
                all_summaries.append(res["summary_df"])
                assert res["preview_path"].is_file(), "Missing augmentation_preview.png"
            combined = pd.concat(all_summaries, ignore_index=True)
            print("\n=== Combined RGB vs. Grayscale Smoke-Test Summary ===")
            print(combined.to_string(index=False))
        return

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    file_paths, labels = collect_image_paths(args.data_dir)
    splits = stratified_split_70_15_15(file_paths, labels, seed=RANDOM_STATE)
    bal_paths, bal_y = balance_training_split(
        *splits["train"], target_per_class=args.target_per_class, seed=RANDOM_STATE
    )
    print_split_counts(
        f"After 1:1:1 Training Balance (TARGET_PER_CLASS={args.target_per_class})",
        {"train": (bal_paths, bal_y), "val": splits["val"], "test": splits["test"]},
    )

    all_summaries = []
    for mode in color_modes:
        res = run_experiment_for_color_mode(
            splits=splits,
            balanced_train=(bal_paths, bal_y),
            color_mode=mode,
            output_dir=out_dir,
            epochs=args.epochs,
            batch_size=args.batch_size,
            weights=weights,
        )
        all_summaries.append(res["summary_df"])

    combined = pd.concat(all_summaries, ignore_index=True)
    combined.to_csv(out_dir / "accuracy_summary_combined.csv", index=False)
    print("\n=== Combined Experiment Summary ===")
    print(combined.to_string(index=False))


if __name__ == "__main__":
    main()
