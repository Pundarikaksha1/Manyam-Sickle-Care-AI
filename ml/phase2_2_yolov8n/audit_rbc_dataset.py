"""PHASE 2.2 — Auditable RBC Dataset & Bounding-Box Annotation Validator.

Inspects every dataset under ``dataset/`` and ``ml/dataset/`` without fabricating
annotations or mutating raw datasets. Emits ``audit_summary.json`` summarizing
image counts, dimensions, annotation formats, duplicate/leakage checks, mask
completeness, and connected-component merge diagnostics.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp"}
ANNOTATION_EXTENSIONS = {".txt", ".json", ".xml", ".csv", ".yaml", ".yml"}
REQUIRED_IDB_MASK_FILES = (
    "source.jpg",
    "labeled.jpg",
    "mask.jpg",
    "mask-circular.jpg",
    "mask-elongated.jpg",
    "mask-other.jpg",
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def dhash_64(path: Path) -> int:
    with Image.open(path) as img:
        gray = img.convert("L").resize((9, 8), Image.Resampling.BILINEAR)
        arr = np.asarray(gray, dtype=np.uint8)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = 0
    for val in diff.flatten():
        bits = (bits << 1) | int(bool(val))
    return bits


def hamming_distance(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def scan_archive_folder(root: Path) -> dict[str, Any]:
    if not root.exists():
        return {"exists": False}
    hashes: dict[str, str] = {}
    class_counts: Counter[str] = Counter()
    dimensions: Counter[str] = Counter()
    formats: Counter[str] = Counter()
    annotation_files: list[str] = []

    for p in sorted(root.rglob("*")):
        if not p.is_file() or p.name.startswith(".") or "__MACOSX" in p.parts:
            continue
        ext = p.suffix.lower()
        if ext in ANNOTATION_EXTENSIONS:
            annotation_files.append(str(p.relative_to(root)))
        elif ext in IMAGE_EXTENSIONS:
            with Image.open(p) as im:
                dimensions[f"{im.width}x{im.height}"] += 1
                formats[im.format or ext] += 1
            rel_parts = p.relative_to(root).parts
            cls_name = rel_parts[-2] if len(rel_parts) >= 2 else "root"
            class_counts[cls_name] += 1
            hashes[str(p.relative_to(root))] = sha256_file(p)

    unique_hashes = set(hashes.values())
    return {
        "exists": True,
        "image_count": len(hashes),
        "unique_sha256_count": len(unique_hashes),
        "internal_exact_duplicates": len(hashes) - len(unique_hashes),
        "classes_or_folders": dict(class_counts),
        "formats": dict(formats),
        "top_dimensions": dict(dimensions.most_common(10)),
        "annotation_files": annotation_files,
        "hashes": hashes,
    }


def scan_idb1(idb1_dir: Path) -> dict[str, Any]:
    if not idb1_dir.exists():
        return {"exists": False}
    smear_hashes: list[tuple[str, int]] = []
    smear_dims: Counter[str] = Counter()
    crop_counts: Counter[str] = Counter()
    crop_dims: Counter[str] = Counter()
    formats: Counter[str] = Counter()
    annotation_files: list[str] = []

    for p in sorted(idb1_dir.rglob("*")):
        if not p.is_file() or p.name.startswith(".") or "__MACOSX" in p.parts:
            continue
        ext = p.suffix.lower()
        if ext in ANNOTATION_EXTENSIONS:
            annotation_files.append(str(p.relative_to(idb1_dir)))
        elif ext in IMAGE_EXTENSIONS:
            with Image.open(p) as im:
                width, height = im.width, im.height
                dim_key = f"{width}x{height}"
                formats[im.format or ext] += 1
            rel = p.relative_to(idb1_dir)
            parts_lower = [part.lower() for part in rel.parts]
            if "sources" in parts_lower or (width >= 1000 and height >= 1000):
                smear_dims[dim_key] += 1
                smear_hashes.append((str(rel), dhash_64(p)))
            else:
                cls_label = rel.parts[-2] if len(rel.parts) >= 2 else rel.parts[0]
                crop_counts[cls_label] += 1
                crop_dims[dim_key] += 1

    return {
        "exists": True,
        "full_smear_count": len(smear_hashes),
        "full_smear_dimensions": dict(smear_dims),
        "crop_classes": dict(crop_counts),
        "total_crops": sum(crop_counts.values()),
        "crop_dimensions": dict(crop_dims),
        "formats": dict(formats),
        "annotation_files": annotation_files,
        "smear_dhashes": smear_hashes,
    }


def scan_idb_mask_subset(subset_dir: Path, name: str) -> dict[str, Any]:
    if not subset_dir.exists():
        return {"exists": False}

    subdirs = sorted([d for d in subset_dir.iterdir() if d.is_dir() and not d.name.startswith(".") and d.name != "__MACOSX"])
    source_dims: Counter[str] = Counter()
    mask_dims: Counter[str] = Counter()
    incomplete_folders: list[dict[str, Any]] = []
    source_dhashes: list[tuple[str, int]] = []
    component_areas: list[float] = []
    folder_summaries: list[dict[str, Any]] = []
    annotation_files: list[str] = []

    for p in sorted(subset_dir.rglob("*")):
        if p.is_file() and not p.name.startswith(".") and "__MACOSX" not in p.parts:
            if p.suffix.lower() in ANNOTATION_EXTENSIONS:
                annotation_files.append(str(p.relative_to(subset_dir)))

    for d in subdirs:
        files_present = {f.name for f in d.iterdir() if f.is_file()}
        missing = [req for req in REQUIRED_IDB_MASK_FILES if req not in files_present]
        if missing:
            incomplete_folders.append({"folder": d.name, "missing_files": missing})

        src_path = d / "source.jpg"
        mask_path = d / "mask.jpg"
        src_wh = None
        mask_wh = None
        if src_path.exists():
            with Image.open(src_path) as im:
                src_wh = (im.width, im.height)
                source_dims[f"{im.width}x{im.height}"] += 1
            source_dhashes.append((f"{name}/{d.name}/source.jpg", dhash_64(src_path)))

        if mask_path.exists():
            with Image.open(mask_path) as im:
                mask_wh = (im.width, im.height)
                mask_dims[f"{im.width}x{im.height}"] += 1

        if src_path.exists() and mask_path.exists():
            gray_mask = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)
            if gray_mask is not None:
                if src_wh and mask_wh != src_wh:
                    gray_mask = cv2.resize(gray_mask, src_wh, interpolation=cv2.INTER_NEAREST)
                _, binary = cv2.threshold(gray_mask, 127, 255, cv2.THRESH_BINARY)
                num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
                areas = [float(stats[idx, cv2.CC_STAT_AREA]) for idx in range(1, num_labels)]
                filtered_areas = [a for a in areas if a >= 80.0]
                tiny_noise = len(areas) - len(filtered_areas)
                component_areas.extend(filtered_areas)
                folder_summaries.append({
                    "folder": d.name,
                    "components_ge_80px": len(filtered_areas),
                    "tiny_noise_lt_80px": tiny_noise,
                    "areas": filtered_areas,
                })

    median_area = float(np.median(component_areas)) if component_areas else 0.0
    merged_blobs = 0
    edge_components = 0
    if median_area > 0:
        for summary in folder_summaries:
            merged_blobs += sum(1 for a in summary["areas"] if a > 1.75 * median_area)

        # Count edge-touching connected components for completeness diagnostics
        for d in subdirs:
            mask_path = d / "mask.jpg"
            src_path = d / "source.jpg"
            if not (mask_path.exists() and src_path.exists()):
                continue
            with Image.open(src_path) as im:
                sw, sh = im.width, im.height
            gray_mask = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)
            if gray_mask is None:
                continue
            if (gray_mask.shape[1], gray_mask.shape[0]) != (sw, sh):
                gray_mask = cv2.resize(gray_mask, (sw, sh), interpolation=cv2.INTER_NEAREST)
            _, binary = cv2.threshold(gray_mask, 127, 255, cv2.THRESH_BINARY)
            num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
            for idx in range(1, num_labels):
                if stats[idx, cv2.CC_STAT_AREA] < 80:
                    continue
                x, y, w, h, _ = stats[idx]
                if x <= 1 or y <= 1 or (x + w) >= sw - 1 or (y + h) >= sh - 1:
                    edge_components += 1

    return {
        "exists": True,
        "folder_count": len(subdirs),
        "incomplete_folders": incomplete_folders,
        "source_dimensions": dict(source_dims),
        "mask_dimensions": dict(mask_dims),
        "annotation_files": annotation_files,
        "total_components_ge_80px": sum(s["components_ge_80px"] for s in folder_summaries),
        "total_tiny_noise_lt_80px": sum(s["tiny_noise_lt_80px"] for s in folder_summaries),
        "median_component_area_px": round(median_area, 1),
        "suspected_merged_blobs_gt_1_75x_median": merged_blobs,
        "edge_touching_components": edge_components,
        "source_dhashes": source_dhashes,
    }


def count_near_duplicates(group_a: list[tuple[str, int]], group_b: list[tuple[str, int]], threshold: int = 4) -> list[dict[str, Any]]:
    matches = []
    for name_a, h_a in group_a:
        for name_b, h_b in group_b:
            if name_a == name_b:
                continue
            dist = hamming_distance(h_a, h_b)
            if dist <= threshold:
                matches.append({"a": name_a, "b": name_b, "dhash_distance": dist})
    return matches


def run_audit(repo_root: Path) -> dict[str, Any]:
    dataset_root = repo_root / "dataset"
    archive1 = scan_archive_folder(dataset_root / "archive (1)")
    archive2 = scan_archive_folder(dataset_root / "archive (2)")
    v2_root = dataset_root / "Version 2, erythrocytesIDB 2017 (1)" / "Version 2, erythrocytesIDB"
    idb1 = scan_idb1(v2_root / "erythrocytesIDB1")
    idb2 = scan_idb_mask_subset(v2_root / "erythrocytesIDB2", "erythrocytesIDB2")
    idb3 = scan_idb_mask_subset(v2_root / "erythrocytesIDB3", "erythrocytesIDB3")

    a1_hashes = set((archive1.get("hashes") or {}).values())
    a2_hashes = set((archive2.get("hashes") or {}).values())
    cross_archive_overlap = len(a1_hashes & a2_hashes) if (a1_hashes and a2_hashes) else 0

    idb1_vs_idb2 = count_near_duplicates(idb1.get("smear_dhashes", []), idb2.get("source_dhashes", []))
    idb2_vs_idb3 = count_near_duplicates(idb2.get("source_dhashes", []), idb3.get("source_dhashes", []))

    idb2_internal = []
    s2 = idb2.get("source_dhashes", [])
    for i in range(len(s2)):
        for j in range(i + 1, len(s2)):
            dist = hamming_distance(s2[i][1], s2[j][1])
            if dist <= 4:
                idb2_internal.append({"a": s2[i][0], "b": s2[j][0], "dhash_distance": dist})

    # Strip large raw hash tables from saved report
    for section in (archive1, archive2):
        section.pop("hashes", None)
    for section in (idb1, idb2, idb3):
        section.pop("smear_dhashes", None)
        section.pop("source_dhashes", None)

    native_annotation_files = (
        archive1.get("annotation_files", [])
        + archive2.get("annotation_files", [])
        + idb1.get("annotation_files", [])
        + idb2.get("annotation_files", [])
        + idb3.get("annotation_files", [])
    )

    blockers = []
    if not native_annotation_files:
        blockers.append(
            "Zero native object-detection annotation files (YOLO .txt, COCO .json, Pascal VOC .xml) "
            "exist in dataset/. Archive folders contain image-level binary labels only."
        )
    if (idb2.get("incomplete_folders") or []) or (idb3.get("incomplete_folders") or []):
        blockers.append(
            f"Incomplete IDB mask folders detected: IDB2={len(idb2.get('incomplete_folders', []))}, "
            f"IDB3={len(idb3.get('incomplete_folders', []))}."
        )
    if (idb2.get("suspected_merged_blobs_gt_1_75x_median") or 0) > 0:
        blockers.append(
            f"erythrocytesIDB2 mask.jpg contains {idb2['suspected_merged_blobs_gt_1_75x_median']} "
            f"oversized connected components (>1.75x median area {idb2['median_component_area_px']} px^2) "
            "where touching RBCs are merged into a single contour."
        )
    blockers.append(
        "erythrocytesIDB2/IDB3 masks contain foreground semantic masks rather than complete verified "
        "instance bounding boxes; peripheral/border RBCs unannotated in mask.jpg would act as false negatives "
        "in YOLO box regression without human annotation review."
    )

    return {
        "audit_version": "phase2_2_v1",
        "valid_object_detection_annotations_available": False,
        "ready_for_yolov8n_training": False,
        "training_action": "STOPPED_PENDING_VERIFIED_BOUNDING_BOX_ANNOTATIONS",
        "native_annotation_files": native_annotation_files,
        "blockers": blockers,
        "datasets": {
            "archive_1": archive1,
            "archive_2": archive2,
            "erythrocytesIDB1": idb1,
            "erythrocytesIDB2": idb2,
            "erythrocytesIDB3": idb3,
        },
        "duplicate_and_leakage_checks": {
            "archive1_vs_archive2_exact_sha256_overlap": cross_archive_overlap,
            "idb1_vs_idb2_near_duplicates_dhash_le_4": len(idb1_vs_idb2),
            "idb2_internal_near_duplicates_dhash_le_4": len(idb2_internal),
            "idb2_vs_idb3_near_duplicates_dhash_le_4": len(idb2_vs_idb3),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate RBC datasets for YOLOv8n training readiness.")
    parser.add_argument(
        "--repo-root",
        default=str(Path(__file__).resolve().parents[2]),
        help="Path to Manyam-sickle-care-AI-main project root containing dataset/.",
    )
    parser.add_argument(
        "--output",
        default=str(Path(__file__).resolve().parent / "audit_summary.json"),
        help="Output path for audit_summary.json.",
    )
    args = parser.parse_args()

    summary = run_audit(Path(args.repo_root))
    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Dataset audit written to: {out_path}")
    print(f"Native object-detection annotations found: {len(summary['native_annotation_files'])}")
    print(f"Ready for YOLOv8n training: {summary['ready_for_yolov8n_training']}")
    for idx, blocker in enumerate(summary["blockers"], start=1):
        print(f"  Blocker {idx}: {blocker}")


if __name__ == "__main__":
    main()
