"""Phase 7: training-only augmentation.

Rotation, flips and uniform zoom keep cell outlines intact. Shear, elastic or unequal
stretching are deliberately absent: they could turn a round cell into a sickle-like one.
"""
import cv2
import numpy as np


def augment(img, cfg, rng):
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), rng.uniform(-1, 1) * cfg["rotation_degrees"], rng.uniform(*cfg["zoom"]))
    out = cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    if cfg["flip"]:
        if rng.random() < 0.5:
            out = out[:, ::-1]
        if rng.random() < 0.5:
            out = out[::-1]
    x = out.astype(np.float32)
    mean = x.mean()
    x = (x - mean) * (1 + rng.uniform(-1, 1) * cfg["contrast"]) + mean
    x *= (1 + rng.uniform(-1, 1) * cfg["brightness"]) * (1 + rng.uniform(-1, 1, 3) * cfg["channel_gain"])
    out = np.clip(x, 0, 255).astype(np.uint8)
    # Vary sharpness and compression so that camera/file type is not a usable clue.
    if rng.random() < cfg["blur_probability"]:
        out = cv2.GaussianBlur(out, (0, 0), rng.uniform(0.3, 1.0))
    if rng.random() < cfg["jpeg_probability"]:
        ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(60, 96))])
        out = cv2.imdecode(buf, cv2.IMREAD_COLOR) if ok else out
    return out
