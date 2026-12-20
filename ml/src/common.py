"""Shared helpers: configuration, seeding, safe image loading, logging."""
import json, logging, os, random
from pathlib import Path

import numpy as np
import yaml
from PIL import Image, ImageOps

ML_ROOT = Path(__file__).resolve().parents[1]
DISCLAIMER = (
    "Research/screening support only. This model describes the appearance of red blood cells in one "
    "microscope image; it does not diagnose sickle cell disease. A negative result does not mean a "
    "patient is disease-free. Diagnosis requires laboratory testing (e.g. haemoglobin analysis) "
    "interpreted by a qualified healthcare professional."
)


def load_config(path=None):
    with open(path or ML_ROOT / "configs/config.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def resolve(cfg, key):
    return (ML_ROOT / cfg["paths"][key]).resolve()


def set_seed(seed):
    random.seed(seed)
    np.random.seed(seed)


def load_rgb(source):
    """Decode a path or file object to an RGB uint8 array (EXIF orientation applied)."""
    with Image.open(source) as im:
        return np.array(ImageOps.exif_transpose(im).convert("RGB"))


def list_images(cfg):
    """Every (relative path, class folder) in the raw dataset, in a stable order."""
    root, ext = resolve(cfg, "raw_dataset"), set(cfg["data"]["extensions"])
    if not root.is_dir():
        raise FileNotFoundError(f"Dataset folder not found: {root}")
    return [(p.relative_to(root).as_posix(), p.parent.name)
            for p in sorted(root.rglob("*")) if p.suffix.lower() in ext]


def save_json(obj, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o)),
                    encoding="utf-8")


def get_logger(name):
    log = logging.getLogger(name)
    if not log.handlers:
        log.setLevel(logging.INFO)
        (ML_ROOT / "logs").mkdir(exist_ok=True)
        fmt = logging.Formatter("%(asctime)s %(name)s: %(message)s")
        for h in (logging.StreamHandler(), logging.FileHandler(ML_ROOT / f"logs/{name}.log", encoding="utf-8")):
            h.setFormatter(fmt)
            log.addHandler(h)
    return log


def workers():
    return max(1, min(8, (os.cpu_count() or 2) // 2))
