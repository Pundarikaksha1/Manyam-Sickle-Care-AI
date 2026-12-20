"""Can the label be guessed WITHOUT looking at cells? (train+val only, grouped cross-validation)
A high AUC here means part of any model's score may come from how photos were taken.
Run: python -m src.shortcut_audit"""
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold

from .common import get_logger, load_config, load_rgb, resolve, save_json, workers
from .data_loader import load_split, sample_weights
from .metrics import to_fields
from .preprocessing import find_field, preprocess


def features(path):
    im = load_rgb(path)
    h, w = im.shape[:2]
    f = find_field(im) or (w / 2, h / 2, min(h, w) / 2)
    yy, xx = np.ogrid[:h, :w]
    outside = im[(xx - f[0]) ** 2 + (yy - f[1]) ** 2 > (1.04 * f[2]) ** 2]
    outside = outside if len(outside) > 50 else np.zeros((1, 3))
    crop = preprocess(im, 384)
    blur = cv2.resize(crop, (4, 4), interpolation=cv2.INTER_AREA).reshape(-1, 3)
    return ([w, h, path.stat().st_size, f[2] / w], [*outside.mean(0), *outside.std(0)],
            [*crop.reshape(-1, 3).mean(0), *blur.std(0)])


def main():
    cfg, log = load_config(), get_logger("shortcut_audit")
    df = load_split(cfg, ["train", "val"])
    with ThreadPoolExecutor(workers()) as pool:
        feats = list(pool.map(lambda p: features(resolve(cfg, "processed") / "clean" / p), df.path))
    res = {}
    for i, name in enumerate(("file_size_and_dimensions", "pixels_outside_the_microscope_circle",
                              "average_colour_inside_crop")):
        x, prob = np.array([f[i] for f in feats]), np.zeros(len(df))
        for tr, te in StratifiedGroupKFold(5, shuffle=True, random_state=cfg["seed"]).split(x, df.label, df.field):
            m = RandomForestClassifier(300, min_samples_leaf=3, random_state=0, n_jobs=4)
            m.fit(x[tr], df.label.iloc[tr], sample_weights(df.iloc[tr]))
            prob[te] = m.predict_proba(x[te])[:, 1]
        res[name] = {"image_auc": round(roc_auc_score(df.label, prob), 3), "field_auc": round(roc_auc_score(*to_fields(df, prob)), 3)}
    res["interpretation"] = "0.5 = no information about the label; 1.0 = label fully predictable without examining cell shape."
    save_json(res, resolve(cfg, "results") / "evaluation/shortcut_audit.json")
    log.info("%s", res)


if __name__ == "__main__":
    main()
