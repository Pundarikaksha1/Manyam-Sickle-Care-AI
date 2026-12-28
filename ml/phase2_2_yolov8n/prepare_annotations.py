"""PHASE 2.2 — Draft Single-Class RBC Annotation Preparation Plan.

Exports a reproducible *DRAFT* YOLO dataset (class 0 = ``RBC``) from complete
``erythrocytesIDB2`` and ``erythrocytesIDB3`` folders ONLY after flagging touching
merged blobs and missing-file folders for human review in CVAT / Label Studio.

CRITICAL SAFETY NOTE:
Draft boxes derived from foreground ``mask.jpg`` connected components are NOT
accepted automatically as ground-truth training labels. Human verification and
correction of touching/border RBCs are mandatory before running YOLOv8n training.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

REQUIRED_FILES = ("source.jpg", "mask.jpg")


def _extract_draft_boxes_from_mask(
    source_path: Path,
    mask_path: Path,
    min_area_px: int = 80,
) -> tuple[tuple[int, int], list[dict[str, Any]], float]:
    with Image.open(source_path) as im:
        width, height = im.width, im.height

    gray_mask = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)
    if gray_mask is None:
        raise ValueError(f"Unable to read mask image: {mask_path}")
    if (gray_mask.shape[1], gray_mask.shape[0]) != (width, height):
        gray_mask = cv2.resize(gray_mask, (width, height), interpolation=cv2.INTER_NEAREST)

    _, binary = cv2.threshold(gray_mask, 127, 255, cv2.THRESH_BINARY)
    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)

    raw = []
    for idx in range(1, num_labels):
        area = float(stats[idx, cv2.CC_STAT_AREA])
        if area < min_area_px:
            continue
        x = int(stats[idx, cv2.CC_STAT_LEFT])
        y = int(stats[idx, cv2.CC_STAT_TOP])
        w = int(stats[idx, cv2.CC_STAT_WIDTH])
        h = int(stats[idx, cv2.CC_STAT_HEIGHT])
        raw.append({"x": x, "y": y, "w": w, "h": h, "area_px": area})

    median_area = float(np.median([r["area_px"] for r in raw])) if raw else 0.0
    boxes = []
    for r in raw:
        x1 = max(0, r["x"])
        y1 = max(0, r["y"])
        x2 = min(width, r["x"] + r["w"])
        y2 = min(height, r["y"] + r["h"])
        bw = x2 - x1
        bh = y2 - y1
        if bw <= 0 or bh <= 0:
            continue
        xc = (x1 + bw / 2.0) / width
        yc = (y1 + bh / 2.0) / height
        nw = bw / width
        nh = bh / height
        flags = []
        if median_area > 0 and r["area_px"] > 1.75 * median_area:
            flags.append("SUSPECTED_MERGED_CELLS_REQUIRES_SPLIT")
        if x1 <= 1 or y1 <= 1 or x2 >= width - 1 or y2 >= height - 1:
            flags.append("EDGE_TOUCHING_COMPONENT")
        boxes.append({
            "class_id": 0,
            "class_name": "RBC",
            "bbox_xyxy": [x1, y1, x2, y2],
            "yolo_xywh_norm": [round(xc, 6), round(yc, 6), round(nw, 6), round(nh, 6)],
            "area_px": r["area_px"],
            "qa_flags": flags,
        })

    return (width, height), boxes, round(median_area, 1)


def _deterministic_split(group_id: str) -> str:
    bucket = int(hashlib.sha256(group_id.encode("utf-8")).hexdigest()[:8], 16) % 100
    if bucket < 70:
        return "train"
    if bucket < 85:
        return "val"
    return "test"


def prepare_draft_dataset(repo_root: Path, output_dir: Path, copy_images: bool = False) -> dict[str, Any]:
    v2_root = repo_root / "dataset" / "Version 2, erythrocytesIDB 2017 (1)" / "Version 2, erythrocytesIDB"
    subsets = [("erythrocytesIDB2", v2_root / "erythrocytesIDB2"), ("erythrocytesIDB3", v2_root / "erythrocytesIDB3")]

    output_dir.mkdir(parents=True, exist_ok=True)
    for split in ("train", "val", "test"):
        (output_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (output_dir / "labels_draft" / split).mkdir(parents=True, exist_ok=True)

    qa_items = []
    skipped = []
    split_counts = {"train": 0, "val": 0, "test": 0}
    total_boxes = 0
    flagged_merged = 0

    for subset_name, subset_path in subsets:
        if not subset_path.exists():
            continue
        for folder in sorted(d for d in subset_path.iterdir() if d.is_dir() and not d.name.startswith(".") and d.name != "__MACOSX"):
            src_path = folder / "source.jpg"
            mask_path = folder / "mask.jpg"
            if not (src_path.exists() and mask_path.exists()):
                skipped.append({"subset": subset_name, "folder": folder.name, "reason": "Missing source.jpg or mask.jpg"})
                continue

            sample_id = f"{subset_name}_{folder.name}"
            split = _deterministic_split(sample_id)
            (w, h), boxes, median_area = _extract_draft_boxes_from_mask(src_path, mask_path)
            if not boxes:
                skipped.append({"subset": subset_name, "folder": folder.name, "reason": "No foreground mask components >= 80 px^2"})
                continue

            split_counts[split] += 1
            total_boxes += len(boxes)
            merged_here = sum(1 for b in boxes if "SUSPECTED_MERGED_CELLS_REQUIRES_SPLIT" in b["qa_flags"])
            flagged_merged += merged_here

            label_lines = [
                f"{b['class_id']} {b['yolo_xywh_norm'][0]:.6f} {b['yolo_xywh_norm'][1]:.6f} "
                f"{b['yolo_xywh_norm'][2]:.6f} {b['yolo_xywh_norm'][3]:.6f}"
                for b in boxes
            ]
            label_file = output_dir / "labels_draft" / split / f"{sample_id}.txt"
            label_file.write_text("\n".join(label_lines) + "\n", encoding="utf-8")

            if copy_images:
                shutil.copy2(src_path, output_dir / "images" / split / f"{sample_id}.jpg")

            qa_items.append({
                "sample_id": sample_id,
                "subset": subset_name,
                "split": split,
                "width": w,
                "height": h,
                "draft_box_count": len(boxes),
                "merged_blob_count": merged_here,
                "median_area_px": median_area,
                "requires_human_review": True,
            })

    manifest = {
        "manifest_version": "phase2_2_draft_v1",
        "review_status": "DRAFT_REQUIRES_HUMAN_ANNOTATION_REVIEW",
        "human_verified": False,
        "classes": {"0": "RBC"},
        "split_counts": split_counts,
        "total_draft_boxes": total_boxes,
        "suspected_merged_boxes_requiring_split": flagged_merged,
        "skipped_folders": skipped,
        "samples": qa_items,
    }
    manifest_path = output_dir / "draft_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare draft single-class RBC YOLO annotations for human QA.")
    parser.add_argument(
        "--repo-root",
        default=str(Path(__file__).resolve().parents[2]),
    )
    parser.add_argument(
        "--output-dir",
        default=str(Path(__file__).resolve().parent / "prepared_draft"),
    )
    parser.add_argument(
        "--copy-images",
        action="store_true",
        help="Copy source.jpg files into images/{train,val,test} for CVAT/Label Studio import.",
    )
    args = parser.parse_args()

    manifest = prepare_draft_dataset(Path(args.repo_root), Path(args.output_dir), copy_images=args.copy_images)
    print(f"Draft manifest written to: {Path(args.output_dir) / 'draft_manifest.json'}")
    print(f"Review status: {manifest['review_status']} (human_verified={manifest['human_verified']})")
    print(f"Split counts: {manifest['split_counts']}, Draft boxes: {manifest['total_draft_boxes']}, Merged blobs flagged: {manifest['suspected_merged_boxes_requiring_split']}")


if __name__ == "__main__":
    main()
