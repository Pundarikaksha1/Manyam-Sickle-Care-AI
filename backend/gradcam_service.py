"""Real Grad-CAM explainability service for the trained RBC morphology CNN."""

from __future__ import annotations

import base64
import logging
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger("manyam_gradcam")


class GradCAMUnsupportedError(RuntimeError):
    """Raised when a model architecture does not expose a 4D spatial feature map."""


def _encode_png_data_url(rgb_image: np.ndarray) -> str:
    bgr = cv2.cvtColor(np.asarray(rgb_image, dtype=np.uint8), cv2.COLOR_RGB2BGR)
    ok, buf = cv2.imencode(".png", bgr)
    if not ok:
        raise RuntimeError("Failed to encode Grad-CAM PNG image")
    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def inspect_gradcam_layers(model: Any) -> dict[str, Any]:
    """Dynamically locate the final 4D spatial layer and classification head."""
    if hasattr(model, "layer_info"):
        return dict(model.layer_info)

    import tensorflow as tf

    spatial_idx = None
    for idx, layer in enumerate(model.layers):
        out_shape = getattr(getattr(layer, "output", None), "shape", None)
        if out_shape is not None and len(out_shape) == 4 and idx > 0:
            spatial_idx = idx

    if spatial_idx is None:
        raise GradCAMUnsupportedError(
            f"Model '{model.name}' has no 4D spatial feature layer for Grad-CAM."
        )

    spatial_layer = model.layers[spatial_idx]
    inner_conv_name = spatial_layer.name
    if hasattr(spatial_layer, "layers"):
        for inner in reversed(spatial_layer.layers):
            if isinstance(inner, tf.keras.layers.Conv2D):
                inner_conv_name = f"{spatial_layer.name}/{inner.name}"
                break

    return {
        "spatial_idx": spatial_idx,
        "spatial_layer_name": spatial_layer.name,
        "final_conv_layer": inner_conv_name,
        "spatial_output_shape": [int(d) if d is not None else None for d in spatial_layer.output.shape],
        "head_layers": [l.name for l in model.layers[spatial_idx + 1 :]],
    }


def _compute_crop_gradcam_numpy(
    model: Any,
    crop_rgb: np.ndarray,
    class_index: int | None = None,
) -> tuple[np.ndarray, int, float, np.ndarray]:
    """Compute exact Grad-CAM heatmap in pure NumPy using dual-output TFLite + head weights."""
    conv_out, probs, hw = model.predict_with_conv_and_head(crop_rgb)
    if class_index is None:
        class_index = int(np.argmax(probs))

    g = conv_out.mean(axis=(0, 1))
    h_bn = g * hw["bn_scale"] + hw["bn_offset"]
    z1 = h_bn @ hw["w1"] + hw["b1"]

    d_logits = -float(probs[class_index]) * probs
    d_logits[class_index] += float(probs[class_index])
    d_h1 = hw["w2"] @ d_logits
    d_z1 = d_h1 * (z1 > 0.0)
    d_hbn = hw["w1"] @ d_z1
    d_g = d_hbn * hw["bn_scale"]
    pooled_grads = d_g / float(conv_out.shape[0] * conv_out.shape[1])

    heatmap = np.maximum(np.sum(conv_out * pooled_grads, axis=-1), 0.0)
    max_val = float(np.max(heatmap))
    if max_val > 1e-8:
        heatmap = heatmap / max_val
    else:
        heatmap = np.zeros_like(heatmap, dtype=np.float32)

    return heatmap.astype(np.float32), int(class_index), float(probs[class_index]), probs.astype(np.float32)


def compute_crop_gradcam(
    model: Any,
    crop_rgb: np.ndarray,
    class_index: int | None = None,
) -> tuple[np.ndarray, int, float, np.ndarray]:
    """Compute real Grad-CAM heatmap (normalized 0..1) for a 224x224 RGB crop."""
    if hasattr(model, "predict_with_conv_and_head"):
        return _compute_crop_gradcam_numpy(model, crop_rgb, class_index=class_index)

    import tensorflow as tf

    info = inspect_gradcam_layers(model)
    spatial_idx = info["spatial_idx"]

    img_batch = np.asarray(crop_rgb, dtype=np.float32)
    if img_batch.ndim == 3:
        img_batch = img_batch[None, ...]

    inp_tensor = tf.convert_to_tensor(img_batch, dtype=tf.float32)

    with tf.GradientTape() as tape:
        x = inp_tensor
        for i in range(1, spatial_idx):
            x = model.layers[i](x, training=False)
        conv_out = model.layers[spatial_idx](x, training=False)
        tape.watch(conv_out)

        z = conv_out
        for layer in model.layers[spatial_idx + 1 :]:
            z = layer(z, training=False)

        if class_index is None:
            class_index = int(tf.argmax(z[0]).numpy())
        class_score = z[:, class_index]

    grads = tape.gradient(class_score, conv_out)
    if grads is None:
        raise RuntimeError("Grad-CAM gradient computation returned None")

    pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))
    conv_map = conv_out[0]
    heatmap = tf.reduce_sum(conv_map * pooled_grads, axis=-1).numpy()
    heatmap = np.maximum(heatmap, 0.0)
    max_val = float(np.max(heatmap))
    if max_val > 1e-8:
        heatmap = heatmap / max_val
    else:
        heatmap = np.zeros_like(heatmap, dtype=np.float32)

    probs = z.numpy()[0]
    confidence = float(probs[class_index])
    return heatmap.astype(np.float32), int(class_index), confidence, probs


def render_gradcam_visuals(
    image_rgb: np.ndarray,
    heatmap_01: np.ndarray,
    alpha: float = 0.45,
) -> tuple[np.ndarray, np.ndarray]:
    """Resize heatmap to original image dimensions and render heatmap + overlay."""
    h, w = image_rgb.shape[:2]
    resized_map = cv2.resize(
        np.asarray(heatmap_01, dtype=np.float32),
        (w, h),
        interpolation=cv2.INTER_CUBIC,
    )
    resized_map = np.clip(resized_map, 0.0, 1.0)
    heatmap_u8 = (resized_map * 255.0).astype(np.uint8)
    heatmap_bgr = cv2.applyColorMap(heatmap_u8, cv2.COLORMAP_JET)
    heatmap_rgb = cv2.cvtColor(heatmap_bgr, cv2.COLOR_BGR2RGB)
    overlay_rgb = cv2.addWeighted(
        np.asarray(image_rgb, dtype=np.uint8),
        1.0 - alpha,
        heatmap_rgb,
        alpha,
        0.0,
    )
    return heatmap_rgb, overlay_rgb


def generate_smear_and_cell_explanations(
    model: Any,
    original_rgb: np.ndarray,
    records_df,
    cell_crops: dict[int, np.ndarray],
    class_names: list[str],
    max_cells_for_smear: int = 12,
    max_cell_cards: int = 8,
) -> dict[str, Any]:
    """Generate full-smear composite Grad-CAM and per-RBC Grad-CAM explanations."""
    try:
        layer_info = inspect_gradcam_layers(model)
    except GradCAMUnsupportedError as exc:
        logger.warning("Grad-CAM unsupported: %s", exc)
        return {"available": False, "reason": str(exc)}

    if records_df.empty:
        return {
            "available": False,
            "reason": "No RBC candidates were detected in this image.",
        }

    classified = records_df[records_df["Morphology"].isin(class_names)].copy()
    if classified.empty:
        return {
            "available": False,
            "reason": "No classified RBC candidates are available for Grad-CAM explanation.",
        }

    # Prioritize Elongated detections first, then highest morphology confidence
    classified["_priority"] = (classified["Morphology"] == "Elongated").astype(int)
    classified = classified.sort_values(
        by=["_priority", "Morphology Score (%)"],
        ascending=[False, False],
    )

    h, w = original_rgb.shape[:2]
    max_dim = 640
    scale = min(1.0, max_dim / max(h, w))
    if scale < 1.0:
        pw, ph = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        preview_rgb = cv2.resize(original_rgb, (pw, ph), interpolation=cv2.INTER_AREA)
    else:
        pw, ph = w, h
        preview_rgb = original_rgb

    smear_heatmap = np.zeros((ph, pw), dtype=np.float32)
    annotated_preview = preview_rgb.copy()
    cell_explanations = []

    selected_rows = classified.head(max_cells_for_smear).to_dict(orient="records")
    for row in selected_rows:
        cid = int(row["Cell ID"])
        if cid not in cell_crops:
            continue
        crop = cell_crops[cid]
        try:
            pred_label = row["Morphology"]
            target_idx = class_names.index(pred_label)
            raw_map, used_idx, conf, _ = compute_crop_gradcam(
                model, crop, class_index=target_idx
            )
        except Exception as exc:
            logger.warning("Grad-CAM failed for Cell ID %s: %s", cid, exc)
            continue

        ox = int(row["X"])
        oy = int(row["Y"])
        csize = int(row["Crop Size"])
        x1 = max(0, ox - csize // 2)
        y1 = max(0, oy - csize // 2)
        x2 = min(w, x1 + csize)
        y2 = min(h, y1 + csize)
        px1 = max(0, int(round(x1 * scale)))
        py1 = max(0, int(round(y1 * scale)))
        px2 = min(pw, max(px1 + 12, int(round(x2 * scale))))
        py2 = min(ph, max(py1 + 12, int(round(y2 * scale))))
        if px2 > px1 and py2 > py1:
            patch_map = cv2.resize(
                raw_map,
                (px2 - px1, py2 - py1),
                interpolation=cv2.INTER_CUBIC,
            )
            smear_heatmap[py1:py2, px1:px2] = np.maximum(
                smear_heatmap[py1:py2, px1:px2],
                np.clip(patch_map, 0.0, 1.0),
            )

        pred_cls = class_names[used_idx]
        box_color = (220, 38, 38) if pred_cls == "Elongated" else (22, 163, 74) if pred_cls == "Circular" else (234, 179, 8)
        cv2.rectangle(annotated_preview, (px1, py1), (px2, py2), box_color, 2)
        cv2.putText(
            annotated_preview,
            f"#{cid}",
            (px1, max(12, py1 - 3)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.36,
            box_color,
            1,
            cv2.LINE_AA,
        )

        if len(cell_explanations) < max_cell_cards:
            c_heat, c_over = render_gradcam_visuals(crop, raw_map, alpha=0.45)
            cell_explanations.append({
                "cell_id": cid,
                "x": ox,
                "y": oy,
                "crop_size": csize,
                "predicted_class": pred_cls,
                "confidence_percent": round(conf * 100.0, 2),
                "safety_result": row.get("Safety Result", "Review Required"),
                "original_crop": _encode_png_data_url(crop),
                "heatmap_crop": _encode_png_data_url(c_heat),
                "overlay_crop": _encode_png_data_url(c_over),
            })

    if not cell_explanations:
        return {
            "available": False,
            "reason": "Grad-CAM gradients could not be computed for the classified cells.",
        }

    smear_heat_rgb, smear_overlay_rgb = render_gradcam_visuals(
        annotated_preview, smear_heatmap, alpha=0.45
    )

    top_cell = cell_explanations[0]
    return {
        "available": True,
        "method": "Grad-CAM",
        "target_layer": layer_info["final_conv_layer"],
        "spatial_feature_shape": layer_info["spatial_output_shape"],
        "cells_explained_count": len(selected_rows),
        "dominant_predicted_class": top_cell["predicted_class"],
        "dominant_confidence_percent": top_cell["confidence_percent"],
        "original_image": _encode_png_data_url(preview_rgb),
        "annotated_preview": _encode_png_data_url(annotated_preview),
        "heatmap_image": _encode_png_data_url(smear_heat_rgb),
        "overlay_image": _encode_png_data_url(smear_overlay_rgb),
        "cell_explanations": cell_explanations,
        "limitations": (
            "Grad-CAM highlights spatial regions in the 7x7 feature map of "
            "rbc_morphology_classifier.keras that influenced the predicted cell "
            "morphology class. Heatmaps are visual aids only and do not prove "
            "sickle cell disease."
        ),
    }
