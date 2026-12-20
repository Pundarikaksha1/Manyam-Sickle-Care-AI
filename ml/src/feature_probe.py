"""Phase 10, cheap first stage: frozen ImageNet features + logistic regression, 5-fold grouped CV
on train+val. Compares backbones, image sizes and crop modes in minutes instead of hours.
Run: python -m src.feature_probe --arch mobilenetv2"""
import argparse
import os
import time

import numpy as np


def main(arch):
    os.environ.update(OMP_NUM_THREADS="5", TF_NUM_INTRAOP_THREADS="5", TF_CPP_MIN_LOG_LEVEL="2")
    import keras
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import roc_auc_score
    from sklearn.model_selection import StratifiedGroupKFold
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    from .common import get_logger, load_config, resolve, save_json
    from .data_loader import load_images, load_split, sample_weights
    from .metrics import to_fields
    from .model import build_model
    cfg, log = load_config(), get_logger(f"probe_{arch}")
    df, rows = load_split(cfg, ["train", "val"]), []
    for size, mode in ((224, "square"), (384, "square"), (384, "mask"), (512, "square")):
        t = time.time()
        model, _ = build_model(arch, size, 2)
        feats = keras.Model(model.input, model.get_layer("pool").output).predict(
            load_images(cfg, df, size, mode), batch_size=8, verbose=0)
        for c in (0.0003, 0.003, 0.03):
            aucs, prob = [], np.zeros(len(df))
            for tr, te in StratifiedGroupKFold(5, shuffle=True, random_state=cfg["seed"]).split(feats, df.label, df.field):
                m = make_pipeline(StandardScaler(), LogisticRegression(alpha=1 / c, max_iter=3000))
                m.fit(feats[tr], df.label.iloc[tr], logisticregression__sample_weight=sample_weights(df.iloc[tr]))
                prob[te] = m.predict_proba(feats[te])[:, 1]
                aucs.append(roc_auc_score(*to_fields(df.iloc[te], prob[te])))
            rows.append({"architecture": arch, "image_size": size, "field_mode": mode, "C": c,
                         "cv_field_auc_mean": round(np.mean(aucs), 4), "cv_field_auc_std": round(np.std(aucs), 4),
                         "cv_image_auc": round(roc_auc_score(df.label, prob), 4)})
            log.info("%s", rows[-1])
        log.info("size %s %s: %.0fs", size, mode, time.time() - t)
        keras.backend.clear_session()
    save_json(rows, resolve(cfg, "results") / f"training/probes/{arch}.json")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--arch", required=True)
    main(ap.parse_args().arch)
