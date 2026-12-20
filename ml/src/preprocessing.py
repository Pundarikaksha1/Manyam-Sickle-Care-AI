"""Phase 6: the ONE preprocessing path used by training, evaluation, prediction and the API.

Output is RGB uint8. Scaling to the range each backbone expects is a layer INSIDE the model
(see model.py), so it can never be forgotten or applied twice.
"""
import cv2
import numpy as np

COMMON_SIDE = 690  # crop side of a typical 1000 px image


def find_field(rgb):
    """Return (cx, cy, radius) of the bright circular eyepiece view, or None if it fills the frame."""
    h, w = rgb.shape[:2]
    s = 250 / max(h, w)
    g = cv2.blur(cv2.cvtColor(cv2.resize(rgb, None, fx=s, fy=s, interpolation=cv2.INTER_AREA),
                              cv2.COLOR_RGB2GRAY), (5, 5))
    gh, gw = g.shape
    centre = np.median(g[gh // 4: 3 * gh // 4, gw // 4: 3 * gw // 4])
    c = max(4, min(gh, gw) // 16)
    corners = [g[:c, :c], g[:c, -c:], g[-c:, :c], g[-c:, -c:]]
    if sum(np.median(x) < 0.62 * centre for x in corners) < 3:
        return None
    mask = (g > 0.62 * centre).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    n, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    if n < 2:
        return None
    x, y, bw, bh, _ = stats[1 + stats[1:, cv2.CC_STAT_AREA].argmax()]
    if min(bw, bh) < 0.4 * min(gh, gw):
        return None
    return (x + bw / 2) / s, (y + bh / 2) / s, min(bw, bh) / 2 / s


def preprocess(rgb, size, field_mode="square"):
    """Crop to the microscope field, then resize to size x size RGB uint8."""
    if rgb.ndim != 3 or rgb.shape[2] != 3 or rgb.dtype != np.uint8:
        raise ValueError(f"expected RGB uint8 image, got {rgb.shape} {rgb.dtype}")
    h, w = rgb.shape[:2]
    field = find_field(rgb)
    if field is None:
        cx, cy, half = w / 2, h / 2, min(h, w) / 2
    else:
        cx, cy, r = field
        half = r * 0.69 if field_mode == "square" else r  # 0.69 ~ 1/sqrt(2): square inside the circle
        if field_mode == "mask":
            m = np.zeros((h, w), np.uint8)
            cv2.circle(m, (round(cx), round(cy)), round(r * 0.97), 1, -1)
            rgb = np.where(m[..., None] == 1, rgb, np.uint8(128))
    x0, y0 = int(max(0, cx - half)), int(max(0, cy - half))
    x1, y1 = int(min(w, cx + half)), int(min(h, cy + half))
    side = min(x1 - x0, y1 - y0)
    crop = rgb[y0:y0 + side, x0:x0 + side]
    # Negatives are all 1000 px wide but many positives are raw phone files. Bringing every crop to a
    # common resolution first removes sharpness differences that would give the label away.
    if side > COMMON_SIDE:
        crop, side = cv2.resize(crop, (COMMON_SIDE, COMMON_SIDE), interpolation=cv2.INTER_AREA), COMMON_SIDE
    interp = cv2.INTER_AREA if side > size else cv2.INTER_LINEAR
    return cv2.resize(crop, (size, size), interpolation=interp)
