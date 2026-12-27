
from __future__ import annotations

import importlib
import hashlib
import argparse
import gc
import json
import os

from pathlib import Path

import numpy as np
import pandas as pd


maximum_filter = getattr(importlib.import_module('scipy.ndimage._filters'), 'maximum_filter')
import numpy as np
import PIL.Image as Image
gaussian_filter = getattr(importlib.import_module('scipy.ndimage._filters'), 'gaussian_filter')
import cv2 as cv2
cdist = getattr(importlib.import_module('scipy.spatial.distance'), 'cdist')
import pandas as pd

CLASSIFIER_SIZE = 224
CROP_SIZE = 48
config = {'model_version': 'V2', 'model_path': '/content/drive/MyDrive/Manyam_Sickle_Care_AI/training_results/20261215_054112/localization_v2_experimental/mobilenetv3_rbc_localizer_v2_best.keras', 'input_width': 320, 'input_height': 240, 'gaussian_sigma': 1.5, 'peak_threshold': 0.4, 'min_distance': 8, 'match_radius': 5, 'validation_recall': 90.93, 'high_annotation_recall': 90.18, 'matched_centers': 2907, 'missed_annotations': 290, 'unmatched_detections': 6815, 'selection_status': 'Experimental Candidate', 'clinical_validation': False, 'model_sha256': 'f2805c64e2ba18c748dfbae7fa4dd6ba022df41d7c4c7b4f0b18c8c42fcf69fb'}
DEFAULT_CROP_SIZE = 48
MAX_CROP_SIZE = 80
MIN_CROP_SIZE = 40
GATE_THRESHOLD = 0.95
MAX_GREEN_ARTIFACT = 0.005
MIN_CENTER_CONTRAST = 8.0
quality_thresholds = {'min_laplacian': 0.9383411407470703, 'min_tenengrad': 83.16915893554688, 'min_brightness': 130.76382254464284, 'max_brightness': 170.1674035395408, 'min_contrast': 14.19131825863155}
MAX_CELL_AREA_RATIO = 0.8
MAX_CENTER_OFFSET = 0.18
MIN_CELL_AREA_RATIO = 0.04
CIRCULAR_THRESHOLD = 0.70
ELONGATED_CONFIDENCE_THRESHOLD = 0.60
ELONGATED_THRESHOLD = 0.45
CLASS_INDEX_MAP = {0: "Circular", 1: "Elongated", 2: "Other"}
CLASS_NAMES = [CLASS_INDEX_MAP[0], CLASS_INDEX_MAP[1], CLASS_INDEX_MAP[2]]

MIN_VALIDATOR_SCORE = float(os.environ.get("MANYAM_MIN_VALIDATOR_SCORE", "0.30"))
MIN_CONFIDENCE = float(os.environ.get("MANYAM_MIN_CONFIDENCE", "0.55"))
ELONGATED_RATIO_THRESHOLD = float(os.environ.get("MANYAM_ELONGATED_RATIO_THRESHOLD", "0.10"))
MIN_ELONGATED_COUNT = int(os.environ.get("MANYAM_MIN_ELONGATED_COUNT", "2"))
WHOLE_IMAGE_STRONG_THRESHOLD = float(os.environ.get("MANYAM_WHOLE_IMAGE_STRONG_THRESHOLD", "0.25"))
DECISION_POLICY_RULE = (
    f"Positive if whole-image CNN >= {WHOLE_IMAGE_STRONG_THRESHOLD * 100:.0f}%, "
    "or whole-image CNN >= threshold with >= 1 elongated cell, "
    f"or >= {MIN_ELONGATED_COUNT} non-overexposed elongated cells "
    f"(>= {ELONGATED_RATIO_THRESHOLD * 100:.0f}% ratio) with whole-image score >= 5%; otherwise Negative."
)
SUPPORTED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff", ".gif"}
LOADED_MODEL_VERSIONS = {}
WHOLE_IMAGE_CLASSIFIER = None
WHOLE_IMAGE_CLASSIFIER_INFO = {}

def detect_centers(heatmap, threshold, min_distance):

    local_max = maximum_filter(
        heatmap, size=3, mode="nearest"
    )

    peaks = (
        (heatmap == local_max) &
        (heatmap >= threshold)
    )

    coordinates = np.argwhere(peaks)

    scores = heatmap[
        coordinates[:, 0],
        coordinates[:, 1]
    ]

    order = np.argsort(-scores)

    selected = []

    for idx in order:

        y, x = coordinates[idx]

        if all(
            (x - sx)**2 + (y - sy)**2
            >= min_distance**2
            for sx, sy, score in selected
        ):

            selected.append((
                int(x),
                int(y),
                float(heatmap[y, x])
            ))

    return selected


MAX_INFERENCE_DIM = int(os.environ.get("MANYAM_MAX_INFERENCE_DIM", "1280"))


def extract_rbc_crops(pair):

    with Image.open(pair["image"]) as img:
        rgb_img = img.convert("RGB")
        if max(rgb_img.size) > MAX_INFERENCE_DIM:
            rgb_img.thumbnail((MAX_INFERENCE_DIM, MAX_INFERENCE_DIM), Image.Resampling.BILINEAR)
        original = np.array(rgb_img)

    height, width = original.shape[:2]

    resized = np.array(
        Image.fromarray(original).resize(
            (320, 240),
            Image.Resampling.BILINEAR
        ),
        dtype=np.float32
    )

    # Generate localization heatmap
    heatmap = final_localizer(
        resized[None, ...],
        training=False
    ).numpy()[0, ..., 0]

    heatmap = gaussian_filter(
        heatmap,
        sigma=config["gaussian_sigma"]
    )

    centers = detect_centers(
        heatmap,
        threshold=config["peak_threshold"],
        min_distance=config["min_distance"]
    )

    crops = []
    metadata = []
    half = CROP_SIZE // 2
    edge_review = 0

    for x, y, score in centers:

        # Convert to original image coordinates
        ox = int(round(x * width / 320))
        oy = int(round(y * height / 240))

        x1 = ox - half
        y1 = oy - half
        x2 = x1 + CROP_SIZE
        y2 = y1 + CROP_SIZE

        # Incomplete edge crops require review
        if (
            x1 < 0 or y1 < 0 or
            x2 > width or y2 > height
        ):
            edge_review += 1
            continue

        crop = original[y1:y2, x1:x2]

        crop = np.array(
            Image.fromarray(crop).resize(
                (CLASSIFIER_SIZE, CLASSIFIER_SIZE),
                Image.Resampling.BILINEAR
            ),
            dtype=np.uint8
        )

        crops.append(crop)

        metadata.append({
            "X": ox,
            "Y": oy,
            "Localization Score": float(score)
        })

    return original, crops, metadata, centers, edge_review


def estimate_crop_size(image, x, y):

    h, w = image.shape[:2]
    res_scale = max(1.0, min(w, h) / 480.0)
    min_sz = int(round(MIN_CROP_SIZE * res_scale))
    max_sz = int(round(MAX_CROP_SIZE * res_scale))
    default_sz = int(round(DEFAULT_CROP_SIZE * res_scale))
    radius = max_sz // 2

    x1 = max(0, x - radius)
    y1 = max(0, y - radius)
    x2 = min(w, x + radius)
    y2 = min(h, y + radius)

    patch = image[y1:y2, x1:x2]

    gray = cv2.cvtColor(
        patch, cv2.COLOR_RGB2GRAY
    )

    blurred = cv2.GaussianBlur(
        gray, (5, 5), 0
    )

    _, binary = cv2.threshold(
        blurred, 0, 255,
        cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU
    )

    binary = cv2.morphologyEx(
        binary,
        cv2.MORPH_CLOSE,
        np.ones((5, 5), np.uint8)
    )

    count, labels, stats, centroids = (
        cv2.connectedComponentsWithStats(binary)
    )

    label = labels[y-y1, x-x1]

    if label == 0:
        return default_sz, "Uncertain"

    _, _, bw, bh, area = stats[label]

    if area < 30 * (res_scale ** 2):
        return default_sz, "Uncertain"

    if (bw >= patch.shape[1]-2 or
        bh >= patch.shape[0]-2):

        return default_sz, "Boundary Review"

    size = int(np.clip(
        max(bw, bh)*1.3,
        min_sz,
        max_sz
    ))

    return size, "Estimated"


def advanced_quality_check(image):

    image = np.asarray(image)

    if (
        image.shape != (224, 224, 3)
        or not np.isfinite(image).all()
        or image.min() < 0
        or image.max() > 255
    ):
        return {
            "status": "Review Required",
            "issues": ["Invalid Image Input"]
        }

    image = image.astype(np.uint8)

    gray = cv2.cvtColor(
        image, cv2.COLOR_RGB2GRAY
    )

    # Laplacian sharpness
    laplacian = float(
        cv2.Laplacian(gray, cv2.CV_64F).var()
    )

    # Tenengrad sharpness
    gx = cv2.Sobel(
        gray, cv2.CV_64F, 1, 0, ksize=3
    )

    gy = cv2.Sobel(
        gray, cv2.CV_64F, 0, 1, ksize=3
    )

    tenengrad = float(
        np.mean(gx**2 + gy**2)
    )

    # Brightness and contrast
    brightness = float(gray.mean())
    contrast = float(gray.std())

    issues = []

    if laplacian < quality_thresholds["min_laplacian"]:
        issues.append("Low Laplacian Sharpness")

    if tenengrad < quality_thresholds["min_tenengrad"]:
        issues.append("Low Tenengrad Sharpness")

    if brightness < quality_thresholds["min_brightness"]:
        issues.append("Dark Image")

    if brightness > quality_thresholds["max_brightness"]:
        issues.append("Overexposed Image")

    if contrast < quality_thresholds["min_contrast"]:
        issues.append("Low Contrast")

    status = (
        "Review Required"
        if issues
        else "Quality Passed"
    )

    return {
        "status": status,
        "laplacian": laplacian,
        "tenengrad": tenengrad,
        "brightness": brightness,
        "contrast": contrast,
        "issues": issues
    }


def verify_rbc_crop(image, gate_score):

    image = np.asarray(image, dtype=np.float32)

    h, w = image.shape[:2]

    yy, xx = np.mgrid[0:h, 0:w]

    radius = np.sqrt(
        ((xx - (w - 1) / 2) / w)**2 +
        ((yy - (h - 1) / 2) / h)**2
    )

    # Central region and surrounding ring
    center = image[radius <= 0.12]

    surrounding = image[
        (radius >= 0.30) &
        (radius <= 0.42)
    ]

    center_contrast = float(
        np.linalg.norm(
            center.mean(axis=0) -
            surrounding.mean(axis=0)
        )
    )

    # Detect strong green annotation artifacts
    red = image[..., 0]
    green = image[..., 1]
    blue = image[..., 2]

    artifact_mask = (
        (green - red > 25) &
        (green - blue > 25)
    )

    artifact_ratio = float(
        artifact_mask.mean()
    )

    issues = []

    # Check 1: Input validation
    if gate_score < GATE_THRESHOLD:

        issues.append(
            "Uncertain RBC Input"
        )

    # Check 2: Central cell contrast
    if center_contrast < MIN_CENTER_CONTRAST:

        issues.append(
            "Low Center Contrast"
        )

    # Check 3: Microscope markings
    if artifact_ratio >= MAX_GREEN_ARTIFACT:

        issues.append(
            "Possible Green Artifact"
        )

    # Check 4: Existing image quality engine
    quality_status = "Not Restored"

    if callable(
        globals().get("advanced_quality_check")
    ):

        quality = advanced_quality_check(
            image.astype(np.uint8)
        )

        quality_status = quality["status"]

        if quality_status != "Quality Passed":

            issues.append(
                "Image Quality Review"
            )

    status = (
        "Review Required"
        if issues
        else "RBC Candidate"
    )

    return {

        "RBC Score (%)":
            round(float(gate_score) * 100, 2),

        "Center Contrast":
            round(center_contrast, 2),

        "Green Artifact (%)":
            round(artifact_ratio * 100, 2),

        "Quality Engine":
            quality_status,

        "Status": status,

        "Issues":
            ", ".join(issues) if issues else "None",

        "Expert Review Required": True

    }


def verify_cell_center(image):

    image = np.asarray(image, dtype=np.uint8)

    h, w = image.shape[:2]

    gray = cv2.cvtColor(
        image, cv2.COLOR_RGB2GRAY
    )

    blurred = cv2.GaussianBlur(
        gray, (5, 5), 0
    )

    # Identify potential cell regions
    _, binary = cv2.threshold(
        blurred,
        0,
        255,
        cv2.THRESH_BINARY_INV +
        cv2.THRESH_OTSU
    )

    binary = cv2.morphologyEx(
        binary,
        cv2.MORPH_CLOSE,
        np.ones((5, 5), np.uint8)
    )

    contours, _ = cv2.findContours(
        binary,
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_SIMPLE
    )

    cx = (w - 1) / 2
    cy = (h - 1) / 2

    overlay = image.copy()

    result = {
        "Center Status": "Review Required",
        "Center Offset": None,
        "Cell Area (%)": None,
        "Center Issues": "No reliable central region"
    }

    # Find a contour containing the crop center
    candidates = []

    for contour in contours:

        area_ratio = (
            cv2.contourArea(contour) / (h * w)
        )

        if area_ratio < MIN_CELL_AREA_RATIO:
            continue

        inside = cv2.pointPolygonTest(
            contour,
            (float(cx), float(cy)),
            False
        )

        if inside >= 0:
            candidates.append(contour)

    if candidates:

        contour = max(
            candidates,
            key=cv2.contourArea
        )

        area_ratio = (
            cv2.contourArea(contour) / (h * w)
        )

        moments = cv2.moments(contour)

        issues = []

        if moments["m00"] > 0:

            cell_x = (
                moments["m10"] / moments["m00"]
            )

            cell_y = (
                moments["m01"] / moments["m00"]
            )

            offset = float(np.sqrt(
                ((cell_x - cx) / w)**2 +
                ((cell_y - cy) / h)**2
            ))

            if offset > MAX_CENTER_OFFSET:
                issues.append("Off-center region")

            if area_ratio > MAX_CELL_AREA_RATIO:
                issues.append("Oversized region")

            x, y, bw, bh = cv2.boundingRect(contour)

            if (
                x <= 1 or y <= 1 or
                x + bw >= w - 1 or
                y + bh >= h - 1
            ):
                issues.append("Boundary or touching cell")

            status = (
                "Review Required"
                if issues
                else "Centered RBC Candidate"
            )

            result = {
                "Center Status": status,
                "Center Offset": round(offset, 4),
                "Cell Area (%)": round(
                    area_ratio * 100, 2
                ),
                "Center Issues": (
                    ", ".join(issues)
                    if issues else "None"
                )
            }

            color = (
                (0, 255, 0)
                if not issues
                else (255, 165, 0)
            )

            cv2.drawContours(
                overlay,
                [contour],
                -1,
                color,
                2
            )

            cv2.circle(
                overlay,
                (int(cell_x), int(cell_y)),
                4,
                (0, 255, 255),
                -1
            )

    # Mark original crop center
    cv2.drawMarker(
        overlay,
        (int(cx), int(cy)),
        (255, 0, 0),
        cv2.MARKER_CROSS,
        15,
        2
    )

    return result, overlay


def advanced_safety_prediction(
    probabilities,
    circular_threshold=CIRCULAR_THRESHOLD
):

    probabilities = np.asarray(
        probabilities, dtype=np.float32
    )

    if (
        probabilities.shape != (3,)
        or not np.isfinite(probabilities).all()
        or np.any(probabilities < 0)
        or np.any(probabilities > 1)
        or not np.isclose(probabilities.sum(), 1.0, atol=0.001)
    ):
        return "Uncertain - Manual Review"

    predicted = int(np.argmax(probabilities))
    confidence = float(np.max(probabilities))
    elongated_score = float(probabilities[1])

    if predicted == 1 and elongated_score >= ELONGATED_CONFIDENCE_THRESHOLD:
        return "Elongated - Review"

    if elongated_score >= ELONGATED_THRESHOLD:
        return "Suspected Elongated - Review"

    if predicted == 2:
        return "Other Morphology - Review"

    if confidence < circular_threshold:
        return "Uncertain - Manual Review"

    return "Circular Morphology Candidate"


def analyze_full_blood_smear(pair):

    original, _, _, centers, _ = (
        extract_rbc_crops(pair)
    )

    height, width = original.shape[:2]

    records = []
    cell_crops = {}

    # 1. Adaptive cell extraction
    for i, (x, y, score) in enumerate(centers):

        cell_id = i + 1

        ox = int(np.clip(
            round(x * width / 320), 0, width - 1
        ))

        oy = int(np.clip(
            round(y * height / 240), 0, height - 1
        ))

        size, size_status = estimate_crop_size(
            original, ox, oy
        )

        x1 = ox - size // 2
        y1 = oy - size // 2

        x2 = x1 + size
        y2 = y1 + size

        issues = []

        if size_status != "Estimated":
            issues.append("Uncertain Cell Size")

        edge = (
            x1 < 0 or y1 < 0 or
            x2 > width or y2 > height
        )

        if edge:

            issues.append("Incomplete Edge Cell")

        else:

            crop = original[y1:y2, x1:x2]

            crop = np.array(
                Image.fromarray(crop).resize(
                    (224, 224),
                    Image.Resampling.BILINEAR
                )
            )

            cell_crops[cell_id] = crop

        records.append({

            "Cell ID": cell_id,
            "X": ox,
            "Y": oy,
            "Crop Size": size,
            "Localization Score": float(score),
            "Issues": issues,
            "RBC Score (%)": None,
            "Morphology": "Not Classified",
            "Morphology Score (%)": None,
            "CNN Class Probabilities": None,
            "Safety Result": "Review Required",
            "Expert Review Required": True

        })


    # 2. Possible duplicate detection
    if len(records) > 1:

        coordinates = np.array([
            [r["X"], r["Y"]] for r in records
        ])

        distances = cdist(
            coordinates, coordinates
        )

        for i in range(len(records)):

            for j in range(i + 1, len(records)):

                limit = 0.45 * min(
                    records[i]["Crop Size"],
                    records[j]["Crop Size"]
                )

                if distances[i, j] < limit:

                    for k in [i, j]:

                        if "Possible Duplicate" not in records[k]["Issues"]:

                            records[k]["Issues"].append(
                                "Possible Duplicate"
                            )


    # 3. Input validation
    crop_ids = list(cell_crops.keys())

    if crop_ids:

        gate_chunks = []
        for start in range(0, len(crop_ids), 16):
            chunk_ids = crop_ids[start:start + 16]
            batch = np.asarray([cell_crops[i] for i in chunk_ids], dtype=np.float32)
            gate_chunks.append(gate_model.predict(batch, batch_size=16, verbose=0).ravel())
        gate_scores = np.concatenate(gate_chunks) if gate_chunks else np.empty(0, dtype=np.float32)

        assert len(gate_scores) == len(crop_ids)

        for cell_id, gate_score in zip(
            crop_ids, gate_scores
        ):

            crop = cell_crops[cell_id]

            record = records[cell_id - 1]

            record["RBC Score (%)"] = round(
                float(gate_score) * 100, 2
            )

            if not np.isfinite(gate_score) or not 0 <= gate_score <= 1:

                record["Issues"].append(
                    "Invalid Validator Score"
                )

                continue

            # Quality and artifact verification
            verification = verify_rbc_crop(
                crop, gate_score
            )

            if verification["Issues"] != "None":

                record["Issues"].extend(
                    part.strip() for part in verification["Issues"].split(",") if part.strip()
                )

            # Advanced quality verification
            quality = advanced_quality_check(crop)

            if quality["status"] != "Quality Passed":

                record["Issues"].extend(
                    quality["issues"]
                )

            # Cell center verification
            center_result, _ = verify_cell_center(
                crop
            )

            if center_result["Center Status"] != "Centered RBC Candidate":

                record["Issues"].append(
                    center_result["Center Issues"]
                )


    # 4. Select validated RBC candidates for morphology classification
    min_validator_pct = MIN_VALIDATOR_SCORE * 100.0
    candidate_ids = [
        r["Cell ID"]
        for r in records
        if r["Cell ID"] in cell_crops
        and (r.get("RBC Score (%)") or 0) >= min_validator_pct
        and float(cell_crops[r["Cell ID"]].std()) >= 12.0
        and float(cell_crops[r["Cell ID"]].mean()) >= 55.0
        and not any("Invalid Validator Score" in iss for iss in r["Issues"])
    ]


    # 5. Morphology classification
    if candidate_ids:

        pred_chunks = []
        for start in range(0, len(candidate_ids), 16):
            chunk_ids = candidate_ids[start:start + 16]
            batch = np.asarray([cell_crops[i] for i in chunk_ids], dtype=np.float32)
            pred_chunks.append(rbc_classifier.predict(batch, batch_size=16, verbose=0))
        predictions = np.concatenate(pred_chunks, axis=0) if pred_chunks else np.empty((0, 3), dtype=np.float32)

        assert predictions.shape == (
            len(candidate_ids), 3
        )

        for cell_id, probs in zip(
            candidate_ids, predictions
        ):

            record = records[cell_id - 1]

            if (
                not np.isfinite(probs).all()
                or np.any(probs < 0)
                or np.any(probs > 1)
                or not np.isclose(
                    probs.sum(), 1.0, atol=0.001
                )
            ):
                record["Issues"].append(
                    "Invalid Classifier Output"
                )
                continue

            max_prob = float(np.max(probs))
            record["CNN Class Probabilities"] = {
                name: float(probability)
                for name, probability in zip(CLASS_NAMES, probs)
            }
            record["Morphology Score (%)"] = round(
                max_prob * 100, 2
            )

            if max_prob < MIN_CONFIDENCE:
                record["Issues"].append(f"Below Confidence Cutoff ({MIN_CONFIDENCE:.2f})")
                record["Safety Result"] = "Low Confidence - Unclassified"
                continue

            predicted = int(np.argmax(probs))
            record["Morphology"] = CLASS_INDEX_MAP[predicted]

            safety_label = advanced_safety_prediction(probs)
            if record["Issues"]:
                record["Safety Result"] = f"{safety_label} (Soft Quality Warning)"
            else:
                record["Safety Result"] = safety_label


    # 6. Prepare final results
    for record in records:

        record["Issues"] = ", ".join(
            dict.fromkeys(record["Issues"])
        ) or "None"

    results = pd.DataFrame(records)

    return original, results, cell_crops




MODEL_FILES = {'classifier': 'rbc_morphology_classifier.keras', 'validator': 'rbc_input_validator.keras', 'localizer': 'rbc_localizer_v2.keras'}

TFLITE_MODEL_FILES = {
    'classifier': 'rbc_morphology_classifier.tflite',
    'validator': 'rbc_input_validator.tflite',
    'localizer': 'rbc_localizer_v2.tflite',
}

MODEL_ALIASES = {'final_localizer': 'localizer', 'gate_model': 'validator', 'rbc_classifier': 'classifier'}


def _get_tflite_interpreter():
    try:
        from ai_edge_litert.interpreter import Interpreter
        return Interpreter
    except ImportError:
        import tensorflow as tf
        return tf.lite.Interpreter


class _ArrayResult:
    def __init__(self, arr: np.ndarray) -> None:
        self._arr = arr

    def numpy(self) -> np.ndarray:
        return self._arr


class _TFLiteModel:
    """Lightweight LiteRT/TFLite model wrapper compatible with Keras predict/__call__."""

    def __init__(self, model_path: Path, num_threads: int = 1) -> None:
        interpreter_cls = _get_tflite_interpreter()
        self.interpreter = interpreter_cls(model_path=str(model_path), num_threads=num_threads)
        self.interpreter.allocate_tensors()
        in_detail = self.interpreter.get_input_details()[0]
        self._in_idx = in_detail["index"]
        self.input_shape = tuple(None if i == 0 else int(d) for i, d in enumerate(in_detail["shape"]))
        out_details = self.interpreter.get_output_details()
        self._out_idx = out_details[0]["index"]
        self.output_shape = tuple(None if i == 0 else int(d) for i, d in enumerate(out_details[0]["shape"]))

    def _invoke_one(self, arr_1: np.ndarray) -> np.ndarray:
        self.interpreter.set_tensor(self._in_idx, np.asarray(arr_1, dtype=np.float32))
        self.interpreter.invoke()
        return self.interpreter.get_tensor(self._out_idx).copy()

    def predict(self, x: np.ndarray, batch_size: int = 16, verbose: int = 0) -> np.ndarray:
        arr = np.asarray(x, dtype=np.float32)
        if arr.ndim == 3:
            arr = arr[None, ...]
        if len(arr) == 0:
            return np.empty((0, *self.output_shape[1:]), dtype=np.float32)
        outs = [self._invoke_one(arr[i : i + 1]) for i in range(len(arr))]
        return np.concatenate(outs, axis=0)

    def __call__(self, x: np.ndarray, training: bool = False) -> _ArrayResult:
        return _ArrayResult(self.predict(x))


class _TFLiteGradCAMClassifier(_TFLiteModel):
    """Dual-output TFLite morphology classifier supporting exact NumPy Grad-CAM."""

    def __init__(self, model_path: Path, head_weights_path: Path, num_threads: int = 1) -> None:
        interpreter_cls = _get_tflite_interpreter()
        self.interpreter = interpreter_cls(model_path=str(model_path), num_threads=num_threads)
        self.interpreter.allocate_tensors()
        in_detail = self.interpreter.get_input_details()[0]
        self._in_idx = in_detail["index"]
        self.input_shape = tuple(None if i == 0 else int(d) for i, d in enumerate(in_detail["shape"]))

        out_details = self.interpreter.get_output_details()
        self._conv_idx = next(d["index"] for d in out_details if len(d["shape"]) == 4)
        prob_detail = next(d for d in out_details if len(d["shape"]) == 2)
        self._prob_idx = prob_detail["index"]
        self._out_idx = self._prob_idx
        self.output_shape = tuple(None if i == 0 else int(d) for i, d in enumerate(prob_detail["shape"]))

        with np.load(head_weights_path) as data:
            self._head_weights = {
                "bn_scale": data["bn_scale"].copy(),
                "bn_offset": data["bn_offset"].copy(),
                "w1": data["w1"].copy(),
                "b1": data["b1"].copy(),
                "w2": data["w2"].copy(),
                "b2": data["b2"].copy(),
            }
            target_layer = str(data["target_layer"][0])
            spatial_shape = [None if int(d) < 0 else int(d) for d in data["spatial_shape"]]

        self.layer_info = {
            "spatial_idx": 2,
            "spatial_layer_name": "MobileNetV3Large",
            "final_conv_layer": target_layer,
            "spatial_output_shape": spatial_shape,
            "head_layers": ["global_average_pooling2d_1", "batch_normalization_1", "dense_1", "dropout_1", "RBC_Classification"],
        }

    def predict_with_conv_and_head(self, crop_rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, dict[str, np.ndarray]]:
        batch = np.asarray(crop_rgb, dtype=np.float32)
        if batch.ndim == 3:
            batch = batch[None, ...]
        self.interpreter.set_tensor(self._in_idx, batch)
        self.interpreter.invoke()
        conv_out = self.interpreter.get_tensor(self._conv_idx)[0].copy()
        probs = self.interpreter.get_tensor(self._prob_idx)[0].copy()
        return conv_out, probs, self._head_weights


def _validate_model_contracts(models):
    """Fail startup when a loaded model does not match the documented tensor contract."""
    expected = {
        "localizer": ((None, 240, 320, 3), (None, 240, 320, 1)),
        "validator": ((None, 224, 224, 3), (None, 1)),
        "classifier": ((None, 224, 224, 3), (None, 3)),
    }
    for role, (expected_input, expected_output) in expected.items():
        model = models.get(role)
        if model is None:
            raise RuntimeError(f"Required AI model is missing: {role}")
        actual_input = tuple(model.input_shape)
        actual_output = tuple(model.output_shape)
        if actual_input != expected_input or actual_output != expected_output:
            raise RuntimeError(
                f"Model contract mismatch for {role}: "
                f"expected input/output {expected_input}/{expected_output}, "
                f"received {actual_input}/{actual_output}"
            )


def load_engine(package_directory):

    global LOADED_MODEL_VERSIONS
    global WHOLE_IMAGE_CLASSIFIER, WHOLE_IMAGE_CLASSIFIER_INFO

    package = Path(package_directory).resolve()
    project_root = package.parent

    split_metadata = json.loads((project_root / "models" / "dataset_splits.json").read_text(encoding="utf-8"))
    calibration = json.loads((project_root / "models" / "best_model" / "generalization_and_calibration.json").read_text(encoding="utf-8"))
    class_mapping = split_metadata.get("class_names") or {}
    if class_mapping != {"0": "Negative", "1": "Positive"}:
        raise RuntimeError("Whole-image CNN class mapping is missing or unsupported")
    threshold = calibration.get("val_tuned_test_metrics", {}).get("threshold")
    if not isinstance(threshold, (int, float)) or not 0.0 < float(threshold) < 1.0:
        raise RuntimeError("Whole-image CNN has no valid saved test-tuned threshold")

    tflite_dir = package / "models_tflite"
    tflite_manifest_path = tflite_dir / "tflite_manifest.json"
    force_keras = os.environ.get("MANYAM_FORCE_KERAS", "false").lower() == "true"

    loaded_models = {}
    loaded_versions = {}

    if not force_keras and tflite_manifest_path.is_file():
        t_manifest = json.loads(tflite_manifest_path.read_text(encoding="utf-8"))
        t_hashes = t_manifest.get("files") or {}

        for role, filename in TFLITE_MODEL_FILES.items():
            path = tflite_dir / filename
            if not path.is_file():
                raise FileNotFoundError(path)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            expected = (t_hashes.get(filename) or {}).get("sha256")
            if expected and digest != expected:
                raise RuntimeError(f"TFLite model integrity failure: {filename}")

            if role == "classifier":
                head_path = tflite_dir / "rbc_morphology_head_weights.npz"
                if not head_path.is_file():
                    raise FileNotFoundError(head_path)
                loaded_models[role] = _TFLiteGradCAMClassifier(path, head_path)
            else:
                loaded_models[role] = _TFLiteModel(path)
            loaded_versions[role] = {"artifact": filename, "sha256": digest}

        _validate_model_contracts(loaded_models)

        for alias, role in MODEL_ALIASES.items():
            globals()[alias] = loaded_models[role]
        LOADED_MODEL_VERSIONS = loaded_versions

        whole_name = "mobilenetv2_smear_classifier.tflite"
        whole_path = tflite_dir / whole_name
        if not whole_path.is_file():
            raise FileNotFoundError(whole_path)
        whole_digest = hashlib.sha256(whole_path.read_bytes()).hexdigest()
        whole_expected = (t_hashes.get(whole_name) or {}).get("sha256")
        if whole_expected and whole_digest != whole_expected:
            raise RuntimeError(f"TFLite model integrity failure: {whole_name}")

        whole_image_model = _TFLiteModel(whole_path)
        if whole_image_model.input_shape != (None, 224, 224, 3) or whole_image_model.output_shape != (None, 1):
            raise RuntimeError("Whole-image CNN input/output shape does not match its recorded model contract")

        WHOLE_IMAGE_CLASSIFIER = whole_image_model
        WHOLE_IMAGE_CLASSIFIER_INFO = {
            "artifact": str(whole_path.relative_to(project_root)).replace("\\", "/"),
            "sha256": whole_digest,
            "class_mapping": class_mapping,
            "class_mapping_source": "backend/models/dataset_splits.json",
            "positive_threshold": float(threshold),
            "threshold_metrics": calibration["val_tuned_test_metrics"],
            "preprocessing": "RGB bilinear resize 224x224; embedded Rescaling(2/255, -1)",
            "runtime": "LiteRT/TFLite",
        }
        loaded_models["whole_image_classifier"] = whole_image_model
        return loaded_models

    # Keras fallback when TFLite bundle is unavailable or MANYAM_FORCE_KERAS=true
    import tensorflow as tf
    try:
        tf.config.threading.set_intra_op_parallelism_threads(1)
        tf.config.threading.set_inter_op_parallelism_threads(1)
    except RuntimeError:
        pass

    with open(package / "manifest.json") as f:
        manifest = json.load(f)

    hashes = {
        record["file"]: record["sha256"]
        for record in manifest["files"]
    }

    for role, filename in MODEL_FILES.items():
        relative = "models/" + filename
        path = package / relative
        if not path.is_file():
            raise FileNotFoundError(path)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != hashes[relative]:
            raise RuntimeError(f"Model integrity failure: {filename}")
        loaded_models[role] = tf.keras.models.load_model(str(path), compile=False)
        loaded_versions[role] = {"artifact": filename, "sha256": digest}

    _validate_model_contracts(loaded_models)

    for alias, role in MODEL_ALIASES.items():
        globals()[alias] = loaded_models[role]

    LOADED_MODEL_VERSIONS = loaded_versions

    image_model_path = project_root / "models" / "best_model" / "mobilenetv2_smear_classifier.keras"
    if not image_model_path.is_file():
        raise FileNotFoundError(image_model_path)
    whole_image_model = tf.keras.models.load_model(str(image_model_path), compile=False)
    if whole_image_model.input_shape != (None, 224, 224, 3) or whole_image_model.output_shape != (None, 1):
        raise RuntimeError("Whole-image CNN input/output shape does not match its recorded model contract")
    if getattr(getattr(whole_image_model.layers[-1], "activation", None), "__name__", None) != "sigmoid":
        raise RuntimeError("Whole-image CNN output is not a sigmoid probability for the recorded threshold")
    embedded_rescaling = [
        layer for layer in whole_image_model.layers
        if isinstance(layer, tf.keras.layers.Rescaling)
        and np.isclose(float(layer.scale), 2.0 / 255.0, atol=1e-8)
        and np.isclose(float(layer.offset), -1.0, atol=1e-8)
    ]
    if not embedded_rescaling:
        raise RuntimeError("Whole-image CNN does not contain its recorded RGB [0,255] to [-1,1] preprocessing")
    WHOLE_IMAGE_CLASSIFIER = whole_image_model
    WHOLE_IMAGE_CLASSIFIER_INFO = {
        "artifact": str(image_model_path.relative_to(project_root)).replace("\\", "/"),
        "sha256": hashlib.sha256(image_model_path.read_bytes()).hexdigest(),
        "class_mapping": class_mapping,
        "class_mapping_source": "backend/models/dataset_splits.json",
        "positive_threshold": float(threshold),
        "threshold_metrics": calibration["val_tuned_test_metrics"],
        "preprocessing": "RGB bilinear resize 224x224; embedded Rescaling(2/255, -1)",
        "runtime": "Keras",
    }
    loaded_models["whole_image_classifier"] = whole_image_model

    return loaded_models


from gradcam_service import generate_smear_and_cell_explanations

def analyze_image(image_path, include_explainability: bool = True):

    path = Path(image_path)

    if not path.is_file():
        raise FileNotFoundError(path)

    if path.suffix.lower() not in SUPPORTED_IMAGE_EXTENSIONS:

        raise ValueError("Unsupported file extension")

    # No ground-truth annotations are supplied.
    pair = {
        "image": path,
        "annotations": []
    }

    image, results, crops = (
        analyze_full_blood_smear(pair)
    )

    # Image-level CNN output is reported separately from the unvalidated
    # per-cell morphology pipeline and never promoted to the combined result.
    whole_image = Image.fromarray(image).convert("RGB").resize(
        (224, 224), Image.Resampling.BILINEAR
    )
    image_batch = np.asarray(whole_image, dtype=np.float32)[None, ...]
    raw_image_probability = np.asarray(
        WHOLE_IMAGE_CLASSIFIER.predict(image_batch, verbose=0), dtype=np.float64
    )
    if raw_image_probability.shape != (1, 1):
        raise RuntimeError("Whole-image CNN returned an invalid output shape")
    positive_probability = float(raw_image_probability[0, 0])
    if not np.isfinite(positive_probability) or not 0.0 <= positive_probability <= 1.0:
        raise RuntimeError("Whole-image CNN returned an invalid probability")
    image_cnn_threshold = WHOLE_IMAGE_CLASSIFIER_INFO["positive_threshold"]
    image_cnn_prediction = {
        "prediction": "Positive" if positive_probability >= image_cnn_threshold else "Negative",
        "positive_probability": positive_probability,
        "negative_probability": 1.0 - positive_probability,
        "positive_threshold": image_cnn_threshold,
        "model": WHOLE_IMAGE_CLASSIFIER_INFO,
        "status": "COMPLETED",
        "warning": "Whole-image CNN research output only; it is not a validated final screening result.",
    }

    if results.empty:

        classified = 0
        morphology_counts = {
            name: 0 for name in CLASS_NAMES
        }
        safety_counts = {}

    else:

        classified = int(
            results["Morphology"].isin(
                CLASS_NAMES
            ).sum()
        )
        morphology_counts = {
            name: int((results["Morphology"] == name).sum())
            for name in CLASS_NAMES
        }
        safety_counts = {
            str(k): int(v)
            for k, v in results["Safety Result"].value_counts().items()
        }

    total = len(results)

    if include_explainability:
        try:
            explainability = generate_smear_and_cell_explanations(
                rbc_classifier,
                image,
                results,
                crops,
                CLASS_NAMES,
            )
        except Exception as exc:
            explainability = {
                "available": False,
                "reason": f"Grad-CAM explanation failed: {exc}",
            }
    else:
        explainability = {
            "available": False,
            "reason": "Explainability disabled for this call.",
        }

    del crops, image
    gc.collect()

    raw_cnn_probabilities = [
        {
            "cell_id": int(row["Cell ID"]),
            "class_probabilities": row["CNN Class Probabilities"],
        }
        for row in results.to_dict(orient="records")
        if isinstance(row.get("CNN Class Probabilities"), dict)
    ] if total else []
    raw_cnn_predictions = [
        {
            "cell_id": int(row["Cell ID"]),
            "class": row["Morphology"],
            "confidence_percent": row["Morphology Score (%)"],
        }
        for row in results.to_dict(orient="records")
        if isinstance(row.get("CNN Class Probabilities"), dict)
    ] if total else []
    decision_warnings = [
        "Experimental research screening output; qualified doctor consultation is required for clinical confirmation.",
        "Image quality flags (if any) are advisory warnings and did not block Positive/Negative classification.",
    ]

    elongated_count = int(morphology_counts.get("Elongated", 0))
    circular_count = int(morphology_counts.get("Circular", 0))
    elongated_ratio = (elongated_count / classified) if classified > 0 else 0.0
    clean_elongated_count = (
        int(
            (
                (results["Morphology"] == "Elongated")
                & ~results["Issues"].astype(str).str.contains("Overexposed Image", na=False)
            ).sum()
        )
        if not results.empty
        else 0
    )
    clean_elongated_ratio = (clean_elongated_count / classified) if classified > 0 else 0.0

    whole_pred = image_cnn_prediction.get("prediction")
    whole_prob = float(image_cnn_prediction.get("positive_probability", 0.0))
    whole_thr = float(image_cnn_prediction.get("positive_threshold", 0.15))

    strong_whole_positive = whole_prob >= WHOLE_IMAGE_STRONG_THRESHOLD
    dual_model_positive = whole_prob >= whole_thr and elongated_count >= 1
    strong_clean_cell_positive = (
        classified > 0
        and whole_prob >= 0.05
        and clean_elongated_count >= MIN_ELONGATED_COUNT
        and clean_elongated_ratio >= ELONGATED_RATIO_THRESHOLD
    )

    if classified > 0 or whole_pred in {"Positive", "Negative"}:
        if strong_whole_positive or dual_model_positive or strong_clean_cell_positive:
            final_result = "POSITIVE"
            if dual_model_positive:
                screening_result = (
                    f"Positive ({elongated_count} Elongated / {classified} classified; "
                    f"Whole-image CNN {whole_prob * 100:.1f}%)"
                )
            elif strong_whole_positive:
                screening_result = (
                    f"Positive (Whole-image CNN {whole_prob * 100:.1f}% >= "
                    f"{WHOLE_IMAGE_STRONG_THRESHOLD * 100:.0f}%)"
                )
            else:
                screening_result = (
                    f"Positive ({clean_elongated_count} clean Elongated / {classified} classified, "
                    f"{clean_elongated_ratio * 100:.1f}%)"
                )
        else:
            final_result = "NEGATIVE"
            screening_result = (
                f"Negative (Whole-image CNN {whole_prob * 100:.1f}%; "
                f"{elongated_count} Elongated / {classified} classified)"
            )
        policy_source = "hybrid_cnn_policy" if classified > 0 else "whole_image_cnn_fallback"
    else:
        final_result = "INCONCLUSIVE"
        screening_result = "Inconclusive - no classified RBC candidates"
        policy_source = "unavailable"

    return {

        "project": "Manyam Sickle Care AI",

        "status": "Experimental research output",

        "analysis_status": final_result,

        "prediction_status": final_result,

        "final_result": final_result,

        "cnn_prediction": raw_cnn_predictions,

        "cnn_probabilities": raw_cnn_probabilities,

        "image_cnn_prediction": image_cnn_prediction,

        "model_versions": {
            "localizer": {"architecture": "RBC Localizer V2 (Keras)", **LOADED_MODEL_VERSIONS.get("localizer", {})},
            "input_validator": {"architecture": "MobileNetV3-Small (Keras)", **LOADED_MODEL_VERSIONS.get("validator", {})},
            "morphology_classifier": {"architecture": "MobileNetV3-Large (Keras)", **LOADED_MODEL_VERSIONS.get("classifier", {})},
        },

        "warnings": decision_warnings,

        "decision_policy": {
            "status": "ACTIVE",
            "source": policy_source,
            "rule": DECISION_POLICY_RULE,
            "min_elongated_count": MIN_ELONGATED_COUNT,
            "elongated_ratio_threshold": ELONGATED_RATIO_THRESHOLD,
            "elongated_ratio_observed": round(elongated_ratio, 4),
            "min_confidence": MIN_CONFIDENCE,
            "min_validator_score": MIN_VALIDATOR_SCORE,
            "class_index_mapping": CLASS_INDEX_MAP,
            "localizer_peak_threshold": config["peak_threshold"],
            "image_level_threshold": image_cnn_threshold,
        },

        "normal_rbc_count": circular_count if classified else None,

        "sickle_rbc_count": elongated_count if classified else None,

        "total_detected_cells": total,

        "total_rbc_count": classified if classified else None,

        "normal_rbc_percentage": round(circular_count / classified * 100, 2) if classified else None,

        "sickle_rbc_percentage": round(elongated_count / classified * 100, 2) if classified else None,

        "screening_result": screening_result,

        "sickle_percentage": round(elongated_count / classified * 100, 2) if classified else None,

        "image": path.name,

        "detected_candidates": total,

        "classified_candidates": classified,

        "unclassified_candidates":
            total - classified,

        "classification_coverage_percent": (
            round(classified / total * 100, 2)
            if total else 0.0
        ),

        "morphology_counts": morphology_counts,

        "cnn_provisional_morphology_counts": morphology_counts,

        "safety_counts": safety_counts,

        "explainability": explainability,

        "candidates": json.loads(
            results.to_json(
                orient="records",
                double_precision=12
            )
        ),

        # The package manifest explicitly says both items still require independent verification.
        "classifier_mapping_verified": False,

        "training_preprocessing_verified": False,

        "clinical_diagnosis": False,

        "expert_review_required": True,

        "quality_engine_v3_active": False

    }


def main():

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--package",
        required=True
    )

    parser.add_argument(
        "--images",
        nargs="+",
        required=True
    )

    parser.add_argument(
        "--output-dir",
        required=True
    )

    args = parser.parse_args()

    output_dir = Path(args.output_dir)

    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    load_engine(args.package)

    for image_path in args.images:

        result = analyze_image(image_path)

        destination = output_dir / (
            Path(image_path).stem + "_analysis.json"
        )

        with open(destination, "w") as f:

            json.dump(
                result,
                f,
                indent=4,
                allow_nan=False
            )

        print("Result saved:", destination)


if __name__ == "__main__":
    main()
