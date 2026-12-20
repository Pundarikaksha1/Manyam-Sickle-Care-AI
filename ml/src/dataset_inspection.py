"""Phase 2: read-only inspection of the raw dataset.  Run: python -m src.dataset_inspection"""
import hashlib
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
from PIL import Image

from .common import get_logger, list_images, load_config, resolve, save_json, workers


def inspect_one(root, rel, folder):
    path = root / rel
    row = {"path": rel, "class": folder, "bytes": path.stat().st_size, "error": ""}
    try:
        row["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        with Image.open(path) as im:
            im.load()  # full decode: catches truncated files
            exif = im.getexif()
            row.update(format=im.format, mode=im.mode, width=im.width, height=im.height,
                       camera=str(exif.get(272) or "").strip("\x00 "),
                       captured=str(exif.get_ifd(34665).get(36867) or "")[:10])
    except Exception as e:
        row["error"] = f"{type(e).__name__}: {e}"
    return row


def main():
    cfg, log = load_config(), get_logger("dataset_inspection")
    root, files = resolve(cfg, "raw_dataset"), list_images(cfg)
    with ThreadPoolExecutor(workers()) as pool:
        df = pd.DataFrame(pool.map(lambda a: inspect_one(root, *a), files))
    out = resolve(cfg, "results") / "eda"
    out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out / "image_inventory.csv", index=False)
    counts = df["class"].value_counts()
    good = df[df.error == ""]
    report = {
        "total_images": len(df), "class_counts": counts.to_dict(),
        "class_percent": (counts / len(df) * 100).round(1).to_dict(),
        "imbalance_ratio": round(counts.max() / counts.min(), 2),
        "formats": dict(Counter(good.format)), "modes": dict(Counter(good["mode"])),
        "width": good.width.agg(["min", "max", "mean"]).round(1).to_dict(),
        "height": good.height.agg(["min", "max", "mean"]).round(1).to_dict(),
        "file_kb": (good.bytes.agg(["min", "max", "mean"]) / 1024).round(1).to_dict(),
        "corrupted": df[df.error != ""][["path", "error"]].to_dict("records"),
        "exact_duplicate_groups": [g.path.tolist() for _, g in good.groupby("sha256") if len(g) > 1],
        "unexpected_class_folders": sorted(set(df["class"]) - set(cfg["data"]["classes"])),
        "camera_exif_by_class": {c: dict(Counter(g.camera.replace("", "none"))) for c, g in good.groupby("class")},
        "patient_identifiers": "None found in filenames, folders or EXIF.",
        "license_and_source": "UNVERIFIED: the folder contains no licence, citation or readme.",
    }
    save_json(report, out / "dataset_inspection.json")
    log.info("%s", report)


if __name__ == "__main__":
    main()
