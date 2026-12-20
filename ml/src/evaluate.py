"""Phase 11/13: freeze the chosen run as the final model, then score the untouched test set ONCE.
python -m src.evaluate --run <name>       (--force repeats an evaluation and records that it was repeated)
The decision threshold comes from cross-validation inside train+val, never from test data."""
import argparse
import json
import shutil
from datetime import datetime, timezone

import matplotlib
import pandas as pd
import yaml

from .common import DISCLAIMER, get_logger, load_config, resolve, save_json
from .metrics import binary_metrics, bootstrap_ci, pick_threshold, to_fields
from .select_model import cv_predictions

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def main(run, force):
    cfg, log = load_config(), get_logger("evaluate")
    out, final = resolve(cfg, "results") / "evaluation", resolve(cfg, "final") / cfg["model_version"]
    record = out / "evaluation_results.json"
    times = json.loads(record.read_text())["test_set_evaluations"] if record.exists() else 0
    if times and not force:
        raise SystemExit("The test set was already evaluated. Use --force only to reproduce the result.")
    run_dir = resolve(cfg, "results") / "training" / run
    run_cfg = yaml.safe_load((run_dir / "config.yaml").read_text())
    oof = cv_predictions(cfg, run)
    thr = round(pick_threshold(*to_fields(oof, oof.prob)), 4)

    final.mkdir(parents=True, exist_ok=True)
    name = f"{cfg['model_version']}_{run_cfg['training']['architecture']}.keras"
    shutil.copy2(resolve(cfg, "checkpoints") / f"{run}.keras", final / name)
    shutil.copy2(run_dir / "config.yaml", final / "training_config.yaml")
    labels = list(cfg["data"]["classes"].values())
    meta = {"model_version": cfg["model_version"], "model_file": name, "architecture": run_cfg["training"]["architecture"],
            "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "source_run": run, "class_labels": labels,
            "class_descriptions": {"negative": "No sickle-shaped red blood cells recognised in this microscope field.",
                                   "positive": "Appearance resembles fields labelled as containing sickle-shaped red blood cells."},
            "decision_threshold": thr, "threshold_source": "5-fold grouped cross-validation on train+val",
            "preprocessing": {**run_cfg["preprocessing"], "colour": "RGB uint8", "scaling": "inside the model"}}
    save_json(meta, final / "metadata.json")

    import keras
    import numpy as np
    from PIL import Image

    from . import model as _  # registers the preprocessing layer
    from .data_loader import load_images, load_split
    test = load_split(cfg, "test")
    x = load_images(run_cfg, test)
    test["prob"] = keras.models.load_model(final / name).predict(x, batch_size=16, verbose=0).ravel()
    test["predicted"] = (test.prob >= thr).astype(int)
    root = resolve(cfg, "processed") / "clean"
    test["width"] = [Image.open(root / p).width for p in test.path]
    test.drop(columns="sha256").to_csv(out / "test_predictions.csv", index=False)
    y, p = test.label.to_numpy(), test.prob.to_numpy()
    yf, pf = to_fields(test, p)
    same = test[test.width == 1000]
    misses = test[(test.label == 1) & (test.predicted == 0)].sort_values("prob")
    alarms = test[(test.label == 0) & (test.predicted == 1)].sort_values("prob")
    results = {"test_set_evaluations": times + 1, "model_version": cfg["model_version"], "run": run, "threshold": thr,
               "image_level": binary_metrics(y, p, thr), "field_level": binary_metrics(yf, pf, thr),
               "field_level_95ci": bootstrap_ci(yf, pf, thr, cfg["seed"]),
               "only_1000px_images": binary_metrics(same.label.to_numpy(), same.prob.to_numpy(), thr),
               "false_negatives": misses[["path", "field", "prob"]].round(4).to_dict("records"),
               "false_positives": alarms[["path", "field", "prob"]].round(4).to_dict("records")}
    save_json(results, record)
    save_json(results, final / "evaluation_results.json")

    from sklearn.metrics import ConfusionMatrixDisplay, classification_report, precision_recall_curve, roc_curve
    (out / "classification_report.txt").write_text("\n".join([
        f"Model {cfg['model_version']} on the held-out test set, threshold {thr}", "",
        "PER PHOTO", classification_report(y, p >= thr, target_names=labels, digits=3),
        "PER MICROSCOPE FIELD (photos of one field averaged; the independent sample size)",
        classification_report(yf, pf >= thr, target_names=labels, digits=3),
        "95% intervals, per field: " + json.dumps(results["field_level_95ci"]), "", DISCLAIMER]) + "\n", encoding="utf-8")
    fig, ax = plt.subplots(1, 2, figsize=(9, 4))
    for a, yy, pp, t in ((ax[0], y, p, "per photo"), (ax[1], yf, pf, "per microscope field")):
        ConfusionMatrixDisplay.from_predictions(yy, (pp >= thr).astype(int), display_labels=labels, cmap="Blues", ax=a, colorbar=False)
        a.set_title(f"Test set, {t} (n={len(yy)})")
    fig.tight_layout()
    fig.savefig(out / "confusion_matrix.png", dpi=130)
    for file, curve in (("roc_curve.png", "roc"), ("precision_recall_curve.png", "pr")):
        fig, a = plt.subplots(figsize=(4.8, 4.4))
        for yy, pp, t, c, lv in ((y, p, "photo", "#2a78d6", "image_level"), (yf, pf, "field", "#eb6834", "field_level")):
            if curve == "roc":
                fx, fy, _ = roc_curve(yy, pp)
                lab = f"per {t}, AUC {results[lv]['roc_auc']:.3f}"
            else:
                fy, fx, _ = precision_recall_curve(yy, pp)
                lab = f"per {t}, AP {results[lv]['pr_auc']:.3f}"
            a.step(fx, fy, where="post", lw=2, color=c, label=lab)
        if curve == "roc":
            a.plot([0, 1], [0, 1], ls="--", c="0.6", lw=1)
        a.set(xlabel="1 - specificity" if curve == "roc" else "sensitivity (recall)",
              ylabel="sensitivity" if curve == "roc" else "precision", xlim=(-0.02, 1.02), ylim=(-0.02, 1.02))
        a.legend(frameon=False, loc="lower left" if curve == "pr" else "lower right")
        a.spines[["top", "right"]].set_visible(False)
        fig.tight_layout()
        fig.savefig(out / file, dpi=130)
    plt.close("all")
    log.info("%s", json.dumps(results, indent=1, default=float))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    main(a.run, a.force)
