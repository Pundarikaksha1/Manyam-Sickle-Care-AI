"""Phase 9/10: train one configuration. Uses train + val only; never reads the test images.

python -m src.train --run mobilenet_a --set architecture=mobilenetv2 dropout=0.4
Every run is recorded in results/training/<run>/ and summarised by src.select_model.
"""
import argparse
import csv
import os
import time

import yaml


def run(name, overrides=None, size=None, mode=None, fold=None):
    from .common import ML_ROOT, get_logger, load_config, resolve, save_json
    cfg = load_config()
    t = cfg["training"]
    for k, v in (overrides or {}).items():
        if k not in t:
            raise KeyError(f"unknown training option {k}")
        t[k] = v
    if size:
        cfg["preprocessing"]["image_size"] = size
    if mode:
        cfg["preprocessing"]["field_mode"] = mode
    for v in ("OMP_NUM_THREADS", "TF_NUM_INTRAOP_THREADS"):
        os.environ[v] = str(t["threads"])
    os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
    import keras
    import matplotlib
    import numpy as np
    import tensorflow as tf
    from sklearn.model_selection import StratifiedGroupKFold

    from .data_loader import Batches, load_images, load_split, sample_weights
    from .metrics import binary_metrics, pick_threshold, to_fields
    from .model import build_model, compile_model, set_trainable
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    log, start = get_logger(f"train_{name}"), time.time()
    keras.utils.set_random_seed(cfg["seed"])
    if fold is None:
        tr, va = load_split(cfg, "train"), load_split(cfg, "val")
    else:  # grouped cross-validation inside train+val
        dev = load_split(cfg, ["train", "val"])
        a, b = list(StratifiedGroupKFold(5, shuffle=True, random_state=cfg["seed"]).split(dev, dev.label, dev.field))[fold]
        tr, va = dev.iloc[a].reset_index(drop=True), dev.iloc[b].reset_index(drop=True)
    assert not set(tr.field) & set(va.field)
    xtr, xva = load_images(cfg, tr), load_images(cfg, va)
    size = cfg["preprocessing"]["image_size"]
    use_keras_aug = bool(t.get("use_keras_augmentation") or t["architecture"] == "mobilenetv3large")
    model, backbone = build_model(
        t["architecture"], size, len(cfg["data"]["classes"]), t["dropout"], t["l2"],
        use_augmentation=use_keras_aug,
    )
    batches = Batches(xtr, tr.label.to_numpy(np.float32), sample_weights(tr), t["batch_size"], cfg["augmentation"], cfg["seed"])
    val = (xva, va.label.to_numpy(np.float32), sample_weights(va))
    log.info("%s | size %d | train %d val %d | GPU: %s", t, size, len(tr), len(va), tf.config.list_physical_devices("GPU"))

    out = resolve(cfg, "results") / "training" / name
    out.mkdir(parents=True, exist_ok=True)
    ckpt = resolve(cfg, "checkpoints") / f"{name}.keras"
    ckpt.parent.mkdir(parents=True, exist_ok=True)
    best_ckpt = keras.callbacks.ModelCheckpoint(str(ckpt), monitor="val_loss", save_best_only=True)
    history = []

    class Log(keras.callbacks.Callback):
        def __init__(self, stage):
            super().__init__()
            self.stage = stage

        def on_epoch_begin(self, epoch, logs=None):
            self.t = time.time()

        def on_epoch_end(self, epoch, logs=None):
            row = {"epoch": len(history) + 1, "stage": self.stage, **{k: round(float(v), 5) for k, v in logs.items()},
                   "learning_rate": float(self.model.optimizer.learning_rate), "seconds": round(time.time() - self.t, 1)}
            history.append(row)
            log.info("%s", row)

    def fit(stage, lr, epochs):
        compile_model(model, t["optimizer"], lr)
        model.fit(batches, validation_data=val, epochs=epochs, verbose=0, callbacks=[
            Log(stage), best_ckpt,
            keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.4, patience=t["lr_patience"], min_lr=1e-6),
            keras.callbacks.EarlyStopping(monitor="val_loss", patience=t["early_stopping_patience"])])

    if backbone:
        set_trainable(backbone, 0)
        fit("head", t["head_learning_rate"], t["head_epochs"])
        set_trainable(backbone, t["finetune_fraction"])
        fit("finetune", t["finetune_learning_rate"], t["finetune_epochs"])
    else:
        fit("scratch", t["head_learning_rate"], t["head_epochs"] + t["finetune_epochs"])

    model = keras.models.load_model(ckpt)  # best epoch by validation loss
    prob = model.predict(xva, batch_size=16, verbose=0).ravel()
    y = va.label.to_numpy()
    yf, pf = to_fields(va, prob)
    thr = pick_threshold(yf, pf)
    va.assign(prob=prob)[["path", "field", "label", "prob"]].to_csv(out / "val_predictions.csv", index=False)
    with open(out / "history.csv", "w", newline="") as f:
        w = csv.DictWriter(f, history[0].keys())
        w.writeheader()
        w.writerows(history)
    (out / "config.yaml").write_text(yaml.safe_dump(cfg, sort_keys=False))
    save_json({"run": name, "fold": fold, "architecture": t["architecture"], "image_size": size,
               "field_mode": cfg["preprocessing"]["field_mode"], **{k: t[k] for k in (
                   "optimizer", "batch_size", "dropout", "head_learning_rate", "finetune_learning_rate", "finetune_fraction")},
               "parameters": model.count_params(), "epochs_run": len(history),
               "best_epoch": min(history, key=lambda r: r["val_loss"])["epoch"],
               "best_val_loss": min(r["val_loss"] for r in history), "minutes": round((time.time() - start) / 60, 2),
               "val_threshold": thr, "val_image": binary_metrics(y, prob, thr), "val_field": binary_metrics(yf, pf, thr),
               "checkpoint": str(ckpt.relative_to(ML_ROOT))}, out / "summary.json")

    fig, ax = plt.subplots(1, 2, figsize=(10, 3.8))
    e = [r["epoch"] for r in history]
    for a, k in zip(ax, ("accuracy", "loss")):
        a.plot(e, [r[k] for r in history], color="#2a78d6", lw=2, label="training")
        a.plot(e, [r["val_" + k] for r in history], color="#eb6834", lw=2, label="validation")
        a.set(title=k.capitalize(), xlabel="epoch")
        a.spines[["top", "right"]].set_visible(False)
        a.grid(alpha=0.25)
        a.legend(frameon=False)
    fig.suptitle(f"{name}: class- and field-weighted")
    fig.tight_layout()
    fig.savefig(out / "curves.png", dpi=130)
    plt.close(fig)
    log.info("done: val field AUC %.3f", binary_metrics(yf, pf, thr)["roc_auc"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--set", nargs="*", default=[], metavar="KEY=VALUE")
    ap.add_argument("--size", type=int)
    ap.add_argument("--mode", choices=["square", "mask"])
    ap.add_argument("--fold", type=int, choices=range(5))
    a = ap.parse_args()
    run(a.run, {k: yaml.safe_load(v) for k, v in (s.split("=", 1) for s in a.set)}, a.size, a.mode, a.fold)
