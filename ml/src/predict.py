"""Phase 14: prediction.  python -m src.predict image.jpg [more.jpg ...]"""
import io
import json
import sys
import warnings
from pathlib import Path

import numpy as np
from PIL import Image, UnidentifiedImageError

from .common import DISCLAIMER, load_config, load_rgb, resolve
from .preprocessing import find_field, preprocess

ALLOWED = {"JPEG", "PNG"}
MAX_BYTES, MAX_PIXELS, MIN_SIDE = 10 * 1024 * 1024, 40_000_000, 200


class InvalidImage(ValueError):
    """The upload cannot be analysed; the message is safe to show to users."""


def validate(data: bytes):
    if not data:
        raise InvalidImage("The file is empty.")
    if len(data) > MAX_BYTES:
        raise InvalidImage("The file is larger than 10 MB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as im:
                fmt, (w, h) = im.format, im.size
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise InvalidImage("The file is not a readable image.") from None
    if fmt not in ALLOWED:
        raise InvalidImage(f"Unsupported format {fmt}; use JPEG or PNG.")
    if w * h > MAX_PIXELS:
        raise InvalidImage("The image has too many pixels.")
    if min(w, h) < MIN_SIDE:
        raise InvalidImage(f"The image is too small; each side must be at least {MIN_SIDE} pixels.")
    try:
        rgb = load_rgb(io.BytesIO(data))
    except (OSError, ValueError, SyntaxError):
        raise InvalidImage("The image is corrupted.") from None
    if rgb.std() < 3:
        raise InvalidImage("The image is blank.")
    return rgb


class Predictor:
    """Loads the final model once; `predict` is then cheap."""

    def __init__(self, folder=None):
        import keras

        from . import model as _  # registers BackbonePreprocess
        folder = Path(folder) if folder else resolve(load_config(), "final") / load_config()["model_version"]
        self.meta = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
        self.model = keras.models.load_model(folder / self.meta["model_file"], compile=False)

    def predict(self, data: bytes):
        rgb, pre = validate(data), self.meta["preprocessing"]
        x = preprocess(rgb, pre["image_size"], pre["field_mode"])[None].astype(np.float32)
        out = np.asarray(self.model(x, training=False))[0]
        labels = self.meta["class_labels"]
        if len(out) == 1:
            probs, idx = [1 - float(out[0]), float(out[0])], int(out[0] >= self.meta["decision_threshold"])
        else:
            probs, idx = [float(v) for v in out], int(out.argmax())
        notes = [] if find_field(rgb) else [
            "No circular microscope field was found; the model was trained almost entirely on such images."]
        return {"status": "success", "predicted_class": labels[idx], "description": self.meta["class_descriptions"][labels[idx]],
                "class_probabilities": {l: round(p, 4) for l, p in zip(labels, probs)},
                "decision_threshold": self.meta["decision_threshold"], "model_version": self.meta["model_version"],
                "warnings": notes, "disclaimer": DISCLAIMER}


def main(paths):
    predictor = Predictor()
    for p in paths:
        try:
            result = predictor.predict(Path(p).read_bytes())
        except (InvalidImage, OSError) as e:
            result = {"status": "error", "error": str(e), "disclaimer": DISCLAIMER}
        print(json.dumps({"file": str(p), **result}, indent=2))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
