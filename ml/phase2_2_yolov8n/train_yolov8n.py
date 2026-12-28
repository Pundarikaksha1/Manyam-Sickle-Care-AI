"""PHASE 2.2 — Ultralytics YOLOv8n Single-Class RBC Training & Evaluation Pipeline.

Safety & Integrity Pre-Flight Gates:
1. Requires ``ultralytics`` and ``torch`` installed in the training environment.
2. Requires a human-verified dataset manifest where ``human_verified == True``.
3. Refuses to train on unverified draft annotations or fabricate evaluation metrics.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def validate_training_readiness(data_yaml: Path, manifest_path: Path) -> dict[str, Any]:
    errors: list[str] = []

    try:
        import ultralytics  # type: ignore  # noqa: F401
        import torch  # type: ignore  # noqa: F401
    except ImportError as exc:
        errors.append(
            f"Missing required training dependency ({exc}). Install ultralytics and torch in a dedicated ML environment."
        )

    if not data_yaml.exists():
        errors.append(f"Missing YOLO dataset config: {data_yaml}")

    if not manifest_path.exists():
        errors.append(
            f"Missing verified dataset manifest: {manifest_path}. Run human annotation review before training."
        )
    else:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("human_verified") is not True:
            errors.append(
                f"Manifest review_status='{manifest.get('review_status')}' has human_verified={manifest.get('human_verified')}. "
                "Human verification of merged cells and border RBCs is required before training YOLOv8n."
            )

    if errors:
        return {"ready": False, "errors": errors}

    return {"ready": True, "errors": []}


def train_and_evaluate(args: argparse.Namespace) -> dict[str, Any]:
    data_yaml = Path(args.data)
    manifest_path = Path(args.manifest)
    readiness = validate_training_readiness(data_yaml, manifest_path)
    if not readiness["ready"]:
        raise RuntimeError(
            "YOLOv8n training aborted by Phase 2.2 integrity gate:\n- " + "\n- ".join(readiness["errors"])
        )

    from ultralytics import YOLO  # type: ignore

    model = YOLO("yolov8n.pt")
    train_results = model.train(
        data=str(data_yaml),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        iou=args.nms_iou,
        conf=args.conf,
        seed=args.seed,
        project=args.project,
        name=args.run_name,
        single_cls=True,
        exist_ok=True,
    )

    best_weights = Path(args.project) / args.run_name / "weights" / "best.pt"
    eval_model = YOLO(str(best_weights))
    test_metrics = eval_model.val(
        data=str(data_yaml),
        split="test",
        imgsz=args.imgsz,
        iou=args.nms_iou,
        conf=args.conf,
    )

    precision = float(test_metrics.box.mp)
    recall = float(test_metrics.box.mr)
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    summary = {
        "model": "yolov8n",
        "classes": ["RBC"],
        "dataset_yaml": str(data_yaml),
        "manifest": str(manifest_path),
        "training_config": {
            "epochs": args.epochs,
            "imgsz": args.imgsz,
            "batch": args.batch,
            "nms_iou": args.nms_iou,
            "conf": args.conf,
            "seed": args.seed,
        },
        "test_metrics": {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1_score": round(f1, 4),
            "mAP50": round(float(test_metrics.box.map50), 4),
            "mAP50_95": round(float(test_metrics.box.map), 4),
        },
        "best_weights": str(best_weights),
        "trainer_save_dir": str(getattr(train_results, "save_dir", Path(args.project) / args.run_name)),
    }
    summary_path = Path(args.project) / args.run_name / "evaluation_summary.json"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Train single-class RBC YOLOv8n detector after human verification.")
    parser.add_argument("--data", default=str(Path(__file__).resolve().parent / "data.yaml"))
    parser.add_argument(
        "--manifest",
        default=str(Path(__file__).resolve().parent / "prepared_verified" / "verified_manifest.json"),
    )
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--nms-iou", type=float, default=0.45)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--project", default=str(Path(__file__).resolve().parent / "runs"))
    parser.add_argument("--run-name", default="yolov8n_rbc_v1")
    args = parser.parse_args()

    try:
        summary = train_and_evaluate(args)
        print(json.dumps(summary, indent=2))
    except RuntimeError as err:
        print(err)
        raise SystemExit(2)


if __name__ == "__main__":
    main()
