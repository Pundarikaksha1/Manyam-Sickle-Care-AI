"""Phase 10: summarise all experiments (validation data only).  Run: python -m src.select_model"""
import json
import re

import matplotlib
import pandas as pd
from sklearn.metrics import roc_auc_score

from .common import get_logger, load_config, resolve
from .metrics import pick_threshold, to_fields

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def cv_predictions(cfg, run):
    """Out-of-fold predictions of a cross-validated configuration."""
    files = sorted((resolve(cfg, "results") / "training").glob(f"cv_{run}_fold[0-4]/val_predictions.csv"))
    if len(files) != 5:
        raise FileNotFoundError(f"cross-validation for '{run}' is incomplete ({len(files)}/5 folds)")
    return pd.concat([pd.read_csv(f).assign(fold=i) for i, f in enumerate(files)], ignore_index=True)


def main():
    cfg, log = load_config(), get_logger("select_model")
    res = resolve(cfg, "results") / "training"
    rows = [json.loads(p.read_text()) for p in sorted(res.glob("*/summary.json"))]
    table = pd.DataFrame([{**{k: r[k] for k in ("run", "architecture", "image_size", "optimizer", "batch_size", "dropout",
                                                "finetune_learning_rate", "finetune_fraction", "parameters", "epochs_run",
                                                "best_epoch", "best_val_loss", "minutes")},
                           "val_image_auc": r["val_image"]["roc_auc"], "val_field_auc": r["val_field"]["roc_auc"],
                           "val_field_balanced_accuracy": r["val_field"]["balanced_accuracy"]} for r in rows])
    single = table[~table.run.str.startswith("cv_")].sort_values("best_val_loss")
    table.round(4).to_csv(res / "experiments.csv", index=False)
    log.info("\n%s", single[["run", "best_val_loss", "val_image_auc", "val_field_auc", "val_field_balanced_accuracy", "minutes"]]
             .round(3).to_string(index=False))
    cv = []
    for run in sorted({m[1] for r in table.run if (m := re.match(r"cv_(.+)_fold\d$", r))}):
        oof = cv_predictions(cfg, run)
        y, p = to_fields(oof, oof.prob)
        folds = [roc_auc_score(*to_fields(g, g.prob)) for _, g in oof.groupby("fold")]
        cv.append({"run": run, "field_auc_mean": sum(folds) / 5, "field_auc_std": pd.Series(folds).std(),
                   "field_auc_pooled": roc_auc_score(y, p), "image_auc_pooled": roc_auc_score(oof.label, oof.prob),
                   "threshold": pick_threshold(y, p)})
    if cv:
        cv = pd.DataFrame(cv).sort_values("field_auc_mean", ascending=False).round(4)
        cv.to_csv(res / "cross_validation.csv", index=False)
        log.info("\n%s", cv.to_string(index=False))

    arch = single[single.run.isin(["base"]) | single.run.str.startswith("arch_")].sort_values("val_field_auc")
    fig, ax = plt.subplots(1, 2, figsize=(10, 3.4), sharey=True)
    for a, k, t in zip(ax, ("val_field_auc", "best_val_loss"), ("Validation ROC-AUC, per field (higher is better)", "Validation loss (lower is better)")):
        a.bar_label(a.barh(arch.architecture, arch[k], color="#2a78d6", height=0.55), fmt="%.3f", padding=3)
        a.set_title(t, fontsize=10)
        a.margins(x=0.15)
        a.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    out = resolve(cfg, "results") / "evaluation"
    out.mkdir(parents=True, exist_ok=True)
    fig.savefig(out / "model_comparison.png", dpi=130)


if __name__ == "__main__":
    main()
